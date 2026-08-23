// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import "forge-std/Test.sol";
import "../src/VaultBuybackBurnV3.sol";

/* ════════════════════════════════ MOCKS ═══════════════════════════════════ */

/// @dev Standard ERC20 WITHOUT a burn() function — mimics the deployed founder
///      token LICK, whose on-chain bytecode lacks burn(uint256).
contract MockTokenNoBurnV3 {
    string public name = "NoBurn";
    string public symbol = "NOBURN";
    uint8 public decimals = 18;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amt) external {
        balanceOf[to] += amt;
        totalSupply += amt;
    }
    function transfer(address to, uint256 amt) external returns (bool) {
        balanceOf[msg.sender] -= amt;
        balanceOf[to] += amt;
        return true;
    }
    function transferFrom(address from, address to, uint256 amt) external returns (bool) {
        allowance[from][msg.sender] -= amt;
        balanceOf[from] -= amt;
        balanceOf[to] += amt;
        return true;
    }
    function approve(address sp, uint256 amt) external returns (bool) {
        allowance[msg.sender][sp] = amt;
        return true;
    }
}

/// @dev Mock BondingCurve: buy() mints tokens 1:1000 to caller and bumps realMon.
contract MockCurveV3 {
    MockTokenNoBurnV3 public tok;
    uint256 public realMon;
    bool public graduated;
    uint256 public constant GRADUATION_THRESHOLD = 100_000 ether;

    constructor(MockTokenNoBurnV3 _tok) { tok = _tok; }
    function setGraduated(bool g) external { graduated = g; }
    function setRealMon(uint256 r) external { realMon = r; }

    function getAmountOut(uint256 amountIn, bool) external pure returns (uint256) {
        return amountIn * 1000;
    }
    function buy(uint256 minTokensOut) external payable returns (uint256 tokensOut) {
        tokensOut = msg.value * 1000;
        require(tokensOut >= minTokensOut, "SLIPPAGE");
        realMon += msg.value;
        tok.mint(msg.sender, tokensOut);
    }
}

contract MockFactoryV3 {
    mapping(address => address) public tokenToCurve;
    function setCurve(address token, address curve) external { tokenToCurve[token] = curve; }
}

contract MockGradRouterV3 {
    mapping(address => address) public tokenToPair;
    function setPair(address token, address pair) external { tokenToPair[token] = pair; }
}

/* ════════════════════════════════ TESTS ═══════════════════════════════════ */

contract VaultBuybackBurnV3Test is Test {
    address constant DEAD = 0x000000000000000000000000000000000000dEaD;

    MockTokenNoBurnV3 token;
    MockCurveV3 curve;
    MockFactoryV3 factory;
    MockGradRouterV3 grad;
    VaultBuybackBurnV3 vault;

    address owner = makeAddr("owner");
    address attacker = makeAddr("attacker");
    address keeper = makeAddr("keeper");

    function setUp() public {
        token = new MockTokenNoBurnV3();
        curve = new MockCurveV3(token);
        factory = new MockFactoryV3();
        grad = new MockGradRouterV3();
        factory.setCurve(address(token), address(curve));
        vault = new VaultBuybackBurnV3(owner, address(0x12345), address(factory), address(grad));
    }

    // ─── H-01 fix: reconcileUntracked ───────────────────────────────────────────

    /// @notice A raw send (legacy FeeRouter path) lands in the vault's balance but
    ///         does NOT populate pendingBurn. reconcileUntracked lets the keeper
    ///         attribute it, after which execute() works exactly like V2.
    function test_H01_reconcileUntracked_enables_autonomous_execute() public {
        // Simulate the legacy raw-send path: plain value transfer, no receiveForToken.
        vm.deal(address(this), 60 ether);
        (bool ok,) = address(vault).call{value: 60 ether}("");
        assertTrue(ok);

        // pendingBurn is untouched by the raw send.
        assertEq(vault.pendingBurn(address(token)), 0, "raw send does not populate pendingBurn");
        assertEq(vault.untrackedBalance(), 60 ether, "60 MON sits untracked");

        // Keeper (permissionless, gas-only) reconciles it.
        vm.prank(keeper);
        vault.reconcileUntracked(address(token), 60 ether);

        assertEq(vault.pendingBurn(address(token)), 60 ether, "reconciled into pendingBurn");
        assertEq(vault.untrackedBalance(), 0, "no longer untracked");

        // Now execute() (called by the same permissionless keeper) succeeds autonomously.
        vm.prank(keeper);
        vault.execute(address(token));

        assertEq(token.balanceOf(DEAD), 60_000 ether, "bought tokens burned to dead");
        assertEq(vault.pendingBurn(address(token)), 0, "pending cleared");
    }

    function test_reconcileUntracked_reverts_on_zero_token() public {
        vm.deal(address(this), 1 ether);
        (bool ok,) = address(vault).call{value: 1 ether}("");
        require(ok);
        vm.expectRevert(VaultBuybackBurnV3.ZeroAddress.selector);
        vault.reconcileUntracked(address(0), 1 ether);
    }

    function test_reconcileUntracked_reverts_on_zero_amount() public {
        vm.expectRevert(VaultBuybackBurnV3.NothingUntracked.selector);
        vault.reconcileUntracked(address(token), 0);
    }

    function test_reconcileUntracked_reverts_on_unknown_token() public {
        MockTokenNoBurnV3 unknown = new MockTokenNoBurnV3();
        vm.deal(address(this), 1 ether);
        (bool ok,) = address(vault).call{value: 1 ether}("");
        require(ok);
        vm.expectRevert(VaultBuybackBurnV3.UnknownToken.selector);
        vault.reconcileUntracked(address(unknown), 1 ether);
    }

    function test_reconcileUntracked_reverts_if_amount_exceeds_untracked() public {
        vm.deal(address(this), 1 ether);
        (bool ok,) = address(vault).call{value: 1 ether}("");
        require(ok);
        vm.expectRevert(VaultBuybackBurnV3.NothingUntracked.selector);
        vault.reconcileUntracked(address(token), 2 ether); // only 1 ether untracked
    }

    /// @notice Cannot double-credit the same untracked wei to two different tokens.
    function test_reconcileUntracked_cannot_double_credit() public {
        MockTokenNoBurnV3 token2 = new MockTokenNoBurnV3();
        MockCurveV3 curve2 = new MockCurveV3(token2);
        factory.setCurve(address(token2), address(curve2));

        vm.deal(address(this), 10 ether);
        (bool ok,) = address(vault).call{value: 10 ether}("");
        require(ok);

        vault.reconcileUntracked(address(token), 10 ether);
        assertEq(vault.untrackedBalance(), 0);

        vm.expectRevert(VaultBuybackBurnV3.NothingUntracked.selector);
        vault.reconcileUntracked(address(token2), 1); // nothing left to credit
    }

    /// @notice reconcileUntracked never moves funds — vault balance is unchanged.
    function test_reconcileUntracked_does_not_move_funds() public {
        vm.deal(address(this), 10 ether);
        (bool ok,) = address(vault).call{value: 10 ether}("");
        require(ok);

        uint256 balBefore = address(vault).balance;
        vault.reconcileUntracked(address(token), 10 ether);
        assertEq(address(vault).balance, balBefore, "balance unchanged, only accounting updated");
    }

    /// @notice Partial reconciliation is allowed — the rest stays untracked for later.
    function test_reconcileUntracked_partial() public {
        vm.deal(address(this), 10 ether);
        (bool ok,) = address(vault).call{value: 10 ether}("");
        require(ok);

        vault.reconcileUntracked(address(token), 4 ether);
        assertEq(vault.pendingBurn(address(token)), 4 ether);
        assertEq(vault.untrackedBalance(), 6 ether);
    }

    /// @notice receiveForToken (the correct path) keeps totalTracked in sync and
    ///         reports zero untracked balance — reconcile is a no-op scenario.
    function test_receiveForToken_leaves_nothing_untracked() public {
        vm.deal(address(this), 60 ether);
        vault.receiveForToken{value: 60 ether}(address(token));
        assertEq(vault.untrackedBalance(), 0, "properly-attributed fees are never untracked");
        assertEq(vault.totalTracked(), 60 ether);
    }

    /// @notice totalTracked decrements correctly after execute() so untrackedBalance
    ///         stays accurate across cycles.
    function test_totalTracked_consistent_across_execute_cycle() public {
        vm.deal(address(this), 60 ether);
        vault.receiveForToken{value: 60 ether}(address(token));
        vault.execute(address(token));
        assertEq(vault.totalTracked(), 0, "totalTracked back to 0 after spend");
        assertEq(vault.untrackedBalance(), 0);
    }

    // ─── Parity with V2 behavior (execute path, guards, admin) ─────────────────

    function test_execute_below_threshold_reverts() public {
        vm.deal(address(this), 10 ether);
        vault.receiveForToken{value: 10 ether}(address(token));
        vm.expectRevert(VaultBuybackBurnV3.BelowThreshold.selector);
        vault.execute(address(token));
    }

    function test_execute_reverts_unknown_token() public {
        MockTokenNoBurnV3 unknown = new MockTokenNoBurnV3();
        vm.deal(address(this), 60 ether);
        vault.receiveForToken{value: 60 ether}(address(unknown));
        vm.expectRevert(VaultBuybackBurnV3.UnknownToken.selector);
        vault.execute(address(unknown));
    }

    function test_nearGraduation_blocks_and_preserves_funds() public {
        curve.setRealMon(99_900 ether);
        vm.deal(address(this), 60 ether);
        vault.receiveForToken{value: 60 ether}(address(token));
        vm.expectRevert(VaultBuybackBurnV3.NearGraduation.selector);
        vault.execute(address(token));
        assertEq(vault.pendingBurn(address(token)), 60 ether, "funds preserved on revert");
    }

    function test_setMaxSlippage_onlyOwner_and_capped() public {
        vm.prank(attacker);
        vm.expectRevert(VaultBuybackBurnV3.NotOwner.selector);
        vault.setMaxSlippage(100);

        vm.prank(owner);
        vm.expectRevert(VaultBuybackBurnV3.InvalidSlippage.selector);
        vault.setMaxSlippage(2001);

        vm.prank(owner);
        vault.setMaxSlippage(300);
        assertEq(vault.maxSlippageBps(), 300);
    }

    function test_constructor_rejects_zero() public {
        vm.expectRevert(VaultBuybackBurnV3.ZeroAddress.selector);
        new VaultBuybackBurnV3(address(0), address(0x1), address(0x2), address(0x3));
        vm.expectRevert(VaultBuybackBurnV3.ZeroAddress.selector);
        new VaultBuybackBurnV3(owner, address(0), address(0x2), address(0x3));
        vm.expectRevert(VaultBuybackBurnV3.ZeroAddress.selector);
        new VaultBuybackBurnV3(owner, address(0x1), address(0), address(0x3));
        vm.expectRevert(VaultBuybackBurnV3.ZeroAddress.selector);
        new VaultBuybackBurnV3(owner, address(0x1), address(0x2), address(0));
    }

    function test_sweep_onlyOwner() public {
        vm.deal(address(this), 60 ether);
        vault.receiveForToken{value: 60 ether}(address(token));

        vm.prank(attacker);
        vm.expectRevert(VaultBuybackBurnV3.NotOwner.selector);
        vault.sweep(attacker, 60 ether);

        uint256 balBefore = owner.balance;
        vm.prank(owner);
        vault.sweep(owner, 60 ether);
        assertEq(owner.balance, balBefore + 60 ether);
    }

    function test_transferOwnership() public {
        address newOwner = makeAddr("newOwner");
        vm.prank(attacker);
        vm.expectRevert(VaultBuybackBurnV3.NotOwner.selector);
        vault.transferOwnership(newOwner);

        vm.prank(owner);
        vault.transferOwnership(newOwner);
        assertEq(vault.owner(), newOwner);
    }
}
