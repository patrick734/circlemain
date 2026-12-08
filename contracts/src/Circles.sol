// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/**
 * @title Circles
 * @notice Rotating savings groups. A circle lists its members in payout order, a contribution (HYPE or a token) that
 *         every member pays each round, a round length, and a deposit each member locks when joining. Once every member
 *         has joined, the circle starts: in round r every member pays the contribution, and the pot goes to member r.
 *
 *         When a round ends (or as soon as every active member has paid it), anyone can close it. A member who didn't
 *         pay has the contribution taken from their deposit. A member whose deposit can't cover it is out: what's left
 *         of their deposit goes into that pot, and they neither pay nor receive from then on. If the member due a pot
 *         is out, that pot is shared equally between the members still in. After the last round, what's left of each
 *         deposit goes back to its member.
 *
 *         Before the circle starts, a member can leave and take their deposit back; if it isn't full by its join
 *         deadline, it never starts and everyone takes their deposit back.
 *
 *         Payments that can't be delivered wait in the contract for their wallet and can only be withdrawn to it.
 *         The fee (`feeBps` when the circle was made, 0.5% at launch, at most 2%) is taken only from HYPE pots as
 *         they're paid out, and goes to the fee vault. The contract owner can change only the fee for circles made
 *         afterwards.
 */
contract Circles is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint16 public constant BPS = 10_000;
    uint16 public constant MAX_FEE_BPS = 200;
    uint256 public constant MIN_MEMBERS = 2;
    uint256 public constant MAX_MEMBERS = 20;
    uint256 public constant MAX_NAME = 48;
    uint32 public constant MIN_ROUND = 1 days;
    uint32 public constant MAX_ROUND = 60 days;
    uint256 public constant MAX_JOIN_WINDOW = 30 days;
    address public constant HYPE = address(0);
    /// Gas given to a wallet receiving HYPE while a round closes. Wallets that need more withdraw it instead.
    uint256 public constant PUSH_GAS = 50_000;

    struct Circle {
        address creator;
        address token; // address(0) = HYPE
        uint128 contribution; // each member, each round
        uint128 deposit; // each member locks this when joining
        uint32 roundLength;
        uint40 joinBy; // it must be full by then
        uint40 start; // 0 until every member has joined
        uint8 closed; // rounds closed so far
        uint8 joined; // members who have joined
        uint16 feeBps; // fixed when the circle is made
        string name;
        address[] members; // payout order
    }

    struct Member {
        bool joined;
        bool out; // their deposit ran out covering missed payments
        uint8 paid; // rounds paid (or covered by the deposit)
        uint8 missed; // rounds covered by the deposit
        uint128 depositLeft;
    }

    /// @notice A circle with every member's state and every round's pot.
    struct CircleView {
        uint256 id;
        Circle circle;
        Member[] members;
        uint256[] pots; // per round: paid in so far (open rounds) or what was paid out (closed rounds)
        bool[] shared; // per round: the pot was shared because its member was out
        uint256 round; // the round open for paying (start + round × length ≤ now), or members.length when done
        bool cancelled; // the join deadline passed before it was full
    }

    address payable public immutable feeVault;
    uint16 public feeBps;

    Circle[] private _circles;
    mapping(uint256 id => mapping(address member => Member)) private _members;
    mapping(uint256 id => mapping(uint256 round => uint256)) private _pot;
    mapping(uint256 id => mapping(uint256 round => bool)) private _shared;
    mapping(address member => uint256[]) private _circlesOf;
    mapping(address creator => uint256[]) private _createdBy;

    mapping(address wallet => mapping(address token => uint256)) public owed;

    event CircleCreated(
        uint256 indexed id,
        address indexed creator,
        address token,
        uint256 contribution,
        uint256 deposit,
        uint256 roundLength,
        uint256 joinBy,
        uint16 feeBps,
        string name,
        address[] members
    );
    event Joined(uint256 indexed id, address indexed member);
    event Left(uint256 indexed id, address indexed member);
    event Started(uint256 indexed id, uint256 start);
    event Contributed(uint256 indexed id, address indexed member, uint256 round);
    event ToppedUp(uint256 indexed id, address indexed member, uint256 amount);
    event Missed(uint256 indexed id, address indexed member, uint256 round, bool out);
    event RoundClosed(uint256 indexed id, uint256 round, address indexed to, uint256 pot, uint256 fee, bool shared);
    event Paid(address indexed wallet, address indexed token, uint256 amount, bool delivered);
    event Withdrawn(address indexed wallet, address indexed token, uint256 amount);
    event FeeSet(uint16 feeBps);

    error InvalidConfig();
    error BadCircle();
    error BadMembers();
    error BadName();
    error BadAmount();
    error NotMember();
    error NotNow();
    error NothingOwed();
    error TransferFailed();

    constructor(address owner_, address payable feeVault_, uint16 feeBps_) Ownable(owner_) {
        if (feeVault_ == address(0)) revert InvalidConfig();
        feeVault = feeVault_;
        _setFee(feeBps_);
    }

    // ------------------------------------------------------------------ circles

    /// @notice Makes a circle. `members` is the payout order: member 0 gets the first pot. `deposit` is between one and
    ///         `members.length` contributions. Every member must join by `joinBy`.
    function create(
        string calldata name,
        address token,
        uint128 contribution,
        uint128 deposit,
        uint32 roundLength,
        uint40 joinBy,
        address[] calldata members
    ) external returns (uint256 id) {
        uint256 n = members.length;
        if (bytes(name).length == 0 || bytes(name).length > MAX_NAME) revert BadName();
        if (n < MIN_MEMBERS || n > MAX_MEMBERS) revert BadMembers();
        for (uint256 i; i < n; ++i) {
            if (members[i] == address(0)) revert BadMembers();
            for (uint256 j; j < i; ++j) {
                if (members[j] == members[i]) revert BadMembers();
            }
        }
        if (contribution == 0 || deposit < contribution || deposit > uint256(contribution) * n) revert BadAmount();
        // The biggest pot must fit, with every deposit on top.
        if (uint256(contribution) * n * 2 > type(uint128).max) revert BadAmount();
        if (token != HYPE && token.code.length == 0) revert BadAmount();
        if (roundLength < MIN_ROUND || roundLength > MAX_ROUND) revert InvalidConfig();
        if (joinBy <= block.timestamp || joinBy > block.timestamp + MAX_JOIN_WINDOW) revert InvalidConfig();

        id = _circles.length;
        Circle storage c = _circles.push();
        c.creator = msg.sender;
        c.token = token;
        c.contribution = contribution;
        c.deposit = deposit;
        c.roundLength = roundLength;
        c.joinBy = joinBy;
        c.feeBps = feeBps;
        c.name = name;
        c.members = members;
        for (uint256 i; i < n; ++i) {
            _circlesOf[members[i]].push(id);
        }
        _createdBy[msg.sender].push(id);
        _announce(id);
    }

    /// @notice A listed member joins by locking the deposit (send the HYPE with the call, or approve the token).
    ///         The circle starts when the last member joins.
    function join(uint256 id) external payable nonReentrant {
        Circle storage c = _circle(id);
        Member storage m = _members[id][msg.sender];
        if (!_listed(c, msg.sender) || m.joined) revert NotMember();
        if (c.start != 0 || block.timestamp > c.joinBy) revert NotNow();
        _take(c.token, c.deposit);
        m.joined = true;
        m.depositLeft = c.deposit;
        c.joined += 1;
        emit Joined(id, msg.sender);
        if (c.joined == c.members.length) {
            c.start = uint40(block.timestamp);
            emit Started(id, block.timestamp);
        }
    }

    /// @notice Before the circle starts (or once it can't start), a member takes their deposit back.
    function leave(uint256 id) external nonReentrant {
        Circle storage c = _circle(id);
        Member storage m = _members[id][msg.sender];
        if (!m.joined) revert NotMember();
        if (c.start != 0) revert NotNow();
        uint256 amount = m.depositLeft;
        delete _members[id][msg.sender];
        c.joined -= 1;
        emit Left(id, msg.sender);
        _send(msg.sender, c.token, amount);
    }

    /// @notice Pays the sender's contribution for their next unpaid round, once that round has opened.
    function contribute(uint256 id) external payable nonReentrant {
        Circle storage c = _circle(id);
        Member storage m = _members[id][msg.sender];
        if (!m.joined || m.out) revert NotMember();
        uint256 r = m.paid;
        if (c.start == 0 || r >= c.members.length || r > _round(c)) revert NotNow();
        _take(c.token, c.contribution);
        m.paid += 1;
        _pot[id][r] += c.contribution;
        emit Contributed(id, msg.sender, r);
    }

    /// @notice Refills the sender's deposit (after missed rounds took from it), up to the circle's deposit.
    function topUp(uint256 id, uint128 amount) external payable nonReentrant {
        Circle storage c = _circle(id);
        Member storage m = _members[id][msg.sender];
        if (!m.joined || m.out) revert NotMember();
        if (c.closed >= c.members.length) revert NotNow();
        if (amount == 0 || m.depositLeft + amount > c.deposit) revert BadAmount();
        _take(c.token, amount);
        m.depositLeft += amount;
        emit ToppedUp(id, msg.sender, amount);
    }

    /// @notice Closes the oldest open round once it has ended, or earlier if every active member has paid it. Missed
    ///         payments come out of deposits, then the pot goes to the round's member (or is shared if they're out).
    ///         After the last round, every remaining deposit goes back to its member.
    function close(uint256 id) external nonReentrant {
        Circle storage c = _circle(id);
        uint256 n = c.members.length;
        uint256 r = c.closed;
        if (c.start == 0 || r >= n) revert NotNow();
        bool ended = block.timestamp >= uint256(c.start) + (r + 1) * c.roundLength;
        if (!ended && !_allPaid(id, c, r)) revert NotNow();

        // Missed payments.
        uint256 pot = _pot[id][r];
        for (uint256 i; i < n; ++i) {
            Member storage m = _members[id][c.members[i]];
            if (m.out || m.paid > r) continue;
            if (m.depositLeft >= c.contribution) {
                m.depositLeft -= c.contribution;
                m.paid += 1;
                m.missed += 1;
                pot += c.contribution;
                emit Missed(id, c.members[i], r, false);
            } else {
                pot += m.depositLeft;
                m.depositLeft = 0;
                m.out = true;
                emit Missed(id, c.members[i], r, true);
            }
        }
        c.closed = uint8(r + 1);

        // The pot.
        address to = c.members[r];
        uint256 fee;
        bool shared = _members[id][to].out;
        if (!shared) {
            fee = c.token == HYPE ? (pot * c.feeBps) / BPS : 0;
            _pot[id][r] = pot - fee;
            _pay(to, c.token, pot - fee);
        } else {
            _shared[id][r] = true;
            _pot[id][r] = pot;
            _share(id, c, pot);
        }
        emit RoundClosed(id, r, shared ? address(0) : to, pot, fee, shared);
        if (fee != 0) {
            (bool ok,) = feeVault.call{value: fee}("");
            if (!ok) revert TransferFailed();
        }

        // The end: deposits back.
        if (r + 1 == n) {
            for (uint256 i; i < n; ++i) {
                Member storage m = _members[id][c.members[i]];
                uint256 left = m.depositLeft;
                if (left != 0) {
                    m.depositLeft = 0;
                    _pay(c.members[i], c.token, left);
                }
            }
        }
    }

    /// @notice Pays `wallet` what's waiting for it in each of `tokens`. Anyone can call it; it only ever pays `wallet`.
    function withdraw(address wallet, address[] calldata tokens) external nonReentrant {
        bool any;
        for (uint256 i; i < tokens.length; ++i) {
            uint256 amount = owed[wallet][tokens[i]];
            if (amount == 0) continue;
            owed[wallet][tokens[i]] = 0;
            if (!_tryTransfer(tokens[i], wallet, amount)) revert TransferFailed();
            emit Withdrawn(wallet, tokens[i], amount);
            any = true;
        }
        if (!any) revert NothingOwed();
    }

    // -------------------------------------------------------------------- reads

    function circleCount() external view returns (uint256) {
        return _circles.length;
    }

    function getCircle(uint256 id) public view returns (CircleView memory v) {
        Circle storage c = _circle(id);
        uint256 n = c.members.length;
        v.id = id;
        v.circle = c;
        v.members = new Member[](n);
        v.pots = new uint256[](n);
        v.shared = new bool[](n);
        for (uint256 i; i < n; ++i) {
            v.members[i] = _members[id][c.members[i]];
            v.pots[i] = _pot[id][i];
            v.shared[i] = _shared[id][i];
        }
        v.round = c.start == 0 ? 0 : c.closed >= n ? n : _round(c);
        v.cancelled = c.start == 0 && block.timestamp > c.joinBy;
    }

    function getCircles(uint256[] calldata ids) external view returns (CircleView[] memory out) {
        out = new CircleView[](ids.length);
        for (uint256 i; i < ids.length; ++i) {
            out[i] = getCircle(ids[i]);
        }
    }

    /// @notice Circles a wallet is listed in.
    function circlesOf(address member) external view returns (uint256[] memory) {
        return _circlesOf[member];
    }

    function createdBy(address creator) external view returns (uint256[] memory) {
        return _createdBy[creator];
    }

    function owedMany(address wallet, address[] calldata tokens) external view returns (uint256[] memory out) {
        out = new uint256[](tokens.length);
        for (uint256 i; i < tokens.length; ++i) {
            out[i] = owed[wallet][tokens[i]];
        }
    }

    // -------------------------------------------------------------------- owner

    /// @notice Changes the fee for circles made from now on. Circles already made keep theirs.
    function setFee(uint16 feeBps_) external onlyOwner {
        _setFee(feeBps_);
    }

    // ----------------------------------------------------------------- internal

    function _circle(uint256 id) private view returns (Circle storage) {
        if (id >= _circles.length) revert BadCircle();
        return _circles[id];
    }

    function _announce(uint256 id) private {
        Circle storage c = _circles[id];
        emit CircleCreated(
            id, c.creator, c.token, c.contribution, c.deposit, c.roundLength, c.joinBy, c.feeBps, c.name, c.members
        );
    }

    function _listed(Circle storage c, address who) private view returns (bool) {
        for (uint256 i; i < c.members.length; ++i) {
            if (c.members[i] == who) return true;
        }
        return false;
    }

    /// The latest round that has opened (capped at the last one).
    function _round(Circle storage c) private view returns (uint256 r) {
        r = (block.timestamp - c.start) / c.roundLength;
        if (r >= c.members.length) r = c.members.length - 1;
    }

    function _allPaid(uint256 id, Circle storage c, uint256 r) private view returns (bool) {
        for (uint256 i; i < c.members.length; ++i) {
            Member storage m = _members[id][c.members[i]];
            if (!m.out && m.paid <= r) return false;
        }
        return true;
    }

    /// Shares a pot equally between the members still in; the first of them also gets the rounding dust.
    function _share(uint256 id, Circle storage c, uint256 pot) private {
        uint256 n = c.members.length;
        uint256 active;
        for (uint256 i; i < n; ++i) {
            if (!_members[id][c.members[i]].out) ++active;
        }
        if (active == 0 || pot == 0) {
            if (pot != 0) _pay(c.creator, c.token, pot); // nobody left in: the creator settles it
            return;
        }
        uint256 part = pot / active;
        bool first = true;
        for (uint256 i; i < n; ++i) {
            if (_members[id][c.members[i]].out) continue;
            _pay(c.members[i], c.token, first ? pot - part * (active - 1) : part);
            first = false;
        }
    }

    /// Takes `amount` from the sender: exactly that much HYPE with the call, or exactly that much of the token.
    function _take(address token, uint256 amount) private {
        if (token == HYPE) {
            if (msg.value != amount) revert BadAmount();
        } else {
            if (msg.value != 0) revert BadAmount();
            uint256 before = IERC20(token).balanceOf(address(this));
            IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
            // Tokens that take a cut in transit would leave the circle short.
            if (IERC20(token).balanceOf(address(this)) - before != amount) revert BadAmount();
        }
    }

    /// Sends now, reverting if it fails (for a wallet taking its own money back).
    function _send(address to, address token, uint256 amount) private {
        if (amount == 0) return;
        if (!_tryTransfer(token, to, amount)) revert TransferFailed();
    }

    /// Tries to deliver; if the wallet won't take it, it waits in `owed` for them. HYPE is sent with limited gas and
    /// without copying what the wallet returns, so no member's wallet can make closing a round fail.
    function _pay(address to, address token, uint256 amount) private {
        if (amount == 0) return;
        bool ok;
        if (token == HYPE) {
            assembly ("memory-safe") {
                ok := call(PUSH_GAS, to, amount, 0, 0, 0, 0)
            }
        } else {
            ok = _tryTransfer(token, to, amount);
        }
        if (!ok) owed[to][token] += amount;
        emit Paid(to, token, amount, ok);
    }

    function _tryTransfer(address token, address to, uint256 amount) private returns (bool ok) {
        if (token == HYPE) {
            (ok,) = to.call{value: amount}("");
            return ok;
        }
        bytes memory ret;
        (ok, ret) = token.call(abi.encodeCall(IERC20.transfer, (to, amount)));
        return ok && (ret.length == 0 ? token.code.length != 0 : abi.decode(ret, (bool)));
    }

    function _setFee(uint16 feeBps_) private {
        if (feeBps_ > MAX_FEE_BPS) revert InvalidConfig();
        feeBps = feeBps_;
        emit FeeSet(feeBps_);
    }
}
