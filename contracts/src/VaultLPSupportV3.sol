// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

interface ILickRouterForLPV3 {
    function swapExactETHForTokens(
        address token,
        uint256 amountOutMin,
        address to,
        uint256 deadline
    ) external payable returns (uint256 amountOut);
    function getAmountOut(uint256 amountIn, uint256 reserveIn, uint256 reserveOut) external pure returns (uint256);
}

interface ILickPairForLPV3 {
    function mint(address to) external returns (uint256 liquidity);
    function token0() external view returns (address);
    function token1() external view returns (address);
    function getReserves() external view returns (uint112, uint112, uint32);
}

interface IWMONVaultV3 {
    function deposit() external payable;
    function withdraw(uint256 wad) external;
    function transfer(address to, uint256 value) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

/// @notice GraduationRouter lookup — authoritative source of each token's pair (audit C-01).
interface IGraduationRouterForLPV3 {
    function tokenToPair(address token) external view returns (address);
}

/// @notice Factory lookup — used ONLY to validate that a token is real before
///         `reconcileUntracked` credits it (mirrors the C-01 authoritative-lookup
///         pattern used in `VaultBuybackBurnV3`). `execute()` itself still resolves
///         everything from GraduationRouter, unchanged from V2.
interface IFactoryForLPV3 {
    function tokenToCurve(address token) external view returns (address);
}

/**
 * @title VaultLPSupportV3
 * @notice Accumulates MON per-token from FeeRouter, then executes automated
 *         LP deepening once the per-token balance reaches EXECUTION_THRESHOLD.
 *
 * @dev V3 is IDENTICAL to `VaultLPSupport` (v2) with ONE addition:
 *      `reconcileUntracked(token)` — see `VaultBuybackBurnV3` for the full
 *      rationale (contracts/AUDIT_PREAUDIT.md finding H-01). In short: the
 *      currently-deployed FeeRouter raw-sends fees into this vault's bare
 *      `receive()`, which never populates `pendingLP[token]`, so the keeper can
 *      never autonomously reach the execute() threshold from organic fees alone.
 *      `reconcileUntracked` lets the permissionless keeper wallet attribute that
 *      already-present balance to a token's `pendingLP` on-chain, with no change
 *      to fund custody and no multisig action required.
 *
 * @dev Execution flow (post-graduation only — pre-graduation tokens hold):
 *   1. Split the accumulated MON in half.
 *   2. Use half to buy the token via LickRouter (DEX swap).
 *   3. Wrap the other half as WMON.
 *   4. Transfer both WMON + tokens to the LickPair.
 *   5. Call pair.mint(address(0xdead)) — LP tokens are permanently burned.
 *
 * Anyone can call execute() / reconcileUntracked() once conditions are met —
 * both are fully permissionless. Owner (multisig) retains emergency sweep().
 * Pre-graduation tokens accumulate and can be executed after graduation.
 */
contract VaultLPSupportV3 is ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ─── Constants ────────────────────────────────────────────────────────────

    /// @notice MON required per-token before execute() may be called (50 MON).
    uint256 public constant EXECUTION_THRESHOLD = 50 ether;

    /// @notice Burn address for LP tokens (permanent lock).
    address public constant BURN_ADDRESS = address(0xdead);

    /// @notice Basis-point denominator.
    uint256 public constant BPS_DENOM = 10_000;

    // ─── State ────────────────────────────────────────────────────────────────

    /// @notice Owner authorised to sweep funds and update config (multisig/timelock).
    address public owner;

    /// @notice LickRouter address for DEX swaps.
    address public lickRouter;

    /// @notice WMON address for wrapping native MON before adding liquidity.
    address public wmon;

    /// @notice GraduationRouter — authoritative source of each token's pair (audit C-01).
    address public immutable graduationRouter;

    /// @notice Factory — used only to validate tokens for `reconcileUntracked` (see above).
    address public immutable factory;

    /// @notice Max allowed swap slippage in bps (audit C-02). Default 5% = 500.
    uint256 public maxSlippageBps = 500;

    /// @notice Per-token accumulated MON awaiting LP execution.
    mapping(address => uint256) public pendingLP;

    /// @notice Running sum of every live `pendingLP[token]` balance. See
    ///         `VaultBuybackBurnV3.totalTracked` for the full invariant explanation.
    uint256 public totalTracked;

    // ─── Events ───────────────────────────────────────────────────────────────

    event Deposited(address indexed token, address indexed sender, uint256 amount);
    event Executed(address indexed token, uint256 monAdded, uint256 lpBurned);
    event Reconciled(address indexed token, address indexed caller, uint256 amount);
    event Swept(address indexed to, uint256 amount);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event LickRouterSet(address indexed router);
    event MaxSlippageSet(uint256 bps);

    // ─── Errors ───────────────────────────────────────────────────────────────

    error NotOwner();
    error ZeroAddress();
    error SweepFailed();
    error BelowThreshold();
    error PairNotFound();
    error InvalidSlippage();
    error NotGraduated();
    error UnknownToken();
    error NothingUntracked();

    // ─── Constructor ──────────────────────────────────────────────────────────

    constructor(address _owner, address _lickRouter, address _wmon, address _graduationRouter, address _factory) {
        if (_owner == address(0)) revert ZeroAddress();
        if (_lickRouter == address(0)) revert ZeroAddress();
        if (_wmon == address(0)) revert ZeroAddress();
        if (_graduationRouter == address(0)) revert ZeroAddress();
        if (_factory == address(0)) revert ZeroAddress();
        owner = _owner;
        lickRouter = _lickRouter;
        wmon = _wmon;
        graduationRouter = _graduationRouter;
        factory = _factory;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    // ─── Receive from FeeRouter ───────────────────────────────────────────────

    /**
     * @notice Called by FeeRouter to deposit LP support MON tagged to a specific token.
     * @param token The LickToken address these fees relate to.
     */
    function receiveForToken(address token) external payable {
        if (token == address(0)) revert ZeroAddress();
        pendingLP[token] += msg.value;
        totalTracked += msg.value;
        emit Deposited(token, msg.sender, msg.value);
    }

    /// @notice Fallback — accept untagged MON (legacy raw-send path, or stranded
    ///         ETH recovery). Does NOT update pendingLP/totalTracked — see
    ///         `reconcileUntracked`.
    receive() external payable {}

    // ─── Reconcile untracked balance (H-01 fix) ────────────────────────────────

    /**
     * @notice Attribute currently-untracked vault balance to `token`'s `pendingLP`.
     * @dev See `VaultBuybackBurnV3.reconcileUntracked` for the full rationale — this
     *      is the LP-side mirror. Permissionless, never moves funds, only updates
     *      internal accounting for MON already held by this vault.
     */
    function reconcileUntracked(address token, uint256 amount) external nonReentrant {
        if (token == address(0)) revert ZeroAddress();
        if (amount == 0) revert NothingUntracked();
        if (IFactoryForLPV3(factory).tokenToCurve(token) == address(0)) revert UnknownToken();

        uint256 untracked = untrackedBalance();
        if (amount > untracked) revert NothingUntracked();

        pendingLP[token] += amount;
        totalTracked += amount;

        emit Reconciled(token, msg.sender, amount);
    }

    /// @notice How much of this vault's MON balance is not yet attributed to any
    ///         token's `pendingLP` (i.e. arrived via the legacy raw-send path).
    function untrackedBalance() public view returns (uint256) {
        uint256 bal = address(this).balance;
        return bal > totalTracked ? bal - totalTracked : 0;
    }

    // ─── Execute LP support ───────────────────────────────────────────────────

    /**
     * @notice Execute LP deepening for a specific graduated token.
     * @dev Permissionless — anyone can call once pendingLP[token] >= EXECUTION_THRESHOLD.
     *      The pair is resolved AUTHORITATIVELY from the GraduationRouter — caller cannot
     *      supply a malicious pair (audit C-01). The swap uses on-chain slippage protection
     *      (audit C-02). Liquidity is added PROPORTIONAL to post-swap reserves so the mint
     *      consumes both sides fully — no dust, no manipulation profit (audit H-01/H-02).
     *      Any unavoidable rounding leftover is wrapped back into pendingLP for the token.
     *
     * @param token The LickToken address to add liquidity for.
     */
    function execute(address token) external nonReentrant {
        uint256 amount = pendingLP[token];
        if (amount < EXECUTION_THRESHOLD) revert BelowThreshold();

        // ── Resolve the authoritative pair (audit C-01) ──────────────────────
        address pair = IGraduationRouterForLPV3(graduationRouter).tokenToPair(token);
        if (pair == address(0) || pair == address(0x1)) revert NotGraduated();

        // Clear pending balance before interactions (CEI). Keep totalTracked in sync.
        pendingLP[token] = 0;
        totalTracked -= amount;

        // ── Step 1: Buy tokens with half the MON (slippage-bounded) ──────────
        uint256 half = amount / 2;

        (uint256 reserveWmon, uint256 reserveToken, bool tokenIsToken0) = _reserves(token, pair);
        uint256 expectedOut = ILickRouterForLPV3(lickRouter).getAmountOut(half, reserveWmon, reserveToken);
        uint256 minOut = (expectedOut * (BPS_DENOM - maxSlippageBps)) / BPS_DENOM;

        uint256 tokensBought = ILickRouterForLPV3(lickRouter).swapExactETHForTokens{value: half}(
            token,
            minOut,
            address(this),
            block.timestamp + 5 minutes
        );

        // ── Step 2: Wrap the remaining half of MON → WMON ────────────────────
        uint256 wmonHave = amount - half; // odd-wei safe
        IWMONVaultV3(wmon).deposit{value: wmonHave}();

        // ── Step 3: Compute PROPORTIONAL amounts vs post-swap reserves ───────
        // Re-read reserves AFTER our swap moved the price.
        (uint256 rWmon, uint256 rToken,) = _reservesRaw(token, pair, tokenIsToken0);
        // Optimal WMON to pair with all tokensBought at the current ratio:
        //   wmonOptimal = tokensBought * rWmon / rToken
        uint256 wmonOptimal = (tokensBought * rWmon) / rToken;

        uint256 tokensToAdd;
        uint256 wmonToAdd;
        if (wmonOptimal <= wmonHave) {
            // We have enough WMON for all tokens — token side is the limiter.
            tokensToAdd = tokensBought;
            wmonToAdd = wmonOptimal;
        } else {
            // WMON is the limiter — scale tokens down to match available WMON.
            wmonToAdd = wmonHave;
            tokensToAdd = (wmonHave * rToken) / rWmon;
        }

        // ── Step 4: Transfer proportional amounts to pair, mint, burn LP ─────
        if (tokenIsToken0) {
            IERC20(token).safeTransfer(pair, tokensToAdd);
            IERC20(wmon).safeTransfer(pair, wmonToAdd);
        } else {
            IERC20(wmon).safeTransfer(pair, wmonToAdd);
            IERC20(token).safeTransfer(pair, tokensToAdd);
        }
        uint256 lpBurned = ILickPairForLPV3(pair).mint(BURN_ADDRESS);

        // ── Step 5: Recycle leftovers ────────────────────────────────────────
        // Unwrap any leftover WMON back to MON and re-credit pendingLP[token].
        uint256 wmonDust = IWMONVaultV3(wmon).balanceOf(address(this));
        if (wmonDust > 0) {
            IWMONVaultV3(wmon).withdraw(wmonDust);
        }
        // Re-credit this execution's own rounding dust to this token. NOTE: unlike
        // V2 (which read `address(this).balance` directly), V3 uses `wmonDust` —
        // the exact amount just unwrapped back to native — rather than the vault's
        // whole balance. This matters because a V3 vault can legitimately hold
        // OTHER unrelated untracked MON (from the legacy raw-send path, not yet
        // reconciled to any token) at the same time; reading the raw balance here
        // would incorrectly sweep that unrelated MON into this token's pendingLP.
        //
        // AUDIT (mirrors AUDIT_PREAUDIT.md M-02 on VaultLPSupport v2): this write to
        // pendingLP (and totalTracked) happens after external calls, but the whole
        // function is `nonReentrant` and pendingLP/totalTracked were already zeroed
        // at the top (CEI) — this only re-credits genuine post-swap rounding dust.
        if (wmonDust > 0) {
            pendingLP[token] += wmonDust;
            totalTracked += wmonDust;
        }

        emit Executed(token, amount, lpBurned);
    }

    /// @dev Returns (reserveWmon, reserveToken, tokenIsToken0) for a token/WMON pair.
    function _reserves(address token, address pair)
        internal view returns (uint256 reserveWmon, uint256 reserveToken, bool tokenIsToken0)
    {
        (uint112 r0, uint112 r1,) = ILickPairForLPV3(pair).getReserves();
        address t0 = ILickPairForLPV3(pair).token0();
        tokenIsToken0 = (t0 == token);
        (reserveWmon, reserveToken) = tokenIsToken0
            ? (uint256(r1), uint256(r0))
            : (uint256(r0), uint256(r1));
    }

    /// @dev Like _reserves but with a precomputed tokenIsToken0 flag (post-swap re-read).
    function _reservesRaw(address token, address pair, bool tokenIsToken0)
        internal view returns (uint256 reserveWmon, uint256 reserveToken, bool)
    {
        token; // unused but kept for signature clarity
        (uint112 r0, uint112 r1,) = ILickPairForLPV3(pair).getReserves();
        (reserveWmon, reserveToken) = tokenIsToken0
            ? (uint256(r1), uint256(r0))
            : (uint256(r0), uint256(r1));
        return (reserveWmon, reserveToken, tokenIsToken0);
    }

    // ─── Admin ────────────────────────────────────────────────────────────────

    /**
     * @notice Update the LickRouter address (e.g. after a router upgrade).
     */
    function setLickRouter(address _lickRouter) external onlyOwner {
        if (_lickRouter == address(0)) revert ZeroAddress();
        lickRouter = _lickRouter;
        emit LickRouterSet(_lickRouter);
    }

    /**
     * @notice Update the max swap slippage tolerance (audit C-02).
     * @param bps Slippage in basis points (max 2000 = 20%).
     */
    function setMaxSlippage(uint256 bps) external onlyOwner {
        if (bps > 2000) revert InvalidSlippage();
        maxSlippageBps = bps;
        emit MaxSlippageSet(bps);
    }

    /**
     * @notice Emergency sweep — withdraw MON to a destination address.
     * @dev NOTE: sweeping below `totalTracked` breaks the invariant that
     *      `totalTracked <= address(this).balance`; owner (multisig) is trusted
     *      not to do this outside a genuine emergency/migration.
     */
    function sweep(address to, uint256 amount) external onlyOwner {
        if (to == address(0)) revert ZeroAddress();
        (bool ok, ) = payable(to).call{value: amount}("");
        if (!ok) revert SweepFailed();
        emit Swept(to, amount);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }
}
