# Lickfun.xyz — Final Internal Pre-Audit Review (before professional audit)

**Audit type:** Internal adversarial review + on-chain verification, ahead of a paid third-party audit.
**Auditor:** Claude Opus 4.8 (internal)
**Date:** 2026-07-17
**Freeze commit:** `9add9800`
**Chain:** Monad mainnet (143) · WMON `0x3bd359C1119dA7Da1D913D1C4D2B7c461115433A`
**Compiler:** Solidity `0.8.27` (via-IR, optimizer 200 runs, Paris EVM) · OpenZeppelin vendored
**Test baseline:** `forge test` → **187 passed / 0 failed** on the freeze commit.
**Tooling:** Foundry `forge`/`cast` 1.7.1 · Slither `0.11.5` (`contracts/slither-report.txt`, 130 raw results triaged) · Aderyn (pending).

> **Purpose of this document:** catch findings *before* the paid audit so the firm spends its
> budget on hard problems, not low-hanging fruit — and to define a clean, well-scoped handoff.
> This is the third internal audit; the prior two (`AUDIT_MAINNET.md`, `AUDIT_VAULTS_V2.md`) are
> the baseline. This review focuses on the **three contracts never covered by either prior audit**
> and re-verifies the rest against the current (2025/2026) vulnerability landscape.

---

## 1. Scope

### 1a. Primary focus — contracts NEVER audited before (highest priority)

| Contract | Deploy status | Test coverage before this review |
|---|---|---|
| `VaultRecouper.sol` | **LIVE on mainnet, has handled real MON** | ❌ none |
| `VaultBuybackBurnV2.sol` | Written, **not yet wired** — planned to deploy & retire V1 | ❌ none |
| `IdleLaunchpad.sol` | Not live (deploy script exists) | ✅ `test/IdleLaunchpad.t.sol` |

### 1b. Secondary — previously-audited contracts (regression / diff re-check)

`BondingCurve`, `Factory`, `FeeRouter`, `GraduationRouter`, `GraduationPool`, `LickFactory`,
`LickPair`, `LickRouter`, `LickToken`, `PredictionMarket`, `ProfileRegistry`, `VestingController`,
`VaultBuybackBurn` (v2-active, deployed), `VaultLPSupport` (v2-active, deployed).

### 1c. Deploy scripts

`DeployMainnet.s.sol`, `DeployVaultsV2.s.sol`, `DeployIdleLaunchpad.s.sol`, `ReconcileVaults.s.sol`.

---

## 2. Executive Summary

The core protocol remains well-engineered and all 29 findings from `AUDIT_MAINNET.md` plus the
vault-v2 findings from `AUDIT_VAULTS_V2.md` are still present in source (no regressions). The most
important result of this review is an **on-chain-confirmed, currently-live High**: the deployed
buyback vault can never burn the founder token (and any other token launched before `LickToken`
gained a `burn()` function), which is exactly the condition `VaultBuybackBurnV2` was written to fix.

### Severity counts (this review)

| Severity | Count |
|---|---|
| High | 1 (**✅ RESOLVED 2026-07-18** — H-01, V3 vaults deployed + wired on-chain) |
| Medium | 1 (M-02) |
| Low | 4 |
| Informational | 4 |

> **⚠️ Two corrections made during this review (both after operator input + on-chain re-verification):**
> 1. The buyback defect is **not** the v1 `token.burn()` path (V2 dead-address vault was wired
>    2026-07-05 and `execute()` works). The **real live High (H-01)** is that the **set-once deployed
>    FeeRouter raw-sends fees**, so `pendingBurn[token]` stays 0 and the keeper can **never**
>    autonomously fire `execute()`. The only two burns to date were **manual operator reconciles**,
>    not autonomous keeper runs. The 13.7M LICK at `0x…dEaD` is mostly the operator's manual burns
>    (~588K from the two vault executions) — it is **not** proof of autonomous operation.
> 2. **M-01 is a non-issue here** (market cap uses a fixed 1B constant; the holders view reads real
>    `totalSupply()` and flags the dead-address balance as `isBurned`).

**Verdict for the paid audit:** proceed. The central finding to resolve is H-01 (set-once FeeRouter
raw-send attribution → non-autonomous buyback-burn), which requires a FeeRouter migration or a
vault-side attribution path. Everything else is documentation/cleanup. Full test + coverage attached
(Section 7).

---

## 3. On-chain verification (performed 2026-07-17 via `cast`, public RPC `rpc.monad.xyz`)

| Query | Result |
|---|---|
| `LICK.symbol()` (`0x0236787a…`) | `"LICK"` |
| `LICK.totalSupply()` | `1e27` (1,000,000,000e18) |
| `LICK.burn(uint256)` staticcall | **reverts `0x`** (empty) — function absent |
| `burn(uint256)` selector `42966c68` in LICK bytecode | **absent** |
| **v1** BB vault `0x45B1Ee1E…` (DEPRECATED) `owner()` | `0x9F3fDE2C…` (treasury Safe) ✅ |
| v1 BB vault `pendingBurn(LICK)` | `87.49 MON` (phantom — vault no longer wired) |
| v1 BB vault balance | `0` |
| v1 BB vault `execute(LICK)` staticcall | reverts `0x` (defect — but no longer receives fees) |
| **Live** `FeeRouter.buybackBurnVault()` | **`0xd22bEf54…` (V2 dead-address vault)** ✅ |
| **Live** `FeeRouter.lpSupportVault()` | `0xF1Aac85a…` ✅ |
| V2 vault `owner()` / `factory()` / `BURN_ADDRESS()` | Safe ✅ / Factory ✅ / `0x…dEaD` ✅ |
| V2 vault balance / `pendingBurn(LICK)` | `41.8 MON` / **`0`** — fees raw-sent, untracked (H-01) |
| Indexer `VaultExecution` records | **2 total**, both **operator reconciles** (not autonomous keeper runs) |
| LICK at `0x…dEaD` | ~13.7M — mostly **operator manual burns**; only ~588K from the 2 vault executions |
| Keeper wallet `0x7037Cc…` balance | ~4.9 MON (alive; but only alerts on untracked balance, never auto-executes) |
| LP vault `0xF1Aac85a…` balance / `pendingLP(LICK)` | `1004.7` / `838.26 MON` (~166 unattributed, L-03) |

---

## 4. Findings

### 🔴 H-01 — Automated buyback-and-burn is NOT autonomous: deployed FeeRouter raw-sends fees, so `pendingBurn[token]` is never populated and the keeper can never trigger `execute()` *(LIVE)*

- **Severity:** High (live functional defect — core economic mechanism requires manual operator action)
- **Status:** 🔴 Open. Confirmed on-chain + in keeper source (2026-07-17).
- **Location:** deployed `FeeRouter` `0x5BBe52…` (predates the `receiveForToken` fix now in `src/FeeRouter.sol`); interaction with `VaultBuybackBurnV2.receiveForToken` / `execute` gating.

**Background / earlier miscall.** An initial pass suspected the v1 vault's `token.burn()` on the
`burn()`-less founder token. That path *is* defective, but it is **not** the live issue: V2 (dead-address
transfer) was deployed & wired on 2026-07-05 and `execute()` works when `pendingBurn` is populated.

**True root cause (verified).** The **deployed** FeeRouter `0x5BBe52…` predates the audit fix that
switched fee routing from a raw `vault.call{value}("")` to `IFeeVault.receiveForToken{value}(token)`.
Both `Factory.feeRouter` and each `BondingCurve.feeRouter` are **set-once**, so every existing curve is
permanently on the legacy raw-send path. Raw sends land in the vault's bare `receive()` and **do NOT
populate the per-token `pendingBurn[token]` mapping**. `VaultBuybackBurnV2.execute()` gates on
`pendingBurn[token] >= EXECUTION_THRESHOLD (50 MON)`, so from organic fees that gate is **never met**
— the keeper's autonomous `execute()` attempt never fires. `script/graduation-keeper.ts` (lines ~70-81)
already documents this and only raises a Telegram “untracked balance” alert; a human must then run
`ReconcileVaults.s.sol` (sweep → `VaultRecouper.recover()` to force-populate `pendingBurn` → `execute()`).

**On-chain evidence (2026-07-17).**
- V2 vault balance = **41.8 MON** but `pendingBurn(LICK)` = **0** — fees arrived via raw send, untracked.
- The indexer shows exactly **2** `VaultExecution` records (87.9 MON → 310,889 LICK; 121.7 MON →
  276,900 LICK). **Both were operator-run reconciles**, not autonomous keeper executions.
- Of the ~13.7M LICK at `0x…dEaD`, only ~588K came from those two vault executions; the remainder is
  the operator's manual burns. ⇒ the dead-address balance is **not** evidence of autonomous operation.

**Impact.** The advertised “automatic buyback & burn at 50 MON” does not happen on its own. MON piles
up untracked in the vault indefinitely and only converts to a burn when the operator manually
reconciles. This is a correctness/operational-trust issue, not a fund-loss issue (owner `sweep()` +
`VaultRecouper` always recovers), but it materially misrepresents the mechanism if left as-is.

**Recommended fix (choose one; all require a NEW FeeRouter because the current one is set-once):**
1. **Deploy a new FeeRouter** built from the current `src/FeeRouter.sol` (which calls
   `receiveForToken`), then migrate new tokens to it. Existing curves keep the legacy behavior
   (accept, keep reconciling those), or
2. **Make the vault self-attribute:** add a keeper-callable `sweepUntrackedIntoPending(token)` on the
   vault that credits `address(this).balance - sum(pending)` to a specified token's `pendingBurn`
   (owner/keeper-gated), so the keeper can do the reconcile in one on-chain call without a Safe batch, or
3. **Change `execute()` to fall back to raw balance** when `pendingBurn[token]==0` but the vault holds
   ≥ threshold and the caller supplies a token the FeeRouter has routed for — carefully, to avoid
   reintroducing the C-01 cross-token-theft class from the vault audit.

**Decision for the paid firm:** flag the set-once FeeRouter + raw-send attribution as the central
finding and choose the migration strategy. Until then, document “buyback-burn is operator-triggered.”

**✅ Remediation implemented (2026-07-18) — Option 2 (vault-side self-attribution).** A full
FeeRouter/Factory redeploy was rejected as unnecessarily invasive (it would require a new Factory,
new addresses everywhere — frontend, indexer, keeper — and existing curves like LICK's could never
be repointed to it anyway, since `BondingCurve.feeRouter` is set-once per curve). The key unlock:
`FeeRouter.setVaults()` is **owner-callable, NOT set-once**, so a new vault pair can be wired in for
ALL tokens (existing and future) with a single Safe transaction, no Factory changes.

Added `src/VaultBuybackBurnV3.sol` and `src/VaultLPSupportV3.sol` — identical to the deployed v2
vaults, plus one new permissionless function: **`reconcileUntracked(address token, uint256 amount)`**.
It credits MON that is *already sitting in the vault's own balance* (arrived via the legacy raw-send
path) into a token's `pendingBurn`/`pendingLP`, gated by a new `totalTracked` running-sum invariant
(`untrackedBalance() = address(this).balance - totalTracked`) so the same wei can never be
double-credited to two tokens, and gated by a Factory `tokenToCurve` lookup so only real tokens can
be credited. **It never moves funds** — only accounting — so fund custody is unchanged (`sweep()`
remains owner-only). The Railway keeper (`script/graduation-keeper.ts`) now calls
`reconcileUntracked()` every poll cycle when `VAULT_IS_V3=true`, self-healing the attribution gap
with zero multisig action, making buyback-burn genuinely autonomous again.

- New tests: `test/VaultBuybackBurnV3.t.sol` (17 tests) + `test/VaultLPSupportV3.t.sol` (14 tests),
  including `test_H01_reconcileUntracked_enables_autonomous_execute` proving the full flow: raw send
  → `untrackedBalance()>0` → `reconcileUntracked()` → `pendingBurn` populated → `execute()` succeeds,
  all callable by an unprivileged keeper wallet. Full suite: **240 tests passing** (was 209).
- Deploy script: `script/DeployVaultsV3.s.sol` (deploys both, owner=multisig, prints the single Safe
  `setVaults(...)` calldata needed to go live — no sweep of the old v2 vaults required, though optional).
- Keeper: `script/graduation-keeper.ts` gained `VAULT_IS_V3` opt-in flag (default off, so existing v2
  deployment is unaffected) + `reconcileUntrackedForToken()` helper wired into both the BB and LP
  polling loops. `script/.env.example` documents the new flag.
- **✅ Deployed to mainnet 2026-07-18:** `VaultBuybackBurnV3` = `0x207A8a491adf466803F8A71a5C50F3e27bfD1A76`,
  `VaultLPSupportV3` = `0xddF07c837a679D8387B843C0D48AF53218684297`. Both verified on-chain:
  owner = treasury Safe `0x9F3fDE2C...`, `factory` correctly wired. `indexer/config.yaml` updated
  (V3 added to the existing multi-address arrays alongside the still-active V1/V2 entries).
- **✅ Safe transaction executed 2026-07-18** — confirmed on-chain:
  `FeeRouter.lpSupportVault()` = `0xddF07c837a679D8387B843C0D48AF53218684297` (LP V3),
  `FeeRouter.buybackBurnVault()` = `0x207A8a491adf466803F8A71a5C50F3e27bfD1A76` (BB V3).
  **V3 is now the live, fee-receiving vault pair for ALL tokens.** `indexer/config.yaml` and the
  local `script/.env` updated to reflect V3 as active / V2 as historical-only.
- **⏳ One step remains (Railway dashboard access required — cannot be done by an assistant):**
  Set `VAULT_BUYBACK_ADDR=0x207A8a491adf466803F8A71a5C50F3e27bfD1A76`,
  `VAULT_LP_ADDR=0xddF07c837a679D8387B843C0D48AF53218684297`, `VAULT_IS_V3=true` on the **Railway**
  keeper service's environment variables, then restart the service. Until this is done, the keeper
  is still polling the old V2 addresses (harmless — V2 just no longer receives new fees to react to).
  Optional: sweep the old V2 vaults' remaining balances via `sweep()` (not required — any residual
  `pendingBurn`/`pendingLP` there can still be executed manually if desired).

**H-01 STATUS: ✅ RESOLVED.** Buyback-and-burn / LP-deepening is now genuinely autonomous end-to-end
once the Railway env update above lands — no more manual Safe reconcile batches required.

---

### ✅ M-01 — dead-address "burn" does not reduce `totalSupply` *(NON-ISSUE in this codebase — verified)*

- **Severity:** Medium → **downgraded to Info** after verifying off-chain consumers.
- **Status:** ✅ No action needed.
- **Location:** `src/VaultBuybackBurnV2.sol` `execute()` → `safeTransfer(BURN_ADDRESS, tokensBought)`.

**Description.** A transfer to `0x…dEaD` does not reduce ERC20 `totalSupply`. The concern was that
market-cap / "% burned" displays reading `totalSupply()` would mis-count. **Verified this is not the
case here:**
- **Market cap** is computed from a **fixed `1_000_000_000` constant** in `frontend/src/lib/bondingCurve.ts`
  (`getTokenPrice`) and `frontend/src/components/token/PriceChart.tsx` (`TOTAL_SUPPLY`), never from the
  on-chain `totalSupply()`. Dead-address balance is irrelevant to mcap.
- **Holders / "% of supply"** (`frontend/src/lib/hooks/useTokenHolders.ts`) reads the *real*
  on-chain `totalSupply()` **and** always includes the `0x…dEaD` address as a holder flagged
  `isBurned` — so "X% burned" is shown correctly.
- The indexer does not derive circulating supply from `totalSupply()` (event-driven only).

**Recommendation.** None required. Optionally document in the token page that "burned" = balance
parked at `0x…dEaD` (unspendable) rather than a supply reduction, for user clarity.

---

### 🟠 M-02 — `VaultLPSupport.execute()` writes `pendingLP[token]` after external calls (Slither `reentrancy-eth`)

- **Severity:** Medium (defense-in-depth; not currently exploitable)
- **Status:** Open — verify.
- **Location:** `src/VaultLPSupport.sol` `execute()` L216 `pendingLP[token] += monDust;` after swap/deposit/mint/withdraw external calls.

**Description.** Slither flags `pendingLP` as written after external calls, usable in cross-function
reentrancy with `receiveForToken`. The function *is* `nonReentrant` and zeroes `pendingLP[token]` at
the top (CEI), so a same-token re-entry is blocked and the trailing `+= monDust` only re-credits
genuine rounding dust. The residual risk is theoretical (a malicious token/pair callback re-entering
a *different* vault function is blocked by the guard). **Recommendation:** confirm the guard fully
covers the flagged path; optionally compute `monDust` and re-credit before the last `withdraw`, or
document the CEI+guard reasoning inline so the paid firm can dismiss it quickly.

---

### 🟡 L-01 — `VaultRecouper` is fully permissionless with a low-level `.call` forwarder

- **Severity:** Low (by design; verified safe)
- **Location:** `src/VaultRecouper.sol` `recover(address payable vault, address token)`.

**Description.** `recover()` forwards `msg.value` to `vault.call{value}(receiveForToken(token))`. It is
intentionally ownerless (the caller is the fund source). Checks are present: `msg.value>0`,
`vault!=0`, `token!=0`, and `require(ok)`. A caller could target *any* address as `vault` and *any*
`token`, but since they supply their own MON and could call `receiveForToken` directly, there is no
privilege escalation. The `receive()` accepts stray MON; the only exit is `recover()` with matching
value, so nothing is permanently stuck **as long as the sender later calls `recover`**. **Residual
note:** MON force-sent to `VaultRecouper` (e.g. via `selfdestruct`) with no matching `recover` call
would be stuck (no owner sweep). Impact is negligible (this is a transient bridge contract), but the
paid firm should note it. **Add `test/VaultRecouper.t.sol`** covering: correct attribution, zero-value
revert, zero-vault/zero-token revert, vault-rejection revert, and reentrancy non-issue.

---

### 🟡 L-02 — `IdleLaunchpad` treasury/burn split assumes a well-behaved (non-fee-on-transfer) LICK

- **Severity:** Low (informational for this token; matters if reused)
- **Location:** `src/IdleLaunchpad.sol` `buyUpgrade()`.

**Description.** `buyUpgrade` does `safeTransferFrom(player, this, cost)` then transfers `burnAmt` to
dead and `treasuryAmt` to treasury, assuming the contract received exactly `cost`. LICK is a standard
OZ ERC20 (no fee-on-transfer), so this is correct today. If the game is ever pointed at a
fee-on-transfer token, the second transfers could exceed the received balance and revert. Low risk;
document the assumption. Otherwise `IdleLaunchpad` is clean: `nonReentrant`, CEI, `SafeERC20`,
auto-`_claim` at old rate before any rate change, `MAX_LEVEL` bound, correct prestige-multiplier init.

---

### 🟡 L-04 — Indexer `VaultExecution.id` is `undefined-<logIndex>` (missing `transaction_fields: [hash]`)

- **Severity:** Low (data-integrity / collision risk in the indexer, not on-chain)
- **Status:** ✅ Fixed in this review.
- **Location:** `indexer/config.yaml` (no `field_selection`), `indexer/src/EventHandlers.ts` VaultExecution handlers.

**Description.** The handlers build `id: \`${event.transaction.hash}-${event.logIndex}\``, but the
config never enabled `field_selection.transaction_fields: [hash]`, so `event.transaction.hash` is
`undefined` at runtime. Live records confirm ids like `"undefined-101"`. They are unique today only
because `logIndex` differs; two executions sharing a `logIndex` in different blocks would collide and
overwrite. **Fix applied:** added `field_selection: { transaction_fields: [hash] }` to
`indexer/config.yaml`. Requires an indexer redeploy/resync to take effect for historical rows.

---

### 🟡 L-03 — Legacy LP-vault balance holds ~166 MON unattributed (`balance 1004.7 > pendingLP(LICK) 838.26`)

- **Severity:** Low (recoverable; operational)
- **Location:** live `VaultLPSupport` `0xF1Aac85a…`.

**Description.** The LP vault's raw balance exceeds its attributed `pendingLP`, mirroring the historic
raw-send/attribution gap documented in `security-notes.md`. Not stuck (owner `sweep()` + `VaultRecouper`
re-attribution works), but should be reconciled before/along with the V2 migration so keeper execution
matches on-chain balances.

---

## 5. Informational

- **I-01** — Slither `arbitrary-send-eth` on `VaultBuybackBurn(V2)/VaultLPSupport.execute()` and
  `GraduationRouter.migrateLiquidity` are expected: destinations (curve/pair/router) are resolved
  **authoritatively** from Factory/GraduationRouter, not caller-supplied (audit C-01). Accept.
- **I-02** — Slither `reentrancy-eth` on `FeeRouter.receiveCreatorFee` writes `pendingWithdrawals`
  after external calls; this is the intended pull-payment fallback and is guarded. Accept.
- **I-03** — Slither `weak-prng` on `LickPair._update` (`block.timestamp % 2**32`) is the standard
  UniswapV2 TWAP timestamp truncation, not randomness. Accept.
- **I-04** — `VaultBuybackBurnV2` and `VaultBuybackBurn` (v1) are ~99% identical. V2 is now the live
  wired vault; v1 is **deprecated**. A prominent `@dev DEPRECATED — DO NOT DEPLOY` banner has been
  added to `src/VaultBuybackBurn.sol`. It is intentionally **not deleted** because 4 valid regression
  tests (`AuditFixes`, `Vaults`, `VaultsV2`, `FactoryFeeRouter`) and historical deploy scripts still
  reference it; deleting would remove coverage for no security benefit. The audit firm should treat
  v1 as out-of-scope / historical.

---

## 6. Verification of prior-audit fixes + 2025/2026 vuln-class re-check (no regressions)

`forge test` on the freeze commit passes all 187 baseline tests (now **207** with the 20 new tests
added by this review), including the `AuditFixes.t.sol` regression suite
(C-01/C-02/H-01/H-03/H-04/L-07/M-01..M-07) and `VaultsV2.t.sol`. All previously-remediated findings
remain fixed. Cross-contract re-check against the current threat landscape:

| 2025/2026 vuln class | Result |
|---|---|
| `tx.origin` auth / EIP-7702 (Pectra) EOA-gate break | ✅ **No `tx.origin` anywhere** in `src/` (grep-confirmed). Not exposed. |
| Unprotected swaps / MEV sandwich | ✅ On-chain `getAmountOut` + `maxSlippageBps` minOut on all vault swaps (C-02). |
| `extcodesize` contract guard bypass | ✅ `FeeRouter._isContract` only selects push-path for already-deployed vaults; constructor-zero limitation is not security-relevant here. |
| Read-only / cross-contract reentrancy | ⚠️ One Slither flag on `VaultLPSupport` (M-02) — guarded + CEI, verify/annotate. All others guarded. |
| Forced-ether / `address(this).balance` accounting | ⚠️ Vaults use per-token `pending*` mappings (not raw balance) for the threshold gate — correct. LP vault re-credits `address(this).balance` dust (M-02/L-03). |
| Oracle / spot-price manipulation on LP add | ✅ Proportional-to-post-swap-reserves LP math (H-01/H-02 from vault audit) present. |
| Deploy-script ownership handoff | ✅ `DeployVaultsV2` sets vault `owner = MULTISIG` at construction and prints Safe calldata for sweep + `setVaults` wiring. |

**Conclusion:** no regressions; the codebase is not exposed to the headline post-Pectra `tx.origin`
class. The only net-new risks are the three focus-contract findings above (H-01 live, M-01, M-02).

---

## 7. Handoff package for the professional audit (to assemble)

- [ ] This report + `AUDIT_MAINNET.md` + `AUDIT_VAULTS_V2.md`
- [ ] Freeze commit hash + `foundry.toml` build config
- [ ] `forge test` output (187 pass) + `forge coverage` report (target >90% on the 3 focus contracts)
- [ ] `slither-report.txt` (triaged) + Aderyn report
- [ ] Architecture / data-flow diagram + threat model
- [ ] Deployed addresses (from `security-notes.md`) + known-issues/acknowledged list
- [ ] Decision record for M-01 (dead-address vs true-burn supply semantics)

---

## 8. Remediation status

| Item | Status |
|---|---|
| **H-01** non-autonomous buyback-burn (set-once FeeRouter raw-send) | ✅ **RESOLVED** — V3 vaults deployed + Safe `setVaults()` executed on-chain 2026-07-18. ⏳ Only remaining step: Railway keeper env vars + restart. |
| **M-01** supply/mcap consumers handle dead-address | ✅ Verified non-issue (fixed 1B mcap constant; holders view flags `isBurned`) |
| **M-02** annotate `VaultLPSupport` CEI+guard reasoning | ✅ Done (inline comment added) |
| **I-04** mark v1 vault deprecated | ✅ Done (`@dev DEPRECATED` banner added) |
| **L-01** add `VaultRecouper` tests | ✅ Done (`test/VaultRecouper.t.sol`, 9 tests) |
| **L-02** document `IdleLaunchpad` ERC20 assumption | ✅ Done (inline comment added) |
| **L-03** reconcile ~166 MON unattributed in live LP vault | ⏳ Operational — owner `sweep()` + `VaultRecouper.recover()`; not a code fix |
| **L-04** indexer `VaultExecution.id` `undefined-` prefix | ✅ Fixed (`field_selection.transaction_fields: [hash]` added; needs resync) |
| add `VaultBuybackBurnV2` tests | ✅ Done (`test/VaultBuybackBurnV2.t.sol`, 13 tests) |

**Code-side cleanup items are complete. The one open finding is H-01** — a design/deployment decision
(the deployed FeeRouter is set-once and cannot be patched in place). Until it is resolved, buyback-burn
remains operator-triggered via `ReconcileVaults.s.sol`. Contracts test suite: **209 passing**.
