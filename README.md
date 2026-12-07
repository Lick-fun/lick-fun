# Lickfun.xyz

> A meme lake on liquidity fun. Social-first token launchpad on Monad with earned creator reputation.

[![License: Proprietary](https://img.shields.io/badge/License-Proprietary-red.svg)](LICENSE)
[![Solidity](https://img.shields.io/badge/Solidity-0.8.27-blue)](https://soliditylang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-15-black)](https://nextjs.org/)
[![Foundry](https://img.shields.io/badge/Foundry-latest-orange)](https://getfoundry.sh/)
[![Tests](https://img.shields.io/badge/Tests-240%20Forge%20•%2061%20reputation%20•%2030%20indexer%20•%2017%20frontend-green)](.)

**Status (2026-12-07):** 🟢 **Live on Monad mainnet (chain 143)** at https://lickfun.xyz

- **Launch pad gated — only the founder token is listed.** `$LICK` (`0x0236787a1baaeed46a123fa264a2355eed11d151`) is the only token on the platform until it graduates at **100,000 MON** (it is at **29.0%**, ~29,042 MON). Creation is disabled and every listing surface says *“Launches open when $LICK graduates.”* See [Launch Pad Gate](#launch-pad-gate).
- **Holders + trade history restored (2026-12-06).** Holders are discovered from every ERC-20 `Transfer` (Envio `HolderCandidate` + a checked-in LICK backfill + finalized-block scanning) and verified against on-chain `balanceOf`/`totalSupply` at one block. Trades are keyset-paginated.
- **Indexer:** Envio HyperIndex `https://indexer.dev.hyperindex.xyz/6dab24c/v1/graphql` (auto-deploys from `main`).
- **RPC:** Goldsky Edge server-side (`MONAD_RPC_URL`).
- **V3 self-healing vaults** live; buyback-and-burn is autonomous via `reconcileUntracked()`.
- **Chart:** nad.fun-style Lightweight Charts rebuild (candles default, PRICE USD/MON/FDV header, timeframe-scoped stats).

> **Starting a new session?** Read [`HANDOFF.md`](HANDOFF.md) first — it records the exact live state, endpoints, verified numbers, deploy steps and open work. [`RECOVERY.md`](RECOVERY.md) is the incident/rebuild runbook; [`MEMORY.md`](MEMORY.md) is the dated session log.

## Overview

Lickfun.xyz is a social-first token launchpad on [Monad](https://monad.xyz) (MON). It uses a bonding-curve system to bootstrap liquidity for new tokens, then graduates successful ones to a built-in Uniswap V2-style DEX. The core innovation is earned creator reputation — a portable, multi-wallet Profile that replaces hype with on-chain track records.

No open posting feed. No shilling. Your behavior is your content.

---

## Documentation map

| File | What it is for |
|---|---|
| [`HANDOFF.md`](HANDOFF.md) | **Start here.** Exact live state: endpoints, verified numbers, deploy/endpoint-rotation steps, open work. |
| [`RECOVERY.md`](RECOVERY.md) | Incident + rebuild runbook (deleted Envio deployment, Railway recovery, DNS/TLS, workers). |
| [`MEMORY.md`](MEMORY.md) | Dated session log, newest first. |
| [`frontend/CHART_DESIGN.md`](frontend/CHART_DESIGN.md) | Chart data contract and browser verification playbook. |
| [`script/README.md`](script/README.md) | Graduation/vault keeper operations. |
| [`telegram-bot/README.md`](telegram-bot/README.md) | Bot setup and alert behaviour. |
| [`contracts/README.md`](contracts/README.md) | Contract layout, tests, audit reports. |

---

## Launch Pad Gate

Until the founder token — **$LICK** (`0x0236787a1baaeed46a123fa264a2355eed11d151`) — graduates at **100,000 MON**, Lickfun lists that token and nothing else, and creating a token is disabled. Every listing surface says **“Launches open when $LICK graduates.”**

Current progress (2026-12-07): **29.0%** — 29,042.10 MON of 100,000 MON.

The rules are pure and shared by client and server code in `frontend/src/lib/launchpad.ts`:

- the founder token is always listed;
- before graduation, nothing else is listed;
- once the pad opens, tokens created **before** it opened stay hidden permanently (only launches made after graduation appear).

They are enforced in `useAllTokens()` (which powers the home grid, ticker, discover, and prediction markets), on the token detail route (deep links to hidden tokens are blocked), on profiles (Holdings / Tokens Created / Activity), and in `app/sitemap.ts`. Set `NEXT_PUBLIC_FOUNDER_TOKEN_ADDRESS` to point the gate at a different founder token.

---

## How It Works

### 1. Create
A creator submits a token with a name, symbol, image, and fee tier. An optional 30-second delay provides anti-snipe protection.

> **Today:** creating is **disabled** — the launch pad is gated until the founder token graduates (see [Launch Pad Gate](#launch-pad-gate)). `/create` shows the graduation progress instead of the form.

### 2. Trade
Anyone can buy/sell on the bonding curve. Symmetric anti-sniping penalties protect early traders (decays over 7 blocks: 80% → 40% → 20% → 15% → 10% → 10% → 5% → 0%, first buy exempt).

### 3. Graduate
When the curve accumulates 100,000 MON, GraduationRouter migrates all liquidity to a LickPair (V2-style AMM). LP tokens are burned to `0xdead` — permanent liquidity, strongest trust signal.

### 4. Fee Strategy (Phase 3 — custom for all users)
Every creator sets their own fee split at launch via a Nad.fun-style toggle-card UI. The 1% creator fee is routed through FeeRouter to up to 4 destinations:

| Destination | Description |
|---|---|
| Buyback & Burn | Used to buy back and burn tokens, reducing supply |
| LP Support | Feeds into liquidity pools to deepen token liquidity |
| Creator | Sent directly to your wallet on every trade |
| Gift | Split to any wallet — team, partner or community fund |

All enabled shares must sum to exactly 100%. No tier gating — available to every wallet regardless of reputation. Gift split is optional (toggle ON to reveal address input).

### 5. Earn Reputation
Every on-chain action feeds an off-chain reputation engine. Scores (0–100) computed from graduation rates, trader diversity, cumulative graduated volume, account age, and burst/self-trade penalties. Sigmoid formula: `100 / (1 + e^(-8.0 × (raw - 0.4)))` (recalibrated 2026-07-17 — previously `K=0.15` caused blank/low-activity wallets to default to ~48 rep; now blank wallets score ≈3.9). Wallets with too little activity (no tokens created, no graduations) are shown as **Unranked** instead of a misleading number. 12 milestone badges (10 earnable + Founder + First Graduation). Computed client-side per profile view; daily Merkle-root anchoring to an on-chain ProfileRegistry is spec'd for Stage 6 (not yet wired).

### 6. View Profile
Connected wallet → click Profile in nav → see live trading stats, reputation score, tier badge, achievements, tokens created, and recent activity — all from the Envio indexer.

**Profile page sections (Phase 3g+):**
- **Profile Card** — avatar, display name, address, tier badge, reputation score, stats (Tokens / Graduated / Buy Vol / Sell Vol), social links row (X / website / Telegram — shown only when set)
- **Portfolio Summary** — Total Value (USD with MON fallback), MON balance, Holdings value, P&L with percentage
- **Holdings** — tokens the wallet bought, with balance, current price, USD value, P&L per holding (green/red). Token name/symbol resolved on-chain via multicall when indexer values are blank.
- **Achievements** — badge grid (only if badges earned)
- **Tokens Created** — USD MC + creator fees distributed per token (show all, "Show more" if > 10). Token name/symbol resolved on-chain via multicall when indexer values are blank.
- **Activity** — tabs (All / Buys / Sells / Creates) with counts. Trade rows show the token **name** (primary) + `symbol · timeAgo` (secondary), with **USD value traded** as primary (MON as secondary, falls back to MON-only when MON/USD price unavailable). Creates rows show token name + market cap USD. Token name/symbol resolved on-chain via multicall when indexer values are blank.

**Profile editing (owner only):**
- Display name (32 char max)
- Avatar image (upload → Storj S3, EIP-191 signed)
- Social links — X/Twitter (`https://x.com/…`), website, Telegram (`https://t.me/…`) — each independently saved, validated as https:// URLs server-side, only non-empty links shown on profile card

---

## Locked Parameters

| Parameter | Value |
|---|---|
| Chain | Monad (chain 143 mainnet / 10143 testnet) |
| Graduation threshold | 100,000 MON |
| Virtual reserves | 80,000 vMON / 477,000,000 vTokens |
| Total supply per token | 1,000,000,000 |
| Anti-sniping | Symmetric buy+sell, 7-block decay: 80/40/20/15/10/10/5/0%, first buy exempt |
| Bonding curve fee | 2% (1% protocol + 1% creator) |
| Post-grad DEX fee | 0.25% LP-only |
| LP at graduation | Burned to 0xdead (permanent) |
| Dev allocation | None — 100% of supply to curve. Creators buy their own tokens via dev pre-buy (first buy exempt from anti-sniping) |

---

## Mainnet Deployment (Monad chain 143)

**Deployed: 2026-06-27 · Block: 83961211 · Treasury: Safe multisig · Status: 🟢 LIVE**

**Founder token (LICK):** `0x0236787a1baaeed46a123fa264a2355eed11d151` — fees verified flowing to Safe treasury ✅

| Contract | Address |
|---|---|
| Factory | `0x9845c5625d9f9C48e17956940485aAAAD168aA10` |
| FeeRouter | `0x5BBe528936E627d33DE36f10d9DB946089b9E903` |
| GraduationRouter | `0xb2Dc164Ac4eCDDA7Ea2D4115bC122463c65460b2` |
| PredictionMarket | `0xe9200097cA7d7a48D87ce249B671c36ccB406776` |
| LickFactory (DEX) | `0xee3A05b788f375C34cF4d6EC63Ef3872D87b62c8` |
| LickRouter | `0xD0cC6C69162eb0635A7d423aEb2086F1821cA844` |
| VaultLPSupportV3 (active — self-healing) | `0xddF07c837a679D8387B843C0D48AF53218684297` |
| VaultBuybackBurnV3 (active — self-healing, burns to `0xdead`) | `0x207A8a491adf466803F8A71a5C50F3e27bfD1A76` |
| VaultLPSupport (v2, deprecated) | `0xF1Aac85a5F964564e472BF1E0628c536b01809e0` |
| VaultBuybackBurn (v2, deprecated) | `0xd22bEf54aD5baeA2C21a80B91E38C5B67Cbb1822` |
| VaultRecouper (helper) | `0x3b0e57DBd9F80dB7963aa80A1167A224eD5E2b91` |
| GraduationPool | `0x33e576E95F0d6f6B214F602ec5022Ffed0Eae389` |
| WMON | `0x3bd359C1119dA7Da1D913D1C4D2B7c461115433A` |
| Treasury (Safe multisig) | `0x9F3fDE2C42BA3B00110fC4dc3365782dFE2743fA` |

Founder token: **$LICK** `0x0236787a1baaeed46a123fa264a2355eed11d151` — created 2026-06-27, first indexed
`Transfer` at block 83968296; fees verified flowing to the Safe treasury.

RPC:
- **Browser (`NEXT_PUBLIC_MONAD_RPC`)**: public-safe browser RPC, wrapped in a fallback transport
  (`https://rpc.monad.xyz`, `https://rpc-mainnet.monadinfra.com`, 4s timeouts, batching off for public hosts).
- **Server (`MONAD_RPC_URL`) + Keeper (`KEEPER_RPC_URL`)**: **Goldsky Edge**. The holder scanner and
  `/api/trades/[curve]` need large `eth_getLogs` ranges; Goldsky splits them server-side. Falls back to
  `NEXT_PUBLIC_MONAD_RPC`, then `https://rpc.monad.xyz`, if unset. See `frontend/.env.example`.

## Previous: Testnet Deployment (Monad chain 10143)

<details>
<summary>Testnet addresses (historical reference)</summary>

**Phase 1**

| Contract | Address |
|---|---|
| Factory (Phase 1) | `0xe5a63a3496952bb12e4802264244d476a8f36eed` |
| GraduationPool | `0x5c9CFaBf0E94f1ACF37A77a6f21B1e5acfD20568` |
| ProfileRegistry | `0xc21d440e717a8E5637a2628B8f5AA5430e17e82E` |
| LickFactory (DEX) | `0x6848A334f9f7C2Cd5a2b34580EcC05F1616bAE48` |

**Phase 3 (block 40685542)**

| Contract | Address |
|---|---|
| Factory | `0x7fDDc1ae25164664e8837679f7Fd7b5ef59860f3` |
| FeeRouter | `0xfCFe5E41410575D7D37310A05ef12ed0F48f3A8e` |
| GraduationRouter | `0x073aD4D827c614494f470195f77a4B753c0963f7` |
| PredictionMarket | `0xb7aa4530c65EE93F34797A8eE988159E79C2abbE` |

RPC: https://testnet-rpc.monad.xyz

</details>

---

## Project Structure

```
lick-fun/
├── HANDOFF.md          Current state for a new session: endpoints, verified numbers, open work
├── RECOVERY.md         Production recovery runbook (indexer, Railway, workers)
├── MEMORY.md           Dated session log (newest first)
├── contracts/          Foundry project (Solidity contracts, 240 tests)
│   ├── src/            Contracts (Factory, BondingCurve, FeeRouter, VaultBuybackBurnV3, VaultLPSupportV3, VaultRecouper, IdleLaunchpad, …)
│   ├── script/         Deploy scripts (DeployMainnet.s.sol — mainnet; DeployVaultsV3.s.sol — V3 vaults; ReconcileVaults.s.sol)
│   └── test/           21 test files, 240 Forge tests (incl. AuditFixes.t.sol, VaultsV2.t.sol, VaultBuybackBurnV3.t.sol, VaultLPSupportV3.t.sol, VaultRecouper.t.sol, IdleLaunchpad.t.sol)
├── frontend/           Next.js 15.5 App Router (wagmi, RainbowKit, Tailwind figma-* tokens)
│   ├── src/app/        Routes: / /create /discover /how-it-works /markets /profile/[address] /token/[id] /terms /privacy + api/* + sitemap.ts
│   ├── src/components/ UI + layout + launchpad + reputation + token (TradePanel, PriceChart, CurveChart, Footer, Analytics)
│   ├── src/lib/        launchpad.ts (gate rules), hooks/, chart/, server/, wagmi/, graphql/
│   ├── src/instrumentation*  Sentry + instrumentation hooks (env-gated, no-op without DSN)
│   ├── tests/          17 node:test tests (chart, WalletConnect QR, holder checkpoint, launch pad gate)
│   └── CHART_DESIGN.md Chart data contract + browser verification playbook
├── indexer/            Envio HyperIndex v3 config + handlers (11 entities, 30 tests)
├── reputation/         Off-chain TypeScript scoring engine (12 badges, 3 tiers, Merkle anchor, 61 tests)
├── script/             Graduation + vault keeper (Railway service)
├── telegram-bot/       Telegram group bot + alerts (Railway service)
├── .memory/            Dated context notes for AI assistants (Cline), newest 2026-12-07
└── research/           Market/competitor notes (not product code)
```

---

## Reputation Badges (12 total)

| Badge | Condition |
|---|---|
| Founder | Hardcoded — deployer wallet only (not earnable) |
| First Token | tokenCount ≥ 1 |
| First Graduation | graduatedCount ≥ 1 (no diversity gate) |
| Triple Graduate | graduatedCount ≥ 3 + trader diversity ≥ 30% |
| Deca Graduate | graduatedCount ≥ 10 + trader diversity ≥ 30% |
| Crowd Favourite | One graduated token with 200+ unique buyers |
| Diamond Hands | Never sold creator allocation on a graduated token |
| Never Rug | age ≥ 30d + zero rug events *(suppressed — rug detection not yet indexed)* |
| Pre-buy Honest | prebuy honesty rate ≥ 95% *(suppressed — pre-buy tagging not yet indexed)* |
| Volume Maker | cumulative grad volume > 100K MON |
| Verified Founder | reputation score ≥ 70 |
| OG | age ≥ 365d + ≥ 3 graduates + trader diversity ≥ 30% |

> **Note:** "Never Rug" and "Pre-buy Honest" are currently suppressed in the frontend because their underlying signals (rug events, pre-buy honesty) are not yet indexed. They will be re-enabled once that data is available. The scoring weights for those factors contribute 0 in the meantime.

---

## Quick Start

Requires **Node 22** (frontend/indexer) and **Foundry** (contracts). The repo is a pnpm workspace — install from
the repository root so the lockfile Railway freezes is the one you test against.

```bash
# install (repo root)
pnpm --filter lick-fun-frontend... install --frozen-lockfile

# Frontend — http://localhost:3010
pnpm --filter lick-fun-frontend dev

# Type-check + tests
pnpm --filter lick-fun-frontend exec tsc --noEmit
cd frontend && node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/*.test.mjs   # 17 tests

# Contracts (Forge)
cd contracts && forge build && forge test        # 240 tests

# Indexer
cd indexer && npm install && npm run build && npm test   # 30 tests; npm run dev for local

# Reputation engine
cd reputation && npm ci && npm test              # 61 tests
```

Local dev needs a `.env.local` in `frontend/` (copy `frontend/.env.example`). Without
`NEXT_PUBLIC_ENVIO_GRAPHQL_URL` the app runs in `MOCK_MODE` against fixture data, and without
`NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` the production build fails.

---

## Indexer (Envio HyperIndex)

The indexer is a hosted Envio HyperIndex service that reads on-chain events and exposes them
via GraphQL. The frontend reads **all** live token data (tokens, trades, holders, volumes,
market caps) from this endpoint — if it's down, the site shows "No tokens yet" and zeroed stats.

**Platform:** Envio hosted dashboard — https://envio.dev
**Endpoint pattern:** `https://indexer.dev.hyperindex.xyz/<deployment-hash>/v1/graphql`
**Config:** `indexer/config.yaml` (contracts, ABIs, chains, `start_block`)
**Settings:** Indexer Directory `indexer`, Config File Path `config.yaml`, branch `main`
**Auto-deploy:** ✅ ON — pushing to `main` builds a new deployment and backfills from `start_block: 83961211`.

### Current Rollout & Endpoints
- Active public endpoint: `https://indexer.dev.hyperindex.xyz/6dab24c/v1/graphql` — verified 2026-12-07
  (`progressBlock 128660179`, `eventsProcessed 739`, 4 `Token` rows). Superseded hashes: `a97af8a`,
  `7624778`, `062fd48`.
- Deployments from `main` include `LickToken` `Transfer` registration and the `HolderCandidate` entity, so
  transfer-only holders are discoverable for **every** launchpad token. Run the probes in
  [`RECOVERY.md`](RECOVERY.md) before pointing traffic at a new hash.

Notes:
1. **New deployment = new hash (Development plan).** Each push to `main` re-indexes from `start_block` and
   produces a new endpoint. Update `NEXT_PUBLIC_ENVIO_GRAPHQL_URL` on Railway **and** the compiled fallback in
   `frontend/src/lib/graphql/client.ts`, plus the bot/keeper variables, then rebuild. There is a full checklist
   in [`HANDOFF.md` §7](HANDOFF.md#7-build-test-deploy).
2. **The frontend degrades gracefully.** If `HolderCandidate` is missing from a schema the holder list falls
   back to known traders + the checked-in LICK backfill and labels itself incomplete; `/api/lick-holder-candidates`
   keeps discovering $LICK recipients from finalized blocks regardless.
3. **API token.** `ENVIO_API_TOKEN` in `indexer/.env` may need regenerating if it was tied to a deleted deployment.

### Redeploy steps
1. Push to `main` (auto-deploy picks up `indexer/config.yaml`, `indexer/schema.graphql`, handlers, and ABIs).
2. Wait for the Envio dashboard to finish syncing from block `83961211`; verify `Token`, `Trade` and
   `HolderCandidate` with the probes in [`RECOVERY.md`](RECOVERY.md).
3. Copy the **new GraphQL endpoint** from the Envio dashboard.
4. Update every consumer (frontend Railway variable + `DEFAULT_ENVIO_URL`, bot `GRAPHQL_URL`, keeper
   `ENVIO_GRAPHQL_URL`, `.env.example` files, README/HANDOFF/RECOVERY) and redeploy the frontend so Next.js
   bakes in the new URL.

> Note: `envio deploy` CLI is broken on Node v24 (needs Node ≤22) — deploy via the dashboard UI.

---

## Contract deployment

Contracts are already deployed on mainnet (addresses above) and must not be redeployed casually. The original
deploy command, for reference only:

```bash
# requires contracts/.env with PRIVATE_KEY + MULTISIG_ADDR
cd contracts && forge script script/DeployMainnet.s.sol:DeployMainnet --rpc-url $MAINNET_RPC_URL --broadcast --legacy
```

---

## Contract Architecture

```
Factory (owner = Safe multisig, transferOwnership)
├── LickToken              Pure ERC-20, 1B supply per token
├── BondingCurve           CPMM, 2% fee, anti-sniping, graduation at 100K MON
├── FeeRouter              Preset + custom splits, onlyFactoryOrOwner config, pull-payment fallback
├── VaultLPSupportV3        LP support vault v3 (self-healing reconcileUntracked, owner-sweep, 5% slippage, executes at 50 MON/token) — active
├── VaultBuybackBurnV3      Buyback & burn vault v3 (burns to 0xdead, ERC20-compatible, reconcileUntracked removes the legacy raw-send gap) — active
├── VaultRecouper          Permissionless helper — re-attributes raw-sent vault MON to per-token mapping
├── VestingController      Dev allocation (0d vest, Phase 2 — not wired on mainnet)
└── GraduationRouter       Migration: skim donations → assert reserves → LP burned to 0xdead
    ├── LickFactory        CREATE2 V2 factory (router-locked after deploy)
    ├── LickPair           V2-style AMM (0.25% LP-only fee, SafeERC20, skim())
    └── LickRouter         Swap router (SafeERC20, amountOutMin, deadline)

PredictionMarket           Parimutuel binary predictions (factory-only createMarket, time gate)
GraduationPool             Sponsorship pool for high-rep creators (onlyReporter Merkle root)
ProfileRegistry            Wallet linking (0.1 MON bond, checked refund, anchor rotation)
```

---

## Security

4 audit passes completed — all findings fixed:

- Pass 1: Reentrancy, solvency guard, access control
- Pass 2: LP burn, factory access, fee simplification
- Pass 3: onlyOwner Factory gates · failure-tolerant FeeRouter routing · GraduationRouter exact-price migration
- **Pass 4 (mainnet, 2026-06-27):** 29 findings — 2 Critical, 4 High, 7 Medium, 8 Low, 5 Info, 3 Gas — all fixed:
  - **C-01** Recoverable vaults (owner + sweep) — fees never permanently locked
  - **C-02** VestingController.initVesting access control
  - **H-01** First-mint donation manipulation blocked (skim + reserve assertion)
  - **H-02** Distinct fee sinks (GraduationPool ≠ VaultLP) deployed
  - **H-03** Factory zero-address check on creatorAddress
  - **H-04** PredictionMarket resolution time gate
  - **M-01–M-07** Router lock, CREATE2 guard, SafeERC20, config gating, withdrawLP guard, multisig treasury, checked refund
  - **L-01–L-08** MIN_LIQUIDITY to 0xdead, skim(), checked LP burn, stranded-MON sweep, ctor guards, anchor rotation, receive() restriction

240 Forge tests · 61 vitest tests · All green · includes audit regression + fuzz tests (`test/AuditFixes.t.sol`) + V3 vault tests (`VaultBuybackBurnV3.t.sol`, `VaultLPSupportV3.t.sol`, `VaultRecouper.t.sol`, `IdleLaunchpad.t.sol`)

### API security
- `upload-token` + `register-metadata` require EIP-191 wallet signature (prevents bucket spam + metadata overwrite)
- Rate limiting middleware on all `/api/*` routes (10 req/min uploads, 20 req/min writes, 60 req/min default)
- `upload-profile` + `register-profile` already required EIP-191 from launch
- File-upload validation: 5 MB cap, MIME + extension allowlist, atomic JSON writes
- All Storj indexes are key-deduped; profile metadata uses per-wallet signature-gated writes

### Observability (opt-in, env-gated — no behavior change without configuration)
- **Sentry** — `@sentry/nextjs` wired with browser/server/edge configs and an `instrumentation.ts` hook. No-op unless `NEXT_PUBLIC_SENTRY_DSN` is set. Wallet-rejection errors filtered to avoid noise.
- **Plausible analytics** — cookie-less, privacy-friendly, in root layout. No-op unless `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` is set.
- **Vault reconciliation alerts** — graduation keeper posts a Telegram message when a vault's untracked balance (raw `balance()` minus tracked per-token mapping) crosses 30 MON. See `script/graduation-keeper.ts` + `script/.env.example` (`ALERT_TELEGRAM_BOT_TOKEN` / `ALERT_TELEGRAM_CHAT_ID`).

---

## Build Pipeline

| Stage | What | Status |
|---|---|---|
| 0-8 | Core contracts, indexer, reputation, frontend, ProfileRegistry | ✅ done |
| + | GraduationRouter + LickPair + LickFactory (V2 DEX, LP burn to 0xdead) | ✅ done |
| + | Security audit passes 1-3 + testnet deploy (chain 10143) | ✅ done |
| + | Envio indexer v3 ESM rewrite + live GraphQL | ✅ done |
| + | Phase 2: FeeRouter tiers + vaults | ✅ done |
| + | Phase 3: Custom fee config for all users (applyCustomConfig) | ✅ done |
| + | Phase 3: PriceChart (volume, OHLC, chart types, MCap/USD/log/fullscreen) | ✅ done |
| + | **Chart overhaul (2026-08-23)** — nad.fun-style trading chart: candles default, price header (PRICE USD / PRICE MON / FDV), timeframe-scoped stats grid (TXNS/BUYS/SELLS/VOLUME/BUY VOL/SELL VOL/MAKERS/BUYERS/SELLERS), last-price line fixed across all chart modes, clearer MCap/Price toggle | ✅ done |
| + | Phase 3: Prediction Markets page redesign + parimutuel fix | ✅ done |
| + | Phase 3: USD MCap display (CoinGecko), founder banner, profile name/avatar | ✅ done |
| + | Phase 3b: Dev pre-buy model (100% supply to curve, slippage control) | ✅ done |
| + | Phase 3c/d: USD MC on all cards, social links on profiles | ✅ done |
| + | **Mainnet security audit** — 29 findings, all fixed, 240 tests green | ✅ done |
| + | **Mainnet deploy** (chain 143, block 83961211, Safe multisig treasury) | ✅ **LIVE** |
| + | Envio indexer → mainnet (chain 143, block 83961211, auto-deploy from `main`) | ✅ done |
| + | **Indexer redeploy (2026-08-23)** — Development-plan deletion; redeployed via git push (`062fd48`, superseded) | ✅ done |
| + | Founder token LICK created · fees verified to Safe · banner live | ✅ done |
| + | P0 security: upload-token + register-metadata EIP-191 auth | ✅ done |
| + | Rate limiting middleware on all API routes | ✅ done |
| + | LiquidityMigrated indexer handler (pairAddress on Token) | ✅ done |
| + | OG + Twitter card meta tags · mainnet explorer links · friendly errors | ✅ done |
| + | Graduation keeper live (auto-migrates graduated curves, 6s poll) | ✅ done |
| + | V2 buyback-and-burn vault (burn-to-dead-address, ERC20-compatible) | ✅ done |
| + | V1→V2 vault migration (FeeRouter re-pointed, ~87 MON migrated) | ✅ done |
| + | Vault keeper auto-execution at 50 MON/token (BB + LP, 5% slippage cap) | ✅ done |
| + | Recurring vault-reconcile batch generator (`script/generate-reconcile-batch.mjs`) | ✅ done |
| + | Profile metadata migrated to Storj-backed index (survives Railway redeploys) | ✅ done |
| + | Sentry error monitoring opt-in (env-gated, no-op without DSN) | ✅ done |
| + | Plausible analytics opt-in (cookie-less, no-op without DOMAIN) | ✅ done |
| + | `/terms` and `/privacy` pages (legal-review pending) | ✅ done |
| + | V2 buyback burns confirmed end-to-end (founder token 11.3M+ tokens sent to `0x…dEaD`) | ✅ done |
| + | Full UI overhaul — Figma redesign (purple/lime theme) merged across every page/component | ✅ done |
| + | Regenerated root pnpm-lock.yaml to include `@sentry/nextjs` (deleted stray `frontend/pnpm-lock.yaml` that was masking the sync issue, Railway `--frozen-lockfile` install was failing) | ✅ done |
| + | Sitewide RPC optimizations: fallback RPC transports, Multicall3 configuration on Monad, infinite metadata caching (`useTokensMeta`/`useTokenMeta`), consolidated `usePairReserves` multicall, holder query caps (150 traders), aligned balance query polling | ✅ done |
| + | **V3 self-healing vaults (2026-08-23)** — VaultBuybackBurnV3 + VaultLPSupportV3 deployed + wired (Safe setVaults() executed), `reconcileUntracked()` makes buyback-and-burn autonomous (resolves AUDIT_PREAUDIT.md H-01), Railway keeper env updated (VAULT_IS_V3=true) | ✅ done |
| + | **nad.fun-style chart overhaul (2026-08-23)** — candles default, price header (PRICE USD/MON/FDV), timeframe-scoped stats grid, last-price line fixed across chart modes, V3 vaults labeled non-clickable in trading feed | ✅ done |
| + | **Chart rebuild (2026-12-06)** — readable price scales, independent price/FDV + MON/USD quoting, verified canvas axes (`e4ddb3d`) | ✅ done |
| + | **WalletConnect fixed (2026-12-06)** — QR renders again via Cuer 0.0.4 override + network switching (`507c24c`) | ✅ done |
| + | **Holders + trade history restored (2026-12-06)** — Envio `HolderCandidate`, full LICK `Transfer` backfill (236 logs → 40 recipients), finalized-block incremental scanner, on-chain supply verification, keyset-paginated Trades (`3bcba85`, `56f269d`, `cbcb2ef`) | ✅ done |
| + | **Server RPC → Goldsky Edge** — large `eth_getLogs` split server-side; scanner + trades route read `MONAD_RPC_URL` | ✅ done |
| + | **Indexer endpoint `6dab24c`** — default in code, verified with `HolderCandidate`, CORS and `_meta` progress (`585b383`) | ✅ done |
| + | **Homepage cleanup (2026-12-06)** — removed the hero block and “MONAD LIVE” pill (`3c11382`) | ✅ done |
| + | **Launch pad gate (2026-12-07)** — founder token only until it graduates; gate UI, hidden-token deep links blocked, sitemap filtered, 6 unit tests (`f43ff9c`) | ✅ done |
| + | **Docs refresh (2026-12-07)** — `HANDOFF.md`, README, RECOVERY, MEMORY, env examples reconciled with production | ✅ done |
| -> | ProfileRegistry + VestingController mainnet deploy (Phase 5) | pending |

240 Forge · 61 reputation (vitest) · 30 indexer · 17 frontend (`node --test`) — all green.

---

## Running Locally

See [Quick Start](#quick-start). Two things bite people:

- install from the **repository root** (`pnpm --filter lick-fun-frontend... install`), not inside `frontend/`;
- `frontend` dev/start both use **port 3010** (`next dev -p 3010`, `next start -p 3010`).

Without `NEXT_PUBLIC_ENVIO_GRAPHQL_URL` the app runs in `MOCK_MODE` (fixture tokens, gate bypassed); without
`NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` the production build fails at the `/how-it-works` prerender.

---

## Market Cap & Price Math

Prices come from the curve's virtual reserves (`frontend/src/lib/wagmi/contracts.ts` → `getTokenPrice`), not
from `realMon / soldTokens`. USD is an estimate at the latest MON/USD rate.

```typescript
const reserveTokens = 477_000_000e18 - soldTokens        // virtual token reserve left
const reserveMon    =  80_000_000e18 + realMon           // virtual MON reserve
const monPerToken   = Number(reserveMon) / Number(reserveTokens)   // MON per token
const marketCapMon  = monPerToken * 1_000_000_000        // FDV on the full 1B supply
const marketCapUsd  = marketCapMon * monUsd              // MON/USD from /api/mon-price (120s cache)
const progress      = realMon / (100_000e18) * 100       // graduation progress, cap 100
const volume        = totalBuyVolume + totalSellVolume
```

Envio stores `name`/`symbol` as empty strings; the frontend resolves them on-chain with `useTokensMeta`
(multicall, cached for the session).

---

## License

Proprietary — see [LICENSE](LICENSE).

Built for Monad. Reputation over hype.
