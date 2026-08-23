// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.27;

import "forge-std/Script.sol";
import "../src/VaultLPSupportV3.sol";
import "../src/VaultBuybackBurnV3.sol";
import "../src/FeeRouter.sol";

/**
 * @title DeployVaultsV3
 * @notice STEP 1 of 2 — deploys VaultBuybackBurnV3 + VaultLPSupportV3 (owner = multisig).
 *
 * WHY V3 (see contracts/AUDIT_PREAUDIT.md finding H-01):
 *   The live FeeRouter (0x5BBe52...) predates the receiveForToken() audit fix and
 *   raw-sends every fee into the v2 vaults' bare receive(), which never populates
 *   the per-token pendingBurn/pendingLP mapping that execute()'s threshold check
 *   relies on. Because Factory.feeRouter / BondingCurve.feeRouter are set-once,
 *   the FeeRouter itself can never be replaced — but FeeRouter.setVaults() is
 *   OWNER-CALLABLE (NOT set-once), so we can point it at NEW vaults that add a
 *   self-healing reconcileUntracked(token, amount) function. Once wired, the
 *   Railway keeper calls reconcileUntracked() every poll cycle (no multisig
 *   action, no fund movement — it only updates internal accounting for MON the
 *   vault already holds), and buyback-burn / LP-deepening become genuinely
 *   autonomous for ALL tokens, including ones created before this migration.
 *
 * STEP 2 (Safe multisig, via safe.global) — calldata printed below:
 *   a) FeeRouter.setVaults(newLPv3, newBBv3) — re-point ALL future + existing-token
 *      fee routing at the self-healing vaults. (Old v2 vaults keep whatever balance
 *      they already hold; sweep them separately if desired — not required.)
 *
 * POST-DEPLOY:
 *   - Update indexer/config.yaml with the new vault addresses (adds v3 alongside
 *     v1/v2 in the multi-address array, same pattern already used for v1->v2).
 *   - Update script/.env: VAULT_BUYBACK_ADDR / VAULT_LP_ADDR -> new v3 addresses,
 *     and set VAULT_IS_V3=true so the keeper starts calling reconcileUntracked().
 *   - Restart the Railway keeper service.
 *
 * Usage:
 *   cd contracts
 *   forge script script/DeployVaultsV3.s.sol:DeployVaultsV3 \
 *     --rpc-url https://rpc.monad.xyz \
 *     --broadcast \
 *     --legacy
 */
contract DeployVaultsV3 is Script {
    // ─── Known mainnet addresses (verified 2026-07-17/18) ───────────────────
    address constant WMON_MAINNET      = 0x3bd359C1119dA7Da1D913D1C4D2B7c461115433A;
    address constant FEE_ROUTER        = 0x5BBe528936E627d33DE36f10d9DB946089b9E903;
    address constant LICK_ROUTER       = 0xD0cC6C69162eb0635A7d423aEb2086F1821cA844;
    address constant FACTORY           = 0x9845c5625d9f9C48e17956940485aAAAD168aA10;
    address constant GRADUATION_ROUTER = 0xb2Dc164Ac4eCDDA7Ea2D4115bC122463c65460b2;
    address constant MULTISIG          = 0x9F3fDE2C42BA3B00110fC4dc3365782dFE2743fA;

    // Currently-wired v2 vaults (left untouched — still hold their own balances).
    address constant CURRENT_BB_V2 = 0xd22bEf54aD5baeA2C21a80B91E38C5B67Cbb1822;
    address constant CURRENT_LP_V2 = 0xF1Aac85a5F964564e472BF1E0628c536b01809e0;

    function run() external {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(deployerPrivateKey);

        console.log("=== DeployVaultsV3 (Step 1 of 2) ===");
        console.log("Deployer (EOA):  ", deployer);
        console.log("Multisig (owner):", MULTISIG);
        console.log("FeeRouter:       ", FEE_ROUTER);
        console.log("LickRouter:      ", LICK_ROUTER);
        console.log("Factory:         ", FACTORY);
        console.log("GraduationRouter:", GRADUATION_ROUTER);
        console.log("WMON:            ", WMON_MAINNET);

        vm.startBroadcast(deployerPrivateKey);

        // ── 1. Deploy VaultBuybackBurnV3 (owner = multisig) ──────────────────
        VaultBuybackBurnV3 vaultBB = new VaultBuybackBurnV3(MULTISIG, LICK_ROUTER, FACTORY, GRADUATION_ROUTER);
        console.log("VaultBuybackBurnV3:", address(vaultBB));

        // ── 2. Deploy VaultLPSupportV3 (owner = multisig) ────────────────────
        VaultLPSupportV3 vaultLP = new VaultLPSupportV3(MULTISIG, LICK_ROUTER, WMON_MAINNET, GRADUATION_ROUTER, FACTORY);
        console.log("VaultLPSupportV3:  ", address(vaultLP));

        vm.stopBroadcast();

        // ── 3. Print Safe transaction calldata for Step 2 ────────────────────
        console.log("");
        console.log("=== STEP 2: Safe Multisig Transaction (submit via safe.global) ===");
        console.log("");
        console.log("-- Tx: Re-wire FeeRouter to the new V3 vaults --");
        console.log("  To:   ", FEE_ROUTER);
        console.log("  Data: ", vm.toString(abi.encodeWithSignature(
            "setVaults(address,address)", address(vaultLP), address(vaultBB)
        )));
        console.log("");
        console.log("NOTE: this does NOT sweep the old v2 vaults (0xd22bEf54.../0xF1Aac85a...)");
        console.log("      - they keep whatever balance they already hold. Sweep separately");
        console.log("      via VaultBuybackBurnV2.sweep(...) / VaultLPSupport.sweep(...) if desired.");
        console.log("");
        console.log("=== POST-DEPLOY ===");
        console.log("indexer/config.yaml  VaultBuybackBurn address (add v3):", address(vaultBB));
        console.log("indexer/config.yaml  VaultLPSupport   address (add v3):", address(vaultLP));
        console.log("script/.env          VAULT_BUYBACK_ADDR=", address(vaultBB));
        console.log("script/.env          VAULT_LP_ADDR=      ", address(vaultLP));
        console.log("script/.env          VAULT_IS_V3=true");
        console.log("Then restart the Railway keeper service.");
    }
}
