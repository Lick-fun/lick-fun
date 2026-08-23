// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.27;

import "forge-std/Script.sol";
import "../src/IdleLaunchpad.sol";

/**
 * @title DeployIdleLaunchpad
 * @notice Deploys the IdleLaunchpad idle-game contract, wired to the LICK founder
 *         token and the treasury multisig.
 *
 * Usage:
 *   forge script contracts/script/DeployIdleLaunchpad.s.sol:DeployIdleLaunchpad \
 *     --rpc-url $MAINNET_RPC_URL \
 *     --broadcast \
 *     --legacy \
 *     --root contracts
 *
 * Required env vars (in contracts/.env):
 *   PRIVATE_KEY      — Deployer private key
 *   LICK_TOKEN_ADDR  — The LICK founder token address (NEXT_PUBLIC_FOUNDER_TOKEN_ADDRESS)
 *   MULTISIG_ADDR    — Treasury multisig (receives the non-burned share of upgrades)
 */
contract DeployIdleLaunchpad is Script {
    function run() external {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");

        address lickToken = vm.envAddress("LICK_TOKEN_ADDR");
        require(lickToken != address(0), "LICK_TOKEN_ADDR must be set");

        address treasury = vm.envAddress("MULTISIG_ADDR");
        require(treasury != address(0), "MULTISIG_ADDR must be set");

        vm.startBroadcast(deployerPrivateKey);

        IdleLaunchpad game = new IdleLaunchpad(lickToken, treasury);
        console.log("IdleLaunchpad:        ", address(game));

        // Hand admin (treasury-setter role) to the multisig immediately.
        game.transferOwnership(treasury);
        require(game.owner() == treasury, "OWN_TRANSFER_FAILED");

        console.log("---");
        console.log("IdleLaunchpad Deploy Complete");
        console.log("LICK token:  ", lickToken);
        console.log("Treasury:    ", treasury);
        console.log("");
        console.log("=== COPY THIS INTO frontend/.env.local ===");
        console.log("NEXT_PUBLIC_IDLE_LAUNCHPAD_ADDRESS=", address(game));
        console.log("");
        console.log("=== COPY THIS INTO indexer/config.yaml ===");
        console.log("  IdleLaunchpad address:", address(game));
        console.log("  start_block: <use the block number from this deploy tx>");

        vm.stopBroadcast();
    }
}
