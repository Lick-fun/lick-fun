# HANDOFF — where the project is right now

> **Read this first.** Last updated **2026-12-07**. Everything below was verified against production
> (`https://lickfun.xyz`), the live Envio indexer, and Monad mainnet. If a number here disagrees with the
> live site, the live site wins — update this file.

---

## TL;DR

| | |
|---|---|
| **Product** | Lickfun.xyz — meme-token launchpad on **Monad mainnet (chain 143)**, bonding curve → V2-style DEX at graduation, on-chain creator reputation. |
| **Live site** | https://lickfun.xyz (Railway project `charismatic-forgiveness`, service `lick-fun-frontend`) |
| **Repo / branch** | `git@github.com:Lick-fun/lick-fun.git`, `main` — latest feature commit **`f43ff9c`** (launch-pad gate), docs refreshed after it |
| **Launch state** | 🚫 **Launch pad gated.** Only the founder token **$LICK** is listed; creation is disabled and the UI says *“Launches open when $LICK graduates.”* |
| **$LICK progress** | **29.0%** — 29,042.10 MON of the **100,000 MON** graduation threshold (not graduated) |
| **Indexer** | Envio HyperIndex (hosted) — `https://indexer.dev.hyperindex.xyz/6dab24c/v1/graphql` (auto-deploys from `main`) |
| **Server RPC** | Goldsky Edge via `MONAD_RPC_URL` (browser RPC via `NEXT_PUBLIC_MONAD_RPC`) |
| **Tests** | 240 Forge · 61 reputation (vitest) · 30 indexer · 17 frontend (node --test) |

---

## 1. What the product does today

1. **Only the founder token is live.** `$LICK` (`0x0236787a1baaeed46a123fa264a2355eed11d151`) trades on its
   bonding curve. The three other tokens that exist on-chain/indexer are **hidden everywhere** (see §3).
2. **The launch pad opens when $LICK graduates** at 100,000 MON. Until then `/create` is a gate screen with a
   progress bar, and home/discover show a compact notice.
3. **Trading** on the curve works (buy/sell, anti-sniping penalties, 2% fee split via FeeRouter).
4. **Holders tab** lists every address that ever received the token, with balances verified on-chain at one
   finalized block, labelled complete or partial.
5. **Trades tab** is keyset-paginated (10/page) with explorer links per tx.
6. **Chart** is the nad.fun-style Lightweight Charts rebuild (candles default, PRICE USD/MON/FDV header,
   timeframe-scoped stats grid, last-price line across chart types).
7. **Prediction markets** exist (`/markets`) but every current market has 0 MON and none is resolved.
8. **Profiles/reputation** (`/profile/[address]`) show reputation, badges, holdings, created tokens, activity.

---

## 2. Live infrastructure

### Frontend — Railway

| Setting | Value |
|---|---|
| GitHub source | `Lick-fun/lick-fun`, branch `main` |
| Root directory | repository root (pnpm workspace) |
| Install | `pnpm --filter lick-fun-frontend... install --frozen-lockfile` |
| Build | `pnpm --filter lick-fun-frontend build` |
| Start | `pnpm --filter lick-fun-frontend start` → **port 3010** |
| Toolchain | Node 22 · **pnpm 9.15.9** (this matters — see §7) |
| Domain | `lickfun.xyz` (apex) → Railway edge |

`NEXT_PUBLIC_*` variables are baked in at **build** time. Changing one requires a redeploy, not a restart.

### Indexer — Envio HyperIndex (hosted)

| Setting | Value |
|---|---|
| Endpoint | `https://indexer.dev.hyperindex.xyz/6dab24c/v1/graphql` |
| Dashboard | https://envio.dev (Indexer Directory `indexer`, Config File Path `config.yaml`, branch `main`) |
| Chain / start block | `143` / `83961211` (every new deployment re-indexes from here) |
| Auto-deploy | ON — a push to `main` produces a **new deployment hash** and a fresh backfill |
| Plan | Development — deployments are removed after **30 days** of inactivity, so the hash *will* change |

Liveness check (run from anywhere):

```bash
curl -s -H 'Content-Type: application/json' -H 'Origin: https://lickfun.xyz' \
  --data '{"query":"query{ Token(limit:1){id} _meta{progressBlock eventsProcessed} }"}' \
  https://indexer.dev.hyperindex.xyz/6dab24c/v1/graphql
```

Verified 2026-12-07: `progressBlock 128660179`, `eventsProcessed 739`, 4 `Token` rows.
**If this ever 404s, the deployment was deleted — redeploy from the Envio dashboard and update the endpoint
everywhere (§7).**

### Workers (separate Railway services, not required by the site)

| Directory | What it is | Start command |
|---|---|---|
| `script/` | Graduation + vault keeper (polls every 6s, migrates graduated curves, executes V3 vaults) | `npx tsx graduation-keeper.ts` |
| `telegram-bot/` | Group verification + buy/graduation alerts | `npx tsx src/index.ts` |

Both read a GraphQL endpoint (`ENVIO_GRAPHQL_URL` / `GRAPHQL_URL`) and an RPC (`KEEPER_RPC_URL`).
⚠️ Their **Railway Variables may still point at an older endpoint hash** — code defaults were updated to
`6dab24c`, but confirm in the dashboard (see §8).

### RPC providers

- **Server (`MONAD_RPC_URL`)** — Goldsky Edge (paid; auto-splits large `eth_getLogs`, archive routing,
  block-range enforcement). Used by `/api/trades/[curve]`, the token-metadata resolver and the LICK holder
  scanner. Falls back to `NEXT_PUBLIC_MONAD_RPC`, then `https://rpc.monad.xyz`.
- **Keeper (`KEEPER_RPC_URL`)** — its own endpoint (set in `script/.env` / Railway).
- **Browser (`NEXT_PUBLIC_MONAD_RPC`)** — public-safe RPC; `lib/wagmi/config.ts` wraps it in a fallback
  transport (`rpc.monad.xyz`, `rpc-mainnet.monadinfra.com`, 4s timeouts, no batching on public fallbacks).
- **Indexer** — does not use our RPC; Envio reads HyperSync (`https://monad.hypersync.xyz`).

Why Goldsky and not the alternatives: Alchemy PAYG has unlimited `eth_getLogs` range but caps responses at
150 MB; QuickNode caps paid ranges at 10,000 blocks; Ankr caps at 1,000 blocks (and has a batched-`getLogs`
quirk); Dwellir was explicitly rejected. Goldsky splits large log requests server-side, which is what the
holder scanner and trades backfill need.

---

## 3. Launch-pad gate (why only one token shows)

Rules live in **`frontend/src/lib/launchpad.ts`** (pure, unit-tested):

- the founder token is **always** listed;
- before graduation, **nothing else** is listed;
- once the pad opens, tokens created **before** it opened stay hidden **permanently** (only launches made
  after graduation appear);
- threshold `GRADUATION_THRESHOLD_MON = 100_000`;
- founder address from `NEXT_PUBLIC_FOUNDER_TOKEN_ADDRESS`, default `0x0236…d151`.

Enforcement points:

| Surface | Where |
|---|---|
| Home grid, ticker, Discover, Markets | `useAllTokens()` filters centrally (`frontend/src/lib/hooks/useData.ts`); home also drops trades on hidden tokens |
| Token detail deep links | `app/token/[id]/page.tsx` renders “This token isn’t on the platform” |
| Profiles (Holdings / Tokens Created / Activity) | `app/profile/[address]/page.tsx` |
| Sitemap | `app/sitemap.ts` only advertises listed tokens |
| `/create` | `LaunchpadGate variant="full"` replaces the form |
| Home / Discover notice | `LaunchpadGate` (compact) |

**On-chain reality (2026-12-07):** 4 tokens exist; 3 are hidden:

| Token | Buys / Sells | Note |
|---|---|---|
| `0x0236787a1baaeed46a123fa264a2355eed11d151` **$LICK** | 151 / 76 | founder, 29,042 MON raised |
| `0x801a16813823559fb3825e1076bd2a252bd18c09` | 0 / 0 | hidden |
| `0x46c26ca65f0b3e54c300f819cc73351141152d4a` (BLOB) | 1 / 1 | hidden |
| `0x7f56b0921b785a25c9fbb44ad3115b1c3cf361c7` | 1 / 1 | hidden |

To open the pad, $LICK must graduate — the gate then flips automatically (no deploy needed) because it reads
`founder.graduated` from the indexer.

---

## 4. On-chain deployment (Monad mainnet, chain 143)

Deployed **2026-06-27**, block **83961211**. Treasury = Safe multisig `0x9F3fDE2C42BA3B00110fC4dc3365782dFE2743fA`.

| Contract | Address |
|---|---|
| Factory | `0x9845c5625d9f9C48e17956940485aAAAD168aA10` |
| FeeRouter | `0x5BBe528936E627d33DE36f10d9DB946089b9E903` |
| GraduationRouter | `0xb2Dc164Ac4eCDDA7Ea2D4115bC122463c65460b2` |
| PredictionMarket | `0xe9200097cA7d7a48D87ce249B671c36ccB406776` |
| LickFactory (DEX) | `0xee3A05b788f375C34cF4d6EC63Ef3872D87b62c8` |
| LickRouter | `0xD0cC6C69162eb0635A7d423aEb2086F1821cA844` |
| **VaultBuybackBurnV3 (active)** | `0x207A8a491adf466803F8A71a5C50F3e27bfD1A76` |
| **VaultLPSupportV3 (active)** | `0xddF07c837a679D8387B843C0D48AF53218684297` |
| VaultRecouper (helper) | `0x3b0e57DBd9F80dB7963aa80A1167A224eD5E2b91` |
| GraduationPool | `0x33e576E95F0d6f6B214F602ec5022Ffed0Eae389` |
| WMON | `0x3bd359C1119dA7Da1D913D1C4D2B7c461115433A` |

Deprecated vaults (historical events only): V1 BB `0x45B1Ee…e06d`, V2 BB `0xd22bEf…1822`,
V2 LP `0xF1Aac8…09e0`. The Safe has already executed `FeeRouter.setVaults()` to the V3 pair.

---

## 5. Data architecture

### Indexer (`indexer/`)

Envio HyperIndex 3.2.1, 11 entities: `Token`, `HolderCandidate`, `TokenBuyerIndex`, `Trade`, `Profile`,
`Market`, `Bet`, `Claim`, `FeeConfig`, `FeeEvent`, `VaultExecution`.

- `Factory.TokenCreated` dynamically registers each new token as a `LickToken` contract.
- `LickToken.Transfer` writes one `HolderCandidate` row per nonzero recipient — this is what makes
  transfer-only holders (wallets that never traded) discoverable for **every** launchpad token.
- Envio stores `name`/`symbol` as empty strings; the frontend resolves them on-chain via `useTokensMeta`.
- Envio does **not** index post-graduation DEX swaps as `Trade` rows (the Trades tab covers curve trades).

### Holders (`frontend/src/lib/hooks/useTokenHolders.ts`)

Candidate union → on-chain verification:

1. `HolderCandidate` rows from Envio (250/batch, keyset on `id`);
2. `/api/lick-holder-candidates` for $LICK (see below);
3. known traders from the chart, creator, bonding curve, DEX pair, `0x…dead`.

All candidate balances **plus `totalSupply`** are read in one multicall at `blockTag: "finalized"`, in
100-contract chunks. If the balances sum to the supply, the UI says *“N addresses with a balance. Verified
against the full on-chain supply.”*; otherwise it shows an amber “may be incomplete” notice with a Refresh
button. This makes a stale candidate set unable to fake completeness.

**$LICK backfill + incremental scanner**

- `frontend/src/lib/server/data/lick-holder-backfill.json` — checked-in, verified snapshot: **236 `Transfer`
  logs**, blocks **83968296 → 127667630**, **40 recipients**.
- `frontend/src/lib/server/lickHolderCandidates.ts` + `lib/activity/holderCheckpoint.ts` — scans **finalized**
  blocks in 10,000-block windows, 10 calls batched, 5 batches per refresh, 60s refresh, in-memory checkpoint;
  never advances past a failed batch. Reads `MONAD_RPC_URL` (Goldsky).
- `app/api/lick-holder-candidates/route.ts` — serves it with `s-maxage=60`. Verified live 2026-12-07:
  `throughBlock 128660195`, **42 candidates**.
- Verified 2026-12-06 from a full log scan: 232 txs, 41 unique addresses, **25 addresses with a nonzero
  balance summing exactly to 1,000,000,000 LICK**; 16 burns to `0xdead` totalling 14,650,628.55 LICK; curve
  holds 848.44M; one transfer-only wallet (`0xfd752426b7877b9f2e126e36b3dc5d0e79fee79c`) holds 1,000,000.

### Trade history (`useTokenTradeHistory.ts`)

Keyset cursor `(blockTimestamp desc, blockNumber desc, id desc)`, 10 rows/page + 1 lookahead. Newest page polls
15s; older pages don’t poll and go stale after 60s. Tx hash is parsed from `${txHash}-${logIndex}` and linked
to `monadexplorer.com`.

### Chart

`frontend/src/components/token/PriceChart.tsx` + `lib/chart/tradeChart.ts` — read
[`frontend/CHART_DESIGN.md`](frontend/CHART_DESIGN.md) before touching it (design contract + browser
verification steps). Pure-data tests: `frontend/tests/tradeChart.test.mjs`.

---

## 6. Repo map

```
lick-fun/
├── HANDOFF.md              ← this file: current state
├── README.md               ← overview, contracts, how it works
├── RECOVERY.md             ← production recovery runbook (indexer / Railway / workers)
├── MEMORY.md               ← dated session log (newest first)
├── contracts/              Foundry project — 21 test files, 240 tests
├── frontend/               Next.js 15.5 app (App Router, wagmi, RainbowKit, Tailwind figma-* tokens)
│   ├── src/app/            / /create /discover /how-it-works /markets /profile/[address] /token/[id]
│   │                       /terms /privacy + api routes + sitemap.ts
│   ├── src/components/     layout, token, home, markets, launchpad, reputation, ui
│   ├── src/lib/launchpad.ts        gate rules (pure)
│   ├── src/lib/hooks/      useData, useLaunchpad, useTokenHolders, useTokenTradeHistory, …
│   ├── src/lib/server/     RPC client, LICK holder scanner, metadata resolver, backfill JSON
│   ├── src/lib/chart/      tradeChart.ts (pure bar/stat computation)
│   ├── tests/              17 node:test tests (chart, WalletConnect QR, holder checkpoint, launchpad)
│   └── CHART_DESIGN.md     chart contract + verification playbook
├── indexer/                Envio config, schema (11 entities), handlers, 30 tests
├── reputation/             Off-chain scoring engine (61 vitest tests)
├── script/                 Graduation/vault keeper (+ railway.json)
├── telegram-bot/           Telegram group bot + alerts (+ railway.json)
└── research/               Market/competitor notes (not product code)
```

---

## 7. Build, test, deploy

### Frontend

```bash
# Node 22.18+ (local verified on v22.23.5). pnpm 9.15.9 is what Railway uses.
pnpm --filter lick-fun-frontend... install --frozen-lockfile
pnpm --filter lick-fun-frontend exec tsc --noEmit
cd frontend && node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/*.test.mjs
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=<id> pnpm --filter lick-fun-frontend build
```

- **`pnpm install` at the repo root**, never `npm install` inside `frontend/` (the workspace lockfile is what
  Railway freezes).
- **Cuer override**: `@rainbow-me/rainbowkit@2.2.11>cuer: 0.0.4` lives in **root `package.json` →
  `pnpm.overrides`**. pnpm 9.15.9 ignores overrides in `pnpm-workspace.yaml`; keeping it there caused
  `ERR_PNPM_LOCKFILE_CONFIG_MISMATCH` on Railway.
- **Watch paths**: the frontend service only redeploys for watched paths (`frontend/**` and the docs/README
  files it is configured with). A root-only commit can report “No deployment needed”.
- `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` is required **at build time** — `next build` fails on the
  `/how-it-works` prerender without it.

### Indexer

```bash
cd indexer && npm run build && npm test     # codegen + tsc, 30 tests
```

There is no `envio generate` — use `envio codegen`. `envio deploy` is broken on Node 24 (use Node ≤22 or the
dashboard).

### Contracts / reputation

```bash
cd contracts && forge test                  # 240 tests
cd reputation && npm ci && npm test         # 61 tests
```

### Deploy

1. Push to `main`.
2. Both Railway services deploy (frontend) and Envio rebuilds (indexer) automatically.
3. Watch commit status: `gh api repos/Lick-fun/lick-fun/commits/<sha>/status`.
4. Verify live: home shows one token + gate copy, `/create` shows the gate, `/token/<hidden>` is blocked,
   `/sitemap.xml` only lists $LICK, console clean.

### Switching the indexer endpoint (when the hash changes)

Update **all** of these, then rebuild:

| Where | Variable |
|---|---|
| Railway frontend | `NEXT_PUBLIC_ENVIO_GRAPHQL_URL` |
| `frontend/src/lib/graphql/client.ts` | `DEFAULT_ENVIO_URL` fallback |
| `telegram-bot/src/config.ts` + Railway | `GRAPHQL_URL` |
| `script/.env` + Railway keeper | `ENVIO_GRAPHQL_URL` |
| `README.md`, `RECOVERY.md`, `HANDOFF.md`, `.env.example` files | documented hash |

---

## 8. Open work / known issues

| # | Item | Notes |
|---|---|---|
| 1 | **Envio hash rotation** | Development plan deletes deployments after 30 days. Endpoint is compiled into the frontend default and documented in five places (§7). Expect to repeat the cutover. |
| 2 | **Worker env vars** | Confirm `GRAPHQL_URL` (telegram-bot) and `ENVIO_GRAPHQL_URL` (keeper) in Railway still point at `6dab24c`, not an older hash. |
| 3 | **Header “Launch” CTA** | Still links to `/create`, which shows the gate. Decide whether to relabel/hide it until graduation. |
| 4 | **Telegram bot other-token alerts** | `ENABLE_OTHER_TOKEN_ALERTS=true` — hidden tokens can still trigger alert posts. Consider `false` while the pad is closed. |
| 5 | **WalletConnect on a real phone** | QR SVG render is tested; an actual scan/approve has not been verified. |
| 6 | **Post-graduation DEX swaps** | Not indexed as `Trade`; the chart/Trades tab flag the coverage gap instead of pretending. |
| 7 | **ProfileRegistry + VestingController** | Mainnet deploy still pending (Phase 5). |
| 8 | **BLOB image fallback** | `frontend/src/data/token-metadata.json` hardcodes an image for the hidden BLOB token — harmless while hidden, remove once it is re-registered. |
| 9 | **Mock fallbacks** | `useAllMarkets` shows mock markets when `NEXT_PUBLIC_PREDICTION_MARKET_ADDRESS` is unset; `useAllTokens` skips the gate in `MOCK_MODE`. Both are local-dev-only paths. |

---

## 9. Recent history (newest first)

| Commit | What |
|---|---|
| `f43ff9c` | Launch-pad gate: founder token only until graduation; gate UI on home/discover/create; hidden-token deep links blocked; sitemap filtered; 6 new tests |
| docs | README / RECOVERY / MEMORY / PROFILE / env examples / `HANDOFF.md` reconciled with production (2026-12-07) |
| `3c11382` | Removed the homepage hero block and the “MONAD LIVE” header pill |
| `585b383` | Default indexer endpoint → `6dab24c` (also bot/keeper defaults) |
| `1038dd9` | README: verify + record `a97af8a` |
| `3943b27` | README: indexer rollout + RPC notes |
| `cbcb2ef` | Holder scanner reads the configured server RPC (`MONAD_RPC_URL`) |
| `56f269d` | LICK holder backfill from Monad `Transfer` logs + `/api/lick-holder-candidates` |
| `93cf043` | CHART_DESIGN: Railway workspace build + watch-path notes |
| `b7e6941` | Cuer override moved to root `package.json` for pnpm 9.15.9 |
| `3bcba85` | Holder discovery + paginated trade history (indexer `HolderCandidate`, `useTokenHolders`, keyset Trades) |
| `e4ddb3d` | Chart rebuild (nad.fun reference) |
| `507c24c` | WalletConnect QR + network switching fix |
| `741b142` | Indexer deployment build restored |
| `6ac7539` | nad.fun-style chart overhaul |

Longer-form session notes live in [`MEMORY.md`](MEMORY.md) (newest entry at the top).

---

## 10. Ground rules

- **Contracts are deployed and live.** Do not redeploy or “fix” them without an explicit instruction and a
  Safe multisig transaction; the frontend/indexer read the existing addresses.
- **Never commit secrets.** RPC keys, `KEEPER_PRIVATE_KEY`, Storj keys, `ENVIO_API_TOKEN` and the WalletConnect
  project id live in Railway Variables / `.env` files only.
- **Verify against the chain and the indexer, not the UI alone** — the UI has graceful-degradation paths that
  can look “fine” while data is partial.
- **Keep this file current.** When you finish a chunk of work, update §1, §2, §8 and §9 (and the README status
  line) before you stop.
