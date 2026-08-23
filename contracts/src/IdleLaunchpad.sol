// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title IdleLaunchpad
 * @notice "Grow your own launchpad" idle mini-game. Every wallet passively accrues
 *         Volume (a virtual, non-transferable in-game score — NOT an ERC-20) over
 *         time. Players spend LICK to buy permanent upgrades that increase their
 *         Volume/sec rate, and can "Graduate" (a soft prestige) once banked Volume
 *         crosses a rising threshold, earning a permanent rate multiplier.
 *
 * @dev Fully on-chain and trustless — no off-chain trust required for the leaderboard,
 *      which is simply a read-model over `Claimed`/`UpgradeBought`/`Graduated` events.
 *      Volume itself is a plain uint256 counter (no 18-decimal scaling) since it is a
 *      game score, not a token. Upgrade costs ARE denominated in real LICK (18 decimals)
 *      and are split between a burn address (deflationary sink) and a treasury.
 *
 *      Mirrors house patterns already used elsewhere in the codebase:
 *        - owner/transferOwnership pattern (FeeRouter.sol, Factory.sol)
 *        - CEI + nonReentrant on state-changing external functions (PredictionMarket.sol)
 *        - burn-to-dead-address pattern for any ERC-20 (VaultBuybackBurnV2.sol)
 */
contract IdleLaunchpad is ReentrancyGuard {
    using SafeERC20 for IERC20;

    /* ═══════════════════════════════ CONSTANTS ══════════════════════════════ */

    /// @notice Burn address — LICK sent here is permanently unrecoverable.
    address public constant BURN_ADDRESS = 0x000000000000000000000000000000000000dEaD;

    /// @notice Basis-point denominator.
    uint256 public constant BPS_DENOM = 10_000;

    /// @notice Share of every upgrade purchase that is burned (70%).
    uint256 public constant BURN_BPS = 7_000;

    /// @notice Baseline Volume/sec every player earns with zero upgrades.
    uint256 public constant BASE_RATE = 1;

    /// @notice Volume/sec added per "List a Token" level (flat).
    uint256 public constant LIST_TOKEN_BONUS = 1;

    /// @notice Volume/sec added per "Hire Community Mod" level (flat).
    uint256 public constant COMMUNITY_MOD_BONUS = 2;

    /// @notice Multiplier bps added per "Marketing Push" level (+5% each).
    uint256 public constant MARKETING_BONUS_BPS = 500;

    /// @notice Permanent multiplier bps added per Graduation (+10% each, stacking).
    uint256 public constant PRESTIGE_BONUS_BPS = 1_000;

    /// @notice Volume required to Graduate for the first time; scales ×(graduations+1).
    uint256 public constant BASE_GRADUATION_THRESHOLD = 100_000;

    /// @notice Hard cap on upgrade levels per tier (gas + sanity bound).
    uint256 public constant MAX_LEVEL = 100;

    /// @notice Upgrade tier IDs.
    uint8 public constant TIER_LIST_TOKEN = 0;
    uint8 public constant TIER_MARKETING = 1;
    uint8 public constant TIER_COMMUNITY_MOD = 2;

    /* ═══════════════════════════════ IMMUTABLES ══════════════════════════════ */

    /// @notice The LICK (Lickfun founder) token used to pay for upgrades.
    address public immutable lickToken;

    /* ════════════════════════════════ STATE ═════════════════════════════════ */

    address public owner;
    address public treasury;

    struct Player {
        uint256 lastClaimed;          // unix timestamp of last accrual checkpoint
        uint256 bankedVolume;         // accrued, unspent Volume — resets to 0 on Graduate
        uint256 lifetimeVolume;       // cumulative Volume ever earned — never resets (leaderboard metric)
        uint256 graduations;          // number of times this wallet has Graduated
        uint256 prestigeMultiplierBps; // permanent multiplier from Graduations (10000 = 1x baseline)
        uint256 listTokenLevel;
        uint256 marketingLevel;
        uint256 communityModLevel;
    }

    mapping(address => Player) public players;

    /* ════════════════════════════════ EVENTS ════════════════════════════════ */

    event Claimed(address indexed player, uint256 accrued, uint256 bankedVolume, uint256 lifetimeVolume);
    event UpgradeBought(address indexed player, uint8 indexed tier, uint256 newLevel, uint256 cost);
    event Graduated(address indexed player, uint256 graduations, uint256 thresholdMet, uint256 newPrestigeMultiplierBps);
    event TreasurySet(address indexed treasury);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    /* ════════════════════════════════ ERRORS ════════════════════════════════ */

    error ZeroAddress();
    error NotOwner();
    error MaxLevelReached();
    error BelowThreshold();
    error InvalidTier();

    /* ═════════════════════════════ CONSTRUCTOR ═══════════════════════════════ */

    /// @param _lickToken The LICK ERC-20 token address (founder token).
    /// @param _treasury  Destination for the non-burned share of upgrade purchases.
    constructor(address _lickToken, address _treasury) {
        if (_lickToken == address(0)) revert ZeroAddress();
        if (_treasury == address(0)) revert ZeroAddress();
        lickToken = _lickToken;
        treasury = _treasury;
        owner = msg.sender;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    /* ═══════════════════════════════ ADMIN ═══════════════════════════════════ */

    /// @notice Transfer ownership (admin role) to a new address, e.g. a multisig.
    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }

    /// @notice Update the treasury destination for the non-burned upgrade share.
    function setTreasury(address newTreasury) external onlyOwner {
        if (newTreasury == address(0)) revert ZeroAddress();
        treasury = newTreasury;
        emit TreasurySet(newTreasury);
    }

    /* ═══════════════════════════════ VIEWS ═══════════════════════════════════ */

    /// @notice Current Volume/sec accrual rate for `player`, factoring in all
    ///         owned upgrades and their permanent prestige multiplier.
    function currentRatePerSec(address player) public view returns (uint256) {
        Player storage p = players[player];
        uint256 flat = BASE_RATE
            + (p.listTokenLevel * LIST_TOKEN_BONUS)
            + (p.communityModLevel * COMMUNITY_MOD_BONUS);
        uint256 marketingMultiplierBps = BPS_DENOM + (p.marketingLevel * MARKETING_BONUS_BPS);
        uint256 prestigeBps = p.prestigeMultiplierBps == 0 ? BPS_DENOM : p.prestigeMultiplierBps;

        uint256 rate = (flat * marketingMultiplierBps) / BPS_DENOM;
        rate = (rate * prestigeBps) / BPS_DENOM;
        return rate;
    }

    /// @notice Volume that would be banked right now if `claim()` were called
    ///         (banked + unclaimed accrual since lastClaimed). Pure read, no gas
    ///         needed for the frontend to tick the number up live client-side.
    function pendingVolume(address player) external view returns (uint256) {
        Player storage p = players[player];
        if (p.lastClaimed == 0) return p.bankedVolume;
        uint256 elapsed = block.timestamp - p.lastClaimed;
        return p.bankedVolume + (elapsed * currentRatePerSec(player));
    }

    /// @notice Cost (in LICK, 18 decimals) to buy the next level of `tier`,
    ///         given the player already owns `level` copies of it.
    function upgradeCost(uint8 tier, uint256 level) public pure returns (uint256 cost) {
        (uint256 base, uint256 growthBps) = _tierParams(tier);
        cost = base;
        for (uint256 i = 0; i < level; i++) {
            cost = (cost * growthBps) / BPS_DENOM;
        }
    }

    /// @notice The Volume threshold required for `player`'s NEXT Graduation.
    function nextGraduationThreshold(address player) external view returns (uint256) {
        return BASE_GRADUATION_THRESHOLD * (players[player].graduations + 1);
    }

    function _tierParams(uint8 tier) internal pure returns (uint256 base, uint256 growthBps) {
        if (tier == TIER_LIST_TOKEN) return (1_000 ether, 11_500);      // ~9c, ×1.15/purchase
        if (tier == TIER_MARKETING) return (10_000 ether, 12_000);      // ~87c, ×1.20/purchase
        if (tier == TIER_COMMUNITY_MOD) return (50_000 ether, 12_500);  // ~$4.35, ×1.25/purchase
        revert InvalidTier();
    }

    function _levelOf(Player storage p, uint8 tier) internal view returns (uint256) {
        if (tier == TIER_LIST_TOKEN) return p.listTokenLevel;
        if (tier == TIER_MARKETING) return p.marketingLevel;
        if (tier == TIER_COMMUNITY_MOD) return p.communityModLevel;
        revert InvalidTier();
    }

    function _incrementLevel(Player storage p, uint8 tier) internal {
        if (tier == TIER_LIST_TOKEN) { p.listTokenLevel += 1; return; }
        if (tier == TIER_MARKETING) { p.marketingLevel += 1; return; }
        if (tier == TIER_COMMUNITY_MOD) { p.communityModLevel += 1; return; }
        revert InvalidTier();
    }

    /* ═══════════════════════════════ ACTIONS ═════════════════════════════════ */

    /// @dev Initializes lastClaimed on a player's very first interaction so the
    ///      first accrual window starts from "now", not from the zero epoch.
    function _ensureStarted(address player) internal {
        if (players[player].lastClaimed == 0) {
            players[player].lastClaimed = block.timestamp;
        }
    }

    /// @dev Banks accrued Volume at the CURRENT rate up to now, then resets the
    ///      accrual checkpoint. Must be called before any rate-changing action
    ///      (buying an upgrade or graduating) so past accrual isn't recomputed
    ///      at the new rate.
    function _claim(address player) internal {
        Player storage p = players[player];
        uint256 elapsed = block.timestamp - p.lastClaimed;
        if (elapsed > 0) {
            uint256 accrued = elapsed * currentRatePerSec(player);
            p.bankedVolume += accrued;
            p.lifetimeVolume += accrued;
            p.lastClaimed = block.timestamp;
            emit Claimed(player, accrued, p.bankedVolume, p.lifetimeVolume);
        }
    }

    /// @notice Bank all Volume accrued since the last checkpoint. Optional —
    ///         upgrades/graduation auto-claim internally — exposed so the
    ///         leaderboard (lifetimeVolume) can be updated on demand without
    ///         requiring a purchase.
    function claim() external nonReentrant {
        _ensureStarted(msg.sender);
        _claim(msg.sender);
    }

    /// @notice Buy the next level of an upgrade tier, paid in LICK.
    /// @param tier One of TIER_LIST_TOKEN / TIER_MARKETING / TIER_COMMUNITY_MOD.
    function buyUpgrade(uint8 tier) external nonReentrant {
        _ensureStarted(msg.sender);
        _claim(msg.sender); // bank at the OLD rate before it changes

        Player storage p = players[msg.sender];
        uint256 level = _levelOf(p, tier);
        if (level >= MAX_LEVEL) revert MaxLevelReached();

        uint256 cost = upgradeCost(tier, level);

        // AUDIT (AUDIT_PREAUDIT.md L-02): assumes `lickToken` is a well-behaved,
        // NON-fee-on-transfer ERC20 (LICK is a standard OpenZeppelin ERC20, so the
        // contract receives exactly `cost` here). If this game is ever repointed at
        // a fee-on-transfer / rebasing token, the split transfers below could exceed
        // the received balance and revert; do not reuse without re-checking that.
        IERC20(lickToken).safeTransferFrom(msg.sender, address(this), cost);

        uint256 burnAmt = (cost * BURN_BPS) / BPS_DENOM;
        uint256 treasuryAmt = cost - burnAmt;
        if (burnAmt > 0) IERC20(lickToken).safeTransfer(BURN_ADDRESS, burnAmt);
        if (treasuryAmt > 0) IERC20(lickToken).safeTransfer(treasury, treasuryAmt);

        _incrementLevel(p, tier);

        emit UpgradeBought(msg.sender, tier, level + 1, cost);
    }

    /// @notice Graduate: once banked Volume clears the rising threshold, reset
    ///         banked Volume to 0 and gain a permanent +10% rate multiplier.
    ///         lifetimeVolume and upgrade levels are NOT reset — this is a soft
    ///         prestige, mirroring the real platform's graduation mechanic.
    function graduate() external nonReentrant {
        _ensureStarted(msg.sender);
        _claim(msg.sender);

        Player storage p = players[msg.sender];
        uint256 threshold = BASE_GRADUATION_THRESHOLD * (p.graduations + 1);
        if (p.bankedVolume < threshold) revert BelowThreshold();

        p.bankedVolume = 0;
        p.graduations += 1;
        uint256 currentPrestige = p.prestigeMultiplierBps == 0 ? BPS_DENOM : p.prestigeMultiplierBps;
        p.prestigeMultiplierBps = currentPrestige + PRESTIGE_BONUS_BPS;

        emit Graduated(msg.sender, p.graduations, threshold, p.prestigeMultiplierBps);
    }
}
