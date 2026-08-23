// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import "forge-std/Test.sol";
import "../src/VaultBuybackBurnV2.sol";
import "../src/VaultBuybackBurn.sol";

/* ════════════════════════════════ MOCKS ═══════════════════════════════════ */

/// @dev Standard ERC20 WITHOUT a burn() function — mimics the deployed founder
///      token LICK (0x0236787a...), whose on-chain bytecode lacks burn(uint256).
///      This is the exact condition V2 (dead-address transfer) is designed to handle
///      and that the deployed V1 (token.burn()) cannot.
contract MockTokenNoBurn {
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
    // NOTE: intentionally NO burn(uint256).
}

/// @dev Mock BondingCurve: buy() mints tokens 1:1000 to caller and bumps realMon.
contract MockCurveV2 {
    MockTokenNoBurn public tok;
    uint256 public realMon;
    bool public graduated;
    uint256 public constant GRADUATION_THRESHOLD = 100_000 ether;

    constructor(MockTokenNoBurn _tok) { tok = _tok; }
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

contract MockFactoryV2 {
    mapping(address => address) public tokenToCurve;
    function setCurve(address token, address curve) external { tokenToCurve[token] = curve; }
}

contract MockGradRouterV2 {
    mapping(address => address) public tokenToPair;
    function setPair(address token, address pair) external { tokenToPair[token] = pair; }
}

/// @dev Minimal pair exposing reserves + token0 for _quoteSwap.
contract MockPairV2 {
    uint112 public r0;
    uint112 public r1;
    address public token0;
    constructor(address _token0, uint112 _r0, uint112 _r1) {
        token0 = _token0; r0 = _r0; r1 = _r1;
    }
    function getReserves() external view returns (uint112, uint112, uint32) {
        return (r0, r1, 0);
    }
}

/// @dev Minimal LickRouter mock: swapExactETHForTokens mints tokens 1:1000 to `to`.
contract MockLickRouterV2 {
    MockTokenNoBurn public tok;
    constructor(MockTokenNoBurn _tok) { tok = _tok; }
    function getAmountOut(uint256 amountIn, uint256, uint256) external pure returns (uint256) {
        return amountIn * 1000;
    }
    function getPair(address) external pure returns (address) { return address(0); }
    function swapExactETHForTokens(address, uint256 amountOutMin, address to, uint256)
        external payable returns (uint256 amountOut)
    {
        amountOut = msg.value * 1000;
        require(amountOut >= amountOutMin, "SLIPPAGE");
        tok.mint(to, amountOut);
    }
}

/* ════════════════════════════════ TESTS ═══════════════════════════════════ */

contract VaultBuybackBurnV2Test is Test {
    address constant DEAD = 0x000000000000000000000000000000000000dEaD;

    MockTokenNoBurn token;
    MockCurveV2 curve;
    MockFactoryV2 factory;
    MockGradRouterV2 grad;
    VaultBuybackBurnV2 vault;

    address owner = makeAddr("owner");
    address attacker = makeAddr("attacker");

    function setUp() public {
        token = new MockTokenNoBurn();
        curve = new MockCurveV2(token);
        factory = new MockFactoryV2();
        grad = new MockGradRouterV2();
        factory.setCurve(address(token), address(curve));
        vault = new VaultBuybackBurnV2(owner, address(0x12345), address(factory), address(grad));
    }

    // ─── H-01: the core reason V2 exists ───────────────────────────────────────

    /// @notice A token WITHOUT burn() must still let execute() complete via the
    ///         dead-address transfer. This is the exact founder-token (LICK) case.
    function test_H01_execute_succeeds_for_token_without_burn() public {
        vm.deal(address(this), 60 ether);
        vault.receiveForToken{value: 60 ether}(address(token));

        vault.execute(address(token)); // must NOT revert

        // 60 MON * 1000 = 60,000 tokens bought, all sent to dead address.
        assertEq(token.balanceOf(DEAD), 60_000 ether, "tokens sent to dead address");
        assertEq(token.balanceOf(address(vault)), 0, "vault holds no tokens");
        assertEq(vault.pendingBurn(address(token)), 0, "pending cleared");
    }

    /// @notice Proof of the defect V2 fixes: the deployed V1 vault, given the SAME
    ///         burn()-less token, reverts at the token.burn() step.
    function test_H01_v1_reverts_for_token_without_burn() public {
        VaultBuybackBurn v1 = new VaultBuybackBurn(owner, address(0x12345), address(factory), address(grad));
        vm.deal(address(this), 60 ether);
        v1.receiveForToken{value: 60 ether}(address(token));

        // V1 buys ok, then calls token.burn(...) which does not exist → revert.
        vm.expectRevert();
        v1.execute(address(token));
    }

    // ─── Post-graduation DEX-swap path (coverage of the graduated branch) ──────

    /// @notice Once graduated, execute() swaps via the LickRouter and sends the
    ///         bought tokens to the dead address.
    function test_execute_graduated_swaps_via_dex_and_deadtransfers() public {
        // Wire a mock router + pair, and mark the curve graduated.
        MockLickRouterV2 router = new MockLickRouterV2(token);
        MockPairV2 pair = new MockPairV2(address(token), 1_000_000 ether, 1_000_000 ether);
        VaultBuybackBurnV2 gv = new VaultBuybackBurnV2(owner, address(router), address(factory), address(grad));
        curve.setGraduated(true);
        grad.setPair(address(token), address(pair));

        vm.deal(address(this), 60 ether);
        gv.receiveForToken{value: 60 ether}(address(token));
        gv.execute(address(token));

        assertEq(token.balanceOf(DEAD), 60_000 ether, "swapped tokens sent to dead");
        assertEq(gv.pendingBurn(address(token)), 0, "pending cleared");
    }

    /// @notice Graduated path with an unmigrated pair (sentinel address(1)) reverts.
    function test_execute_graduated_unready_pair_reverts() public {
        MockLickRouterV2 router = new MockLickRouterV2(token);
        VaultBuybackBurnV2 gv = new VaultBuybackBurnV2(owner, address(router), address(factory), address(grad));
        curve.setGraduated(true);
        grad.setPair(address(token), address(0x1)); // mid-migration sentinel

        vm.deal(address(this), 60 ether);
        gv.receiveForToken{value: 60 ether}(address(token));
        vm.expectRevert(VaultBuybackBurnV2.UnknownToken.selector);
        gv.execute(address(token));
    }

    // ─── totalSupply semantics (M-01) — documents the caveat ───────────────────

    /// @notice V2's dead-address transfer does NOT reduce totalSupply (unlike a true
    ///         burn). This test pins the behavior so any supply/mcap consumer change
    ///         is a conscious decision (see AUDIT_PREAUDIT.md M-01).
    function test_M01_deadTransfer_does_not_reduce_totalSupply() public {
        vm.deal(address(this), 60 ether);
        vault.receiveForToken{value: 60 ether}(address(token));
        vault.execute(address(token));

        // 60,000 tokens minted by the curve buy; all now at dead address.
        assertEq(token.totalSupply(), 60_000 ether, "totalSupply unchanged by dead transfer");
        assertEq(token.balanceOf(DEAD), 60_000 ether, "supply is parked at dead, not destroyed");
    }

    // ─── C-01/C-02 parity with V1 ──────────────────────────────────────────────

    function test_execute_reverts_unknown_token() public {
        MockTokenNoBurn unknown = new MockTokenNoBurn();
        vm.deal(address(this), 60 ether);
        vault.receiveForToken{value: 60 ether}(address(unknown));
        vm.expectRevert(VaultBuybackBurnV2.UnknownToken.selector);
        vault.execute(address(unknown));
    }

    function test_execute_below_threshold_reverts() public {
        vm.deal(address(this), 10 ether);
        vault.receiveForToken{value: 10 ether}(address(token));
        vm.expectRevert(VaultBuybackBurnV2.BelowThreshold.selector);
        vault.execute(address(token));
    }

    function test_nearGraduation_blocks_and_preserves_funds() public {
        curve.setRealMon(99_900 ether);
        vm.deal(address(this), 60 ether);
        vault.receiveForToken{value: 60 ether}(address(token));
        vm.expectRevert(VaultBuybackBurnV2.NearGraduation.selector);
        vault.execute(address(token));
        assertEq(vault.pendingBurn(address(token)), 60 ether, "funds preserved on revert");
    }

    function test_C02_slippage_default_500bps() public view {
        assertEq(vault.maxSlippageBps(), 500, "default 5% slippage");
    }

    function test_setMaxSlippage_onlyOwner_and_capped() public {
        vm.prank(attacker);
        vm.expectRevert(VaultBuybackBurnV2.NotOwner.selector);
        vault.setMaxSlippage(100);

        vm.prank(owner);
        vm.expectRevert(VaultBuybackBurnV2.InvalidSlippage.selector);
        vault.setMaxSlippage(2001);

        vm.prank(owner);
        vault.setMaxSlippage(300);
        assertEq(vault.maxSlippageBps(), 300);
    }

    function test_constructor_rejects_zero() public {
        vm.expectRevert(VaultBuybackBurnV2.ZeroAddress.selector);
        new VaultBuybackBurnV2(address(0), address(0x1), address(0x2), address(0x3));
        vm.expectRevert(VaultBuybackBurnV2.ZeroAddress.selector);
        new VaultBuybackBurnV2(owner, address(0), address(0x2), address(0x3));
        vm.expectRevert(VaultBuybackBurnV2.ZeroAddress.selector);
        new VaultBuybackBurnV2(owner, address(0x1), address(0), address(0x3));
        vm.expectRevert(VaultBuybackBurnV2.ZeroAddress.selector);
        new VaultBuybackBurnV2(owner, address(0x1), address(0x2), address(0));
    }

    // ─── Sweep (owner recovery) ────────────────────────────────────────────────

    function test_sweep_onlyOwner() public {
        vm.deal(address(this), 60 ether);
        vault.receiveForToken{value: 60 ether}(address(token));

        vm.prank(attacker);
        vm.expectRevert(VaultBuybackBurnV2.NotOwner.selector);
        vault.sweep(attacker, 60 ether);

        uint256 balBefore = owner.balance;
        vm.prank(owner);
        vault.sweep(owner, 60 ether);
        assertEq(owner.balance, balBefore + 60 ether, "owner received swept MON");
    }

    function test_transferOwnership() public {
        address newOwner = makeAddr("newOwner");
        vm.prank(attacker);
        vm.expectRevert(VaultBuybackBurnV2.NotOwner.selector);
        vault.transferOwnership(newOwner);

        vm.prank(owner);
        vault.transferOwnership(newOwner);
        assertEq(vault.owner(), newOwner);
    }
}
