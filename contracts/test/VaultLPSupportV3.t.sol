// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import "forge-std/Test.sol";
import "../src/VaultLPSupportV3.sol";

/* ════════════════════════════════ MOCKS ═══════════════════════════════════ */

contract MockTokenLPV3 {
    string public name = "Mock";
    string public symbol = "MOCK";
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

/// @dev Minimal WMON mock.
contract MockWMONV3 {
    mapping(address => uint256) public balanceOf;
    function deposit() external payable { balanceOf[msg.sender] += msg.value; }
    function withdraw(uint256 wad) external {
        balanceOf[msg.sender] -= wad;
        (bool ok,) = msg.sender.call{value: wad}("");
        require(ok);
    }
    function transfer(address to, uint256 value) external returns (bool) {
        balanceOf[msg.sender] -= value;
        balanceOf[to] += value;
        return true;
    }
    receive() external payable { balanceOf[msg.sender] += msg.value; }
}

/// @dev Minimal LickRouter mock: swapExactETHForTokens mints tokens 1:1000 to `to`.
contract MockLickRouterLPV3 {
    MockTokenLPV3 public tok;
    constructor(MockTokenLPV3 _tok) { tok = _tok; }
    function getAmountOut(uint256 amountIn, uint256, uint256) external pure returns (uint256) {
        return amountIn * 1000;
    }
    function swapExactETHForTokens(address, uint256 amountOutMin, address to, uint256)
        external payable returns (uint256 amountOut)
    {
        amountOut = msg.value * 1000;
        require(amountOut >= amountOutMin, "SLIPPAGE");
        tok.mint(to, amountOut);
    }
}

/// @dev Minimal pair: token0=token, token1=wmon. mint() "burns" whatever token+wmon
///      balance the pair currently holds by just recording lpBurned = sum, and
///      resets its own holdings to simulate reserves absorbing the deposit.
contract MockPairLPV3 {
    address public token0;
    address public token1;
    MockTokenLPV3 public tok;
    MockWMONV3 public wm;
    uint112 public r0 = 1_000_000 ether > type(uint112).max ? type(uint112).max : uint112(1_000_000 ether);
    uint112 public r1 = 1_000_000 ether > type(uint112).max ? type(uint112).max : uint112(1_000_000 ether);

    constructor(address _token0, address _token1, MockTokenLPV3 _tok, MockWMONV3 _wm) {
        token0 = _token0;
        token1 = _token1;
        tok = _tok;
        wm = _wm;
    }

    function getReserves() external view returns (uint112, uint112, uint32) {
        return (r0, r1, 0);
    }

    function mint(address) external returns (uint256 liquidity) {
        uint256 tokBal = tok.balanceOf(address(this));
        uint256 wmBal = wm.balanceOf(address(this));
        liquidity = tokBal + wmBal; // arbitrary but non-zero if anything was sent
    }
}

contract MockGradRouterLPV3 {
    mapping(address => address) public tokenToPair;
    function setPair(address token, address pair) external { tokenToPair[token] = pair; }
}

contract MockFactoryLPV3 {
    mapping(address => address) public tokenToCurve;
    function setCurve(address token, address curve) external { tokenToCurve[token] = curve; }
}

/* ════════════════════════════════ TESTS ═══════════════════════════════════ */

contract VaultLPSupportV3Test is Test {
    MockTokenLPV3 token;
    MockWMONV3 wmon;
    MockLickRouterLPV3 router;
    MockPairLPV3 pair;
    MockGradRouterLPV3 grad;
    MockFactoryLPV3 factory;
    VaultLPSupportV3 vault;

    address owner = makeAddr("owner");
    address attacker = makeAddr("attacker");
    address keeper = makeAddr("keeper");

    function setUp() public {
        token = new MockTokenLPV3();
        wmon = new MockWMONV3();
        router = new MockLickRouterLPV3(token);
        pair = new MockPairLPV3(address(token), address(wmon), token, wmon);
        grad = new MockGradRouterLPV3();
        factory = new MockFactoryLPV3();

        grad.setPair(address(token), address(pair));
        // Give the vault SOME curve mapping too, just for reconcileUntracked's
        // "is this a real token" check (execute() itself doesn't use factory).
        factory.setCurve(address(token), address(0xC0FFEE));

        vault = new VaultLPSupportV3(owner, address(router), address(wmon), address(grad), address(factory));
    }

    // ─── H-01 fix: reconcileUntracked ───────────────────────────────────────────

    function test_H01_reconcileUntracked_enables_autonomous_execute() public {
        // Simulate the legacy raw-send path.
        vm.deal(address(this), 60 ether);
        (bool ok,) = address(vault).call{value: 60 ether}("");
        assertTrue(ok);

        assertEq(vault.pendingLP(address(token)), 0, "raw send does not populate pendingLP");
        assertEq(vault.untrackedBalance(), 60 ether);

        vm.prank(keeper);
        vault.reconcileUntracked(address(token), 60 ether);

        assertEq(vault.pendingLP(address(token)), 60 ether);
        assertEq(vault.untrackedBalance(), 0);

        vm.prank(keeper);
        vault.execute(address(token)); // must not revert
        assertEq(vault.pendingLP(address(token)), 0);
    }

    function test_reconcileUntracked_reverts_on_zero_token() public {
        vm.deal(address(this), 1 ether);
        (bool ok,) = address(vault).call{value: 1 ether}("");
        require(ok);
        vm.expectRevert(VaultLPSupportV3.ZeroAddress.selector);
        vault.reconcileUntracked(address(0), 1 ether);
    }

    function test_reconcileUntracked_reverts_on_zero_amount() public {
        vm.expectRevert(VaultLPSupportV3.NothingUntracked.selector);
        vault.reconcileUntracked(address(token), 0);
    }

    function test_reconcileUntracked_reverts_on_unknown_token() public {
        MockTokenLPV3 unknown = new MockTokenLPV3();
        vm.deal(address(this), 1 ether);
        (bool ok,) = address(vault).call{value: 1 ether}("");
        require(ok);
        vm.expectRevert(VaultLPSupportV3.UnknownToken.selector);
        vault.reconcileUntracked(address(unknown), 1 ether);
    }

    function test_reconcileUntracked_reverts_if_amount_exceeds_untracked() public {
        vm.deal(address(this), 1 ether);
        (bool ok,) = address(vault).call{value: 1 ether}("");
        require(ok);
        vm.expectRevert(VaultLPSupportV3.NothingUntracked.selector);
        vault.reconcileUntracked(address(token), 2 ether);
    }

    function test_reconcileUntracked_does_not_move_funds() public {
        vm.deal(address(this), 10 ether);
        (bool ok,) = address(vault).call{value: 10 ether}("");
        require(ok);

        uint256 balBefore = address(vault).balance;
        vault.reconcileUntracked(address(token), 10 ether);
        assertEq(address(vault).balance, balBefore);
    }

    function test_reconcileUntracked_partial() public {
        vm.deal(address(this), 10 ether);
        (bool ok,) = address(vault).call{value: 10 ether}("");
        require(ok);

        vault.reconcileUntracked(address(token), 4 ether);
        assertEq(vault.pendingLP(address(token)), 4 ether);
        assertEq(vault.untrackedBalance(), 6 ether);
    }

    function test_receiveForToken_leaves_nothing_untracked() public {
        vm.deal(address(this), 60 ether);
        vault.receiveForToken{value: 60 ether}(address(token));
        assertEq(vault.untrackedBalance(), 0);
        assertEq(vault.totalTracked(), 60 ether);
    }

    // ─── Parity with V2 behavior ────────────────────────────────────────────────

    function test_execute_below_threshold_reverts() public {
        vm.deal(address(this), 10 ether);
        vault.receiveForToken{value: 10 ether}(address(token));
        vm.expectRevert(VaultLPSupportV3.BelowThreshold.selector);
        vault.execute(address(token));
    }

    function test_execute_not_graduated_reverts() public {
        MockTokenLPV3 unGraduated = new MockTokenLPV3();
        vm.deal(address(this), 60 ether);
        vault.receiveForToken{value: 60 ether}(address(unGraduated));
        vm.expectRevert(VaultLPSupportV3.NotGraduated.selector);
        vault.execute(address(unGraduated));
    }

    function test_setMaxSlippage_onlyOwner_and_capped() public {
        vm.prank(attacker);
        vm.expectRevert(VaultLPSupportV3.NotOwner.selector);
        vault.setMaxSlippage(100);

        vm.prank(owner);
        vm.expectRevert(VaultLPSupportV3.InvalidSlippage.selector);
        vault.setMaxSlippage(2001);

        vm.prank(owner);
        vault.setMaxSlippage(300);
        assertEq(vault.maxSlippageBps(), 300);
    }

    function test_constructor_rejects_zero() public {
        vm.expectRevert(VaultLPSupportV3.ZeroAddress.selector);
        new VaultLPSupportV3(address(0), address(0x1), address(0x2), address(0x3), address(0x4));
        vm.expectRevert(VaultLPSupportV3.ZeroAddress.selector);
        new VaultLPSupportV3(owner, address(0), address(0x2), address(0x3), address(0x4));
        vm.expectRevert(VaultLPSupportV3.ZeroAddress.selector);
        new VaultLPSupportV3(owner, address(0x1), address(0), address(0x3), address(0x4));
        vm.expectRevert(VaultLPSupportV3.ZeroAddress.selector);
        new VaultLPSupportV3(owner, address(0x1), address(0x2), address(0), address(0x4));
        vm.expectRevert(VaultLPSupportV3.ZeroAddress.selector);
        new VaultLPSupportV3(owner, address(0x1), address(0x2), address(0x3), address(0));
    }

    function test_sweep_onlyOwner() public {
        vm.deal(address(this), 60 ether);
        vault.receiveForToken{value: 60 ether}(address(token));

        vm.prank(attacker);
        vm.expectRevert(VaultLPSupportV3.NotOwner.selector);
        vault.sweep(attacker, 60 ether);

        uint256 balBefore = owner.balance;
        vm.prank(owner);
        vault.sweep(owner, 60 ether);
        assertEq(owner.balance, balBefore + 60 ether);
    }

    function test_transferOwnership() public {
        address newOwner = makeAddr("newOwner");
        vm.prank(attacker);
        vm.expectRevert(VaultLPSupportV3.NotOwner.selector);
        vault.transferOwnership(newOwner);

        vm.prank(owner);
        vault.transferOwnership(newOwner);
        assertEq(vault.owner(), newOwner);
    }
}
