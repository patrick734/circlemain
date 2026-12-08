// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {CirclesFeeVault} from "../src/CirclesFeeVault.sol";
import {Circles} from "../src/Circles.sol";

contract Coin is ERC20 {
    constructor() ERC20("Coin", "COIN") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// Keeps 1% of every transfer.
contract TaxCoin is ERC20 {
    constructor() ERC20("Tax", "TAX") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 tax = value / 100;
            super._update(from, address(0xdead), tax);
            value -= tax;
        }
        super._update(from, to, value);
    }
}

/// A member that is a contract: it can refuse HYPE, or burn all the gas it's given.
contract Wallet {
    Circles cs;
    uint256 public mode; // 0 accept, 1 refuse, 2 burn gas

    constructor(Circles cs_) {
        cs = cs_;
    }

    function setMode(uint256 m) external {
        mode = m;
    }

    function join(uint256 id) external payable {
        cs.join{value: msg.value}(id);
    }

    function contribute(uint256 id) external payable {
        cs.contribute{value: msg.value}(id);
    }

    receive() external payable {
        if (mode == 1) revert("no");
        if (mode == 2) {
            while (true) {}
        }
    }
}

contract CirclesTest is Test {
    CirclesFeeVault vault;
    Circles cs;
    address a = makeAddr("a");
    address b = makeAddr("b");
    address c = makeAddr("c");
    address stranger = makeAddr("stranger");
    uint32 constant WEEK = 7 days;

    function setUp() public {
        vault = new CirclesFeeVault(address(this), makeAddr("treasury"));
        cs = new Circles(address(this), payable(address(vault)), 50);
        vm.deal(a, 1000 ether);
        vm.deal(b, 1000 ether);
        vm.deal(c, 1000 ether);
        vm.deal(stranger, 1000 ether);
    }

    function _abc() internal view returns (address[] memory m) {
        m = new address[](3);
        (m[0], m[1], m[2]) = (a, b, c);
    }

    function _make(address[] memory m, uint128 deposit) internal returns (uint256) {
        return cs.create("Friday savers", address(0), 10 ether, deposit, WEEK, uint40(block.timestamp + 3 days), m);
    }

    function _joinAll(uint256 id, address[] memory m, uint256 deposit) internal {
        for (uint256 i; i < m.length; ++i) {
            vm.prank(m[i]);
            cs.join{value: deposit}(id);
        }
    }

    function _payAll(uint256 id, address[] memory m) internal {
        for (uint256 i; i < m.length; ++i) {
            vm.prank(m[i]);
            cs.contribute{value: 10 ether}(id);
        }
    }

    function test_fullCircle() public {
        address[] memory m = _abc();
        uint256 id = _make(m, 10 ether);
        _joinAll(id, m, 10 ether);
        Circles.CircleView memory v = cs.getCircle(id);
        assertEq(v.circle.start, block.timestamp);
        assertEq(v.round, 0);

        for (uint256 r; r < 3; ++r) {
            vm.warp(v.circle.start + r * WEEK + 1);
            _payAll(id, m);
            cs.close(id); // early: everyone has paid
        }
        // Each paid 30 and got a 30 pot less 0.5%, plus the 10 deposit back.
        assertEq(a.balance, 1000 ether - 30 ether + 29.85 ether);
        assertEq(b.balance, a.balance);
        assertEq(c.balance, a.balance);
        assertEq(address(vault).balance, 0.45 ether);
        assertEq(address(cs).balance, 0);
        v = cs.getCircle(id);
        assertEq(v.round, 3);
        assertEq(v.pots[1], 29.85 ether);

        vm.expectRevert(Circles.NotNow.selector);
        cs.close(id);
    }

    function test_missedPaymentsComeFromTheDeposit() public {
        address[] memory m = _abc();
        uint256 id = _make(m, 10 ether);
        _joinAll(id, m, 10 ether);
        uint40 start = cs.getCircle(id).circle.start;

        _payAll(id, m);
        cs.close(id);

        // Round 1: c doesn't pay. It can't close early, then its deposit covers it.
        vm.warp(start + WEEK);
        vm.prank(a);
        cs.contribute{value: 10 ether}(id);
        vm.prank(b);
        cs.contribute{value: 10 ether}(id);
        vm.expectRevert(Circles.NotNow.selector);
        cs.close(id);
        vm.warp(start + 2 * WEEK);
        uint256 b0 = b.balance;
        cs.close(id);
        assertEq(b.balance - b0, 29.85 ether); // b still gets a full pot
        Circles.CircleView memory v = cs.getCircle(id);
        assertEq(v.members[2].depositLeft, 0);
        assertEq(v.members[2].missed, 1);
        assertFalse(v.members[2].out);

        // Round 2 (c's own pot): c misses again with nothing left, so c is out and the pot is shared by a and b.
        vm.prank(a);
        cs.contribute{value: 10 ether}(id);
        vm.prank(b);
        cs.contribute{value: 10 ether}(id);
        vm.warp(start + 3 * WEEK);
        uint256 a0 = a.balance;
        b0 = b.balance;
        uint256 c0 = c.balance;
        cs.close(id);
        v = cs.getCircle(id);
        assertTrue(v.members[2].out);
        assertTrue(v.shared[2]);
        assertEq(a.balance - a0, 10 ether + 10 ether); // half the pot, plus the deposit back
        assertEq(b.balance - b0, 20 ether);
        assertEq(c.balance, c0); // nothing for c
        assertEq(address(cs).balance, 0);
        vm.prank(c);
        vm.expectRevert(Circles.NotMember.selector); // out members can't pay or top up
        cs.topUp{value: 1 ether}(id, 1 ether);
    }

    function test_topUpAndOutMembersCantPay() public {
        address[] memory m = _abc();
        uint256 id = _make(m, 20 ether);
        _joinAll(id, m, 20 ether);
        uint40 start = cs.getCircle(id).circle.start;
        vm.prank(a);
        cs.contribute{value: 10 ether}(id);
        vm.prank(b);
        cs.contribute{value: 10 ether}(id);
        vm.warp(start + WEEK);
        cs.close(id); // c's 10 came from its deposit

        vm.prank(c);
        vm.expectRevert(Circles.BadAmount.selector); // can't go above the circle's deposit
        cs.topUp{value: 11 ether}(id, 11 ether);
        vm.prank(c);
        cs.topUp{value: 10 ether}(id, 10 ether);
        assertEq(cs.getCircle(id).members[2].depositLeft, 20 ether);
        vm.prank(stranger);
        vm.expectRevert(Circles.NotMember.selector);
        cs.topUp{value: 1}(id, 1);
    }

    function test_joinRules() public {
        address[] memory m = _abc();
        uint256 id = _make(m, 10 ether);
        vm.prank(stranger);
        vm.expectRevert(Circles.NotMember.selector);
        cs.join{value: 10 ether}(id);
        vm.prank(a);
        vm.expectRevert(Circles.BadAmount.selector);
        cs.join{value: 9 ether}(id);
        vm.prank(a);
        cs.join{value: 10 ether}(id);
        vm.prank(a);
        vm.expectRevert(Circles.NotMember.selector);
        cs.join{value: 10 ether}(id);

        // Leaving before the start gives the deposit back, and the member can come back.
        uint256 a0 = a.balance;
        vm.prank(a);
        cs.leave(id);
        assertEq(a.balance - a0, 10 ether);
        vm.prank(a);
        cs.join{value: 10 ether}(id);

        vm.prank(a);
        vm.expectRevert(Circles.NotNow.selector); // can't pay before it starts
        cs.contribute{value: 10 ether}(id);

        // Not full by the deadline: it never starts, and deposits come back.
        vm.warp(block.timestamp + 3 days + 1);
        vm.prank(b);
        vm.expectRevert(Circles.NotNow.selector);
        cs.join{value: 10 ether}(id);
        assertTrue(cs.getCircle(id).cancelled);
        vm.prank(a);
        cs.leave(id);
        assertEq(address(cs).balance, 0);
    }

    function test_noLeavingOnceStarted() public {
        address[] memory m = _abc();
        uint256 id = _make(m, 10 ether);
        _joinAll(id, m, 10 ether);
        vm.prank(a);
        vm.expectRevert(Circles.NotNow.selector);
        cs.leave(id);
    }

    function test_contributeRules() public {
        address[] memory m = _abc();
        uint256 id = _make(m, 10 ether);
        _joinAll(id, m, 10 ether);
        vm.startPrank(a);
        vm.expectRevert(Circles.BadAmount.selector);
        cs.contribute{value: 1 ether}(id);
        cs.contribute{value: 10 ether}(id);
        vm.expectRevert(Circles.NotNow.selector); // round 1 hasn't opened
        cs.contribute{value: 10 ether}(id);
        vm.warp(block.timestamp + WEEK);
        cs.contribute{value: 10 ether}(id); // round 1 now open, even before round 0 is closed
        vm.stopPrank();
        vm.prank(stranger);
        vm.expectRevert(Circles.NotMember.selector);
        cs.contribute{value: 10 ether}(id);
    }

    function test_tokenCircleHasNoFee() public {
        Coin coin = new Coin();
        address[] memory m = new address[](2);
        (m[0], m[1]) = (a, b);
        uint256 id =
            cs.create("Coin pair", address(coin), 100 ether, 100 ether, WEEK, uint40(block.timestamp + 1 days), m);
        for (uint256 i; i < 2; ++i) {
            coin.mint(m[i], 300 ether);
            vm.startPrank(m[i]);
            coin.approve(address(cs), type(uint256).max);
            vm.expectRevert(Circles.BadAmount.selector); // no HYPE with a coin circle
            cs.join{value: 1}(id);
            cs.join(id);
            vm.stopPrank();
        }
        for (uint256 r; r < 2; ++r) {
            vm.warp(block.timestamp + (r == 0 ? 0 : WEEK));
            for (uint256 i; i < 2; ++i) {
                vm.prank(m[i]);
                cs.contribute(id);
            }
            cs.close(id);
        }
        assertEq(coin.balanceOf(a), 300 ether);
        assertEq(coin.balanceOf(b), 300 ether);
        assertEq(coin.balanceOf(address(cs)), 0);
        assertEq(address(vault).balance, 0);
    }

    function test_taxedTokenIsRefused() public {
        TaxCoin tax = new TaxCoin();
        address[] memory m = new address[](2);
        (m[0], m[1]) = (a, b);
        uint256 id = cs.create("Tax", address(tax), 100 ether, 100 ether, WEEK, uint40(block.timestamp + 1 days), m);
        tax.mint(a, 200 ether);
        vm.startPrank(a);
        tax.approve(address(cs), type(uint256).max);
        vm.expectRevert(Circles.BadAmount.selector);
        cs.join(id);
        vm.stopPrank();
    }

    function test_walletsThatRefuseOrBurnGasCantBlockAClose() public {
        Wallet refuse = new Wallet(cs);
        Wallet burn = new Wallet(cs);
        refuse.setMode(1);
        burn.setMode(2);
        address[] memory m = new address[](3);
        (m[0], m[1], m[2]) = (address(refuse), address(burn), a);
        uint256 id = _make(m, 10 ether);
        refuse.join{value: 10 ether}(id);
        burn.join{value: 10 ether}(id);
        vm.prank(a);
        cs.join{value: 10 ether}(id);
        uint40 start = cs.getCircle(id).circle.start;
        for (uint256 r; r < 3; ++r) {
            vm.warp(start + r * WEEK);
            refuse.contribute{value: 10 ether}(id);
            burn.contribute{value: 10 ether}(id);
            vm.prank(a);
            cs.contribute{value: 10 ether}(id);
            cs.close(id);
        }
        // Their pots and deposits wait for them.
        assertEq(cs.owed(address(refuse), address(0)), 29.85 ether + 10 ether);
        assertEq(cs.owed(address(burn), address(0)), 29.85 ether + 10 ether);
        address[] memory t = new address[](1);
        vm.expectRevert(Circles.TransferFailed.selector);
        cs.withdraw(address(refuse), t);
        refuse.setMode(0);
        cs.withdraw(address(refuse), t);
        assertEq(address(refuse).balance, 39.85 ether);
        vm.expectRevert(Circles.NothingOwed.selector);
        cs.withdraw(address(refuse), t);
    }

    function test_createRules() public {
        address[] memory m = _abc();
        uint40 by = uint40(block.timestamp + 1 days);
        vm.expectRevert(Circles.BadName.selector);
        cs.create("", address(0), 1 ether, 1 ether, WEEK, by, m);
        vm.expectRevert(Circles.BadAmount.selector); // deposit below one contribution
        cs.create("x", address(0), 1 ether, 0.5 ether, WEEK, by, m);
        vm.expectRevert(Circles.BadAmount.selector); // deposit above every round
        cs.create("x", address(0), 1 ether, 3.1 ether, WEEK, by, m);
        vm.expectRevert(Circles.InvalidConfig.selector);
        cs.create("x", address(0), 1 ether, 1 ether, 12 hours, by, m);
        vm.expectRevert(Circles.InvalidConfig.selector);
        cs.create("x", address(0), 1 ether, 1 ether, WEEK, uint40(block.timestamp + 31 days), m);
        vm.expectRevert(Circles.BadAmount.selector); // not a token
        cs.create("x", makeAddr("nothing"), 1 ether, 1 ether, WEEK, by, m);
        m[2] = a;
        vm.expectRevert(Circles.BadMembers.selector);
        cs.create("x", address(0), 1 ether, 1 ether, WEEK, by, m);
        address[] memory one = new address[](1);
        one[0] = a;
        vm.expectRevert(Circles.BadMembers.selector);
        cs.create("x", address(0), 1 ether, 1 ether, WEEK, by, one);
        vm.expectRevert(Circles.BadCircle.selector);
        cs.getCircle(0);
    }

    function test_feeIsFixedPerCircle() public {
        address[] memory m = new address[](2);
        (m[0], m[1]) = (a, b);
        uint256 old = _make(m, 10 ether);
        vm.expectRevert(Circles.InvalidConfig.selector);
        cs.setFee(201);
        cs.setFee(200);
        assertEq(cs.getCircle(old).circle.feeBps, 50);
        vm.prank(a);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, a));
        cs.setFee(0);
    }

    /// Any size, amounts, fee, and pattern of missed payments: every HYPE that went in comes out to a member, the vault,
    /// or what's owed, and the contract ends empty.
    function testFuzz_everythingAddsUp(uint8 n, uint96 contribution, uint8 depositRounds, uint16 fee, uint256 seed)
        public
    {
        n = uint8(bound(n, 2, 8));
        contribution = uint96(bound(contribution, 1e6, 50 ether));
        depositRounds = uint8(bound(depositRounds, 1, n));
        fee = uint16(bound(fee, 0, 200));
        cs.setFee(fee);
        address[] memory m = new address[](n);
        for (uint256 i; i < n; ++i) {
            m[i] = address(uint160(0x1000 + i));
            vm.deal(m[i], 10_000 ether);
        }
        uint128 deposit = uint128(contribution) * depositRounds;
        uint256 id = cs.create("f", address(0), contribution, deposit, WEEK, uint40(block.timestamp + 1 days), m);
        for (uint256 i; i < n; ++i) {
            vm.prank(m[i]);
            cs.join{value: deposit}(id);
        }
        uint256 start = block.timestamp;
        for (uint256 r; r < n; ++r) {
            vm.warp(start + r * WEEK);
            for (uint256 i; i < n; ++i) {
                Circles.Member memory mm = cs.getCircle(id).members[i];
                // About a quarter of payments are missed.
                if (mm.out || uint256(keccak256(abi.encode(seed, r, i))) % 4 == 0) continue;
                vm.prank(m[i]);
                cs.contribute{value: contribution}(id);
            }
            vm.warp(start + (r + 1) * WEEK);
            cs.close(id);
        }
        // Every wallet's balance change: what all members hold now, plus the vault, equals what they started with.
        uint256 total = address(vault).balance;
        for (uint256 i; i < n; ++i) {
            total += m[i].balance;
        }
        assertEq(total, uint256(n) * 10_000 ether);
        assertEq(address(cs).balance, 0);
        assertEq(cs.getCircle(id).round, n);
    }
}
