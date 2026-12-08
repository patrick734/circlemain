// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {CirclesFeeVault} from "../src/CirclesFeeVault.sol";
import {Circles} from "../src/Circles.sol";

/// A three-member HYPE circle and a two-member $ROOM circle run to the end on a fork of Elysium. Skipped unless
/// ELYSIUM_RPC_URL is set.
///   ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract CirclesFork -vv
contract CirclesForkTest is Test {
    address constant ROOM = 0x431387f7f22370553B15cC561cD325CFd0b70ac1;

    function setUp() public {
        string memory url = vm.envOr("ELYSIUM_RPC_URL", string(""));
        if (bytes(url).length == 0) vm.skip(true);
        vm.createSelectFork(url);
    }

    function test_circles() public {
        CirclesFeeVault vault = new CirclesFeeVault(address(this), makeAddr("treasury"));
        Circles cs = new Circles(address(this), payable(address(vault)), 50);
        address[] memory m = new address[](3);
        (m[0], m[1], m[2]) = (makeAddr("ana"), makeAddr("ben"), makeAddr("cai"));
        uint256 id =
            cs.create("Friday savers", address(0), 10 ether, 10 ether, 7 days, uint40(block.timestamp + 3 days), m);
        for (uint256 i; i < 3; ++i) {
            vm.deal(m[i], 40 ether);
            vm.prank(m[i]);
            cs.join{value: 10 ether}(id);
        }
        uint256 start = block.timestamp;
        for (uint256 r; r < 3; ++r) {
            vm.warp(start + r * 7 days);
            for (uint256 i; i < 3; ++i) {
                vm.prank(m[i]);
                cs.contribute{value: 10 ether}(id);
            }
            cs.close(id);
        }
        for (uint256 i; i < 3; ++i) {
            assertEq(m[i].balance, 39.85 ether);
        }
        assertEq(address(vault).balance, 0.45 ether);
        assertEq(address(cs).balance, 0);

        address[] memory p = new address[](2);
        (p[0], p[1]) = (makeAddr("dee"), makeAddr("eli"));
        uint256 rid =
            cs.create("ROOM pair", ROOM, 100_000 ether, 100_000 ether, 7 days, uint40(block.timestamp + 1 days), p);
        for (uint256 i; i < 2; ++i) {
            deal(ROOM, p[i], 300_000 ether);
            vm.startPrank(p[i]);
            IERC20(ROOM).approve(address(cs), type(uint256).max);
            cs.join(rid);
            vm.stopPrank();
        }
        for (uint256 i; i < 2; ++i) {
            vm.prank(p[i]);
            cs.contribute(rid);
        }
        cs.close(rid);
        vm.warp(block.timestamp + 7 days);
        for (uint256 i; i < 2; ++i) {
            vm.prank(p[i]);
            cs.contribute(rid);
        }
        cs.close(rid);
        assertEq(IERC20(ROOM).balanceOf(p[0]), 300_000 ether);
        assertEq(IERC20(ROOM).balanceOf(p[1]), 300_000 ether);
        assertEq(IERC20(ROOM).balanceOf(address(cs)), 0);
        console2.log(
            "3 x 10 HYPE circle: each got a 29.85 pot and the 10 deposit back (vault 0.45); ROOM pair settled with no fee"
        );
    }
}
