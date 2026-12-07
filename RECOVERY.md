# Lickfun.xyz production recovery

## Current state — 2026-12-07 (read this first)

| | |
|---|---|
| Site | https://lickfun.xyz — **healthy** (Railway `lick-fun-frontend`, port 3010) |
| Product state | **Launch pad gated**: only the founder token `$LICK` (`0x0236…d151`) is listed; creation is disabled until it graduates at 100,000 MON (**29.0%**, ~29,042 MON). Home/discover show *“Launches open when $LICK graduates.”* |
| Indexer | Envio hosted — `https://indexer.dev.hyperindex.xyz/6dab24c/v1/graphql` (verified: `progressBlock 128660179`, `eventsProcessed 739`, 4 `Token` rows) |
| Server RPC | Goldsky Edge via `MONAD_RPC_URL` |
| Holder scanner | `/api/lick-holder-candidates` live: `throughBlock 128660195`, 42 candidate addresses |
| Repo | `main`; latest feature commit `f43ff9c`, docs refreshed 2026-12-07 |
| Tests | 240 Forge · 61 reputation · 30 indexer · 17 frontend |

If any of the above is wrong, start from §1 (indexer) or §2 (Railway) below. The rest of this document is the
2026-11-28 incident runbook, kept because the failure modes (deleted Envio deployment, Railway edge fallback,
DNS/TLS on `www`) recur. For the full current picture see [`HANDOFF.md`](HANDOFF.md).

**Endpoint rotation is routine.** The Envio Development plan deletes deployments after 30 days, and every push
to `main` creates a new hash. When the hash changes, update all consumers — the checklist is in
[`HANDOFF.md` §7](HANDOFF.md#7-build-test-deploy) — not just one Railway variable.

---

## Incident snapshot — 2026-11-28 (historical)

- `https://lickfun.xyz` and its current DNS target, `f1crfw68.up.railway.app`, both returned Railway's edge fallback (`404 Application not found`, `x-railway-fallback: true`). DNS resolution works. Railway dashboard access is needed to distinguish a missing deployment or service, billing suspension, or incorrect public networking.
- The GraphQL endpoint documented at the time (`…/062fd48/v1/graphql`, since superseded by `6dab24c`) returned HTTP 404 for a real `Token` query. The Envio dashboard is needed to confirm its deployment status. An earlier deployment was deleted under the Development plan; the current [plan rules](https://docs.envio.dev/docs/HyperIndex/hosted-service-deployment.md#development-plan-fair-usage-policy) also cap Development deployments at 30 days.
- `www.lickfun.xyz` uses Namecheap HTTP forwarding to the apex. HTTP forwarded correctly, but HTTPS to `www` did not connect. Fix the apex first, then set up and verify HTTPS on `www` if serving that hostname.
- A read-only call to Monad mainnet (chain 143) confirmed deployed bytecode at the existing Factory. This recovery does not require deploying contracts, signing transactions, or moving funds.

## 1. Start the indexer backfill

In [Envio Cloud](https://envio.dev/app/login), check the existing indexer, account status, and latest deployment first. If it needs to be rebuilt, connect `Lick-fun/lick-fun`, deployment branch `main` (or a reviewed recovery branch for preflight), **Indexer Directory `indexer`**, and **Config File Path `config.yaml`** (relative to that directory). Deploy the reviewed indexer fix; it pins Envio to `3.2.1` and uses the FeeRouter ABI's full `FeeConfigSet` event. Do not change chain `143` or `start_block: 83961211`: the indexer needs historical events to reconstruct data. Start the backfill while checking Railway.

Use the endpoint displayed on the dashboard, preferably the [static production endpoint](https://docs.envio.dev/docs/HyperIndex/hosted-service-features.md) on a paid plan if approved. A Development deployment is temporary. The current frontend fetches GraphQL from the browser without an auth header; use an endpoint intentionally configured for public reads. If it needs to be private, use a server-side proxy rather than shipping a private key to browsers.

A smoke query (run only against the approved public GraphQL endpoint):

```bash
curl --fail-with-body -sS "$GRAPHQL_URL" \
  -H 'Content-Type: application/json' \
  -H 'Origin: https://lickfun.xyz' \
  --data '{"query":"query RecoveryProbe { Token(limit: 1, order_by: { createdAt: desc }) { id createdAt } }"}'
```

Check for real `data` and no `errors`; use the dashboard to verify the indexed block approaches the current Monad head, and check browser access/CORS from the production site too.

For the token Holders rollout, also query `HolderCandidate(where: { tokenAddress: { _eq: "0x0236787a1baaeed46a123fa264a2355eed11d151" } }, limit: 5) { holderAddress }` and check that it returns addresses. The new transfer index needs a backfill from the original start block. Compare LICK’s latest indexed `Trade` against the existing deployment before switching endpoints. If the URL changed, update Railway’s `NEXT_PUBLIC_ENVIO_GRAPHQL_URL` and rebuild. The frontend can use the old schema during this rollout: it reads on-chain balances for known addresses and labels the list incomplete whenever the verified balances do not account for the total supply. The Trades tab covers indexed bonding-curve trades, not post-graduation DEX swaps.

The mainnet founder token has a verified `Transfer` recipient backfill in `frontend/src/lib/server/data/lick-holder-backfill.json`: 236 logs between blocks 83968296 and 127667630, yielding 40 historical recipients. `/api/lick-holder-candidates` reads newer finalized `Transfer` logs in bounded batches and merges them with that backfill. Its incremental progress is cached in memory and restarts from the checked-in snapshot if Railway restarts, so keep the production Envio transfer index synced for durable discovery (and for all other launchpad tokens). Check the route's `throughBlock` if catch-up is delayed. The UI verifies all displayed balances and total supply at one finalized block; it does not treat the recipient snapshot as a list of current balances.

## 2. Restore Railway's frontend and public route

In [Railway](https://railway.com/dashboard), check workspace billing, the production frontend service's deployment history and logs, its GitHub source, and **Settings → Networking**. Reuse the existing service and its Variables if possible. If rebuilding the service, use the shared pnpm workspace at the repository root, Node 22, and **pnpm 9.15.9** (the version Railway actually installs; the Cuer override must live in root `package.json` → `pnpm.overrides`, because pnpm 9 ignores overrides in `pnpm-workspace.yaml`). The following commands are used for the production build (the start script listens on port 3010):

| Setting | Value |
|---|---|
| GitHub source | `Lick-fun/lick-fun`, `main` |
| Root Directory | `/` (repository root) |
| Install | `pnpm --filter lick-fun-frontend... install --frozen-lockfile` |
| Build | `pnpm --filter lick-fun-frontend build` |
| Start | `pnpm --filter lick-fun-frontend start` |
| Public Networking target port | `3010` |

Set Variables **before the build**. Next.js embeds `NEXT_PUBLIC_*` values at build time. The frontend needs `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` to build; it defaults to **testnet** without `NEXT_PUBLIC_CHAIN_ID=143`. Use the existing project ID and RPC configuration, and set `NEXT_PUBLIC_ENVIO_GRAPHQL_URL` to the verified new Envio endpoint. If re-creating Variables, the public mainnet configuration in this checkout is:

```dotenv
NEXT_PUBLIC_CHAIN_ID=143
NEXT_PUBLIC_SITE_URL=https://lickfun.xyz
NEXT_PUBLIC_FACTORY_ADDRESS=0x9845c5625d9f9C48e17956940485aAAAD168aA10
NEXT_PUBLIC_PREDICTION_MARKET_ADDRESS=0xe9200097cA7d7a48D87ce249B671c36ccB406776
NEXT_PUBLIC_FEE_ROUTER_ADDRESS=0x5BBe528936E627d33DE36f10d9DB946089b9E903
NEXT_PUBLIC_GRADUATION_ROUTER_ADDRESS=0xb2Dc164Ac4eCDDA7Ea2D4115bC122463c65460b2
NEXT_PUBLIC_DEX_FACTORY_ADDRESS=0xee3A05b788f375C34cF4d6EC63Ef3872D87b62c8
NEXT_PUBLIC_LICK_ROUTER_ADDRESS=0xD0cC6C69162eb0635A7d423aEb2086F1821cA844
NEXT_PUBLIC_WMON_ADDRESS=0x3bd359C1119dA7Da1D913D1C4D2B7c461115433A
NEXT_PUBLIC_FOUNDER_TOKEN_ADDRESS=0x0236787a1baaeed46a123fa264a2355eed11d151
```

Set `NEXT_PUBLIC_MONAD_RPC` to a browser-appropriate endpoint and `MONAD_RPC_URL` to the existing server-only RPC endpoint. Restore the existing Storj bucket configuration (`STORJ_*` and `NEXT_PUBLIC_STORAGE_BASE_URL`) for persistent token/profile metadata and images. Keep private credentials in the dashboards or a secret manager, not in Git or chat.

Test the deployed frontend on its Railway-provided hostname before changing DNS. Attach `lickfun.xyz` to the healthy frontend service on port `3010`. In Namecheap, use the **CNAME and verification TXT values shown by Railway**; change them only if necessary. Wait for Railway to confirm the domain and issue the certificate. Confirm HTTPS, homepage, Discover, $LICK's page with trades/chart/holders, and a wallet connection on chain 143. Do not use a real trade as a health check. If Envio is still backfilling, make clear that token data can be incomplete and do not mistake an HTTP 200 for full recovery.

Launch-pad checks (expected while $LICK is ungraduated — see [`HANDOFF.md` §3](HANDOFF.md#3-launch-pad-gate-why-only-one-token-shows)):

- the home grid, ticker and Discover mention **only** `0x0236787a1baaeed46a123fa264a2355eed11d151`;
- the notice *“Launches open when $LICK graduates.”* is visible on home and Discover;
- `/create` renders the gate card, not the form;
- `/token/<any other address>` renders “This token isn’t on the platform”;
- `/sitemap.xml` contains only that one `/token/…` URL;
- browser console is clean (WalletConnect analytics errors only appear if a placeholder project id was used at build time).

## 3. Verify background workers separately

The web frontend does not require the graduation/vault keeper (`script/`) or Telegram bot (`telegram-bot/`) to start. Once Envio is caught up, set the keeper's `ENVIO_GRAPHQL_URL` and the bot's `GRAPHQL_URL` to the new endpoint — both code defaults currently point at `6dab24c`, but **confirm the Railway Variables**, which are not redeployed by a frontend build. Check whether the original Railway services are active before restarting or replacing them. The keeper can submit mainnet transactions; do not run a duplicate instance or use a wallet key for frontend recovery. Before resuming it, confirm its existing funded service wallet, RPC, and V3 vault configuration in the Railway dashboard. Check worker logs after any approved change.

While the launch pad is gated, the bot's `ENABLE_OTHER_TOKEN_ALERTS=true` can still post alerts for tokens that are hidden on the site — consider `false` until graduation.
