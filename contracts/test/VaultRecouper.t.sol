// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import "forge-std/Test.sol";
import "../src/VaultRecouper.sol";

/* ════════════════════════════════ MOCKS ═══════════════════════════════════ */

/// @dev Mimics a vault's receiveForToken(address) entrypoint + per-token accounting.
contract MockVault {
    mapping(address => uint256) public pending;
    bool public reject;

    function setReject(bool r) external { reject = r; }

    function receiveForToken(address token) external payable {
        require(!reject, "REJECT");
        require(token != address(0), "ZERO_TOKEN");
        pending[token] += msg.value;
    }
}

/// @dev A vault WITHOUT receiveForToken — the low-level call should fail cleanly.
contract MockVaultNoFn {
    // no receiveForToken, no payable receive → call with value + data reverts
}

/* ════════════════════════════════ TESTS ═══════════════════════════════════ */

contract VaultRecouperTest is Test {
    VaultRecouper recouper;
    MockVault vault;

    address token = makeAddr("token");
    address caller = makeAddr("caller");

    function setUp() public {
        recouper = new VaultRecouper();
        vault = new MockVault();
    }

    // ─── Happy path: correct attribution ───────────────────────────────────────

    function test_recover_attributes_to_token() public {
        vm.deal(caller, 100 ether);
        vm.prank(caller);
        recouper.recover{value: 40 ether}(payable(address(vault)), token);

        assertEq(vault.pending(token), 40 ether, "MON attributed to token");
        assertEq(address(vault).balance, 40 ether, "vault received MON");
        assertEq(address(recouper).balance, 0, "recouper holds nothing after recover");
    }

    function test_recover_accumulates() public {
        vm.deal(caller, 100 ether);
        vm.startPrank(caller);
        recouper.recover{value: 10 ether}(payable(address(vault)), token);
        recouper.recover{value: 15 ether}(payable(address(vault)), token);
        vm.stopPrank();
        assertEq(vault.pending(token), 25 ether, "accumulated across calls");
    }

    // ─── Input validation ───────────────────────────────────────────────────────

    function test_recover_zero_value_reverts() public {
        vm.expectRevert(bytes("ZERO_VALUE"));
        recouper.recover{value: 0}(payable(address(vault)), token);
    }

    function test_recover_zero_vault_reverts() public {
        vm.deal(address(this), 1 ether);
        vm.expectRevert(bytes("ZERO_VAULT"));
        recouper.recover{value: 1 ether}(payable(address(0)), token);
    }

    function test_recover_zero_token_reverts() public {
        vm.deal(address(this), 1 ether);
        vm.expectRevert(bytes("ZERO_TOKEN"));
        recouper.recover{value: 1 ether}(payable(address(vault)), address(0));
    }

    // ─── Vault rejection surfaces as a revert (funds not silently lost) ─────────

    function test_recover_vault_rejection_reverts() public {
        vault.setReject(true);
        vm.deal(address(this), 1 ether);
        vm.expectRevert(bytes("VAULT_REJECTED"));
        recouper.recover{value: 1 ether}(payable(address(vault)), token);
    }

    function test_recover_vault_without_receiveForToken_reverts() public {
        MockVaultNoFn bad = new MockVaultNoFn();
        vm.deal(address(this), 1 ether);
        vm.expectRevert(bytes("VAULT_REJECTED"));
        recouper.recover{value: 1 ether}(payable(address(bad)), token);
    }

    // ─── On revert, the recouper does not retain funds ──────────────────────────

    function test_recover_no_funds_stuck_on_revert() public {
        vault.setReject(true);
        vm.deal(address(this), 1 ether);
        try recouper.recover{value: 1 ether}(payable(address(vault)), token) {
            fail();
        } catch {
            // The whole tx reverts, so msg.value is refunded — recouper holds nothing.
            assertEq(address(recouper).balance, 0, "no funds trapped in recouper");
        }
    }

    // ─── receive() accepts stray MON (documented L-01 residual) ─────────────────

    function test_receive_accepts_stray_mon() public {
        vm.deal(address(this), 1 ether);
        (bool ok,) = address(recouper).call{value: 1 ether}("");
        assertTrue(ok, "recouper accepts stray MON via receive()");
        assertEq(address(recouper).balance, 1 ether);
        // NOTE: there is no owner sweep; stray MON with no matching recover() call
        // stays here. Acceptable for a transient bridge contract (see AUDIT_PREAUDIT L-01).
    }
}
