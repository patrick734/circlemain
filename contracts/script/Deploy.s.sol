// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {CirclesFeeVault} from "../src/CirclesFeeVault.sol";
import {Circles} from "../src/Circles.sol";

/**
 * Deploys Circles on Elysium mainnet: the fee vault and the circles contract. The fee on HYPE pots paid out is FEE_BPS (0.5%).
 *
 *   forge script script/Deploy.s.sol --rpc-url <elysium rpc> --broadcast --account <keystore>
 */
contract Deploy is Script {
    function run() external returns (CirclesFeeVault vault, Circles circles) {
        if (block.chainid != 99901 && !vm.envOr("ALLOW_OTHER_CHAIN", false)) {
            revert("Not Elysium mainnet (chain 99901)");
        }
        vm.startBroadcast();
        address owner = vm.envOr("OWNER", msg.sender);
        address treasury = vm.envOr("TREASURY", owner);
        vault = new CirclesFeeVault(owner, treasury);
        circles = new Circles(owner, payable(address(vault)), uint16(vm.envOr("FEE_BPS", uint256(50))));
        vm.stopBroadcast();
        console2.log("CirclesFeeVault:", address(vault));
        console2.log("Circles:        ", address(circles));
        console2.log("Owner:", owner, "Treasury:", treasury);
        console2.log("Deployed at block (approx):", block.number);
    }
}
