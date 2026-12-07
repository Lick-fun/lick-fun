# Lickfun.xyz

A meme lake on liquidity fun. Social-first token launchpad on Monad with earned creator reputation.

---

## What is Lickfun.xyz?

Lickfun.xyz is a token launchpad where your on-chain behavior is your content. No open posting feed. No
shilling. Creators build a portable reputation score from their actual track record — graduation rates, trader
diversity, cumulative volume — and that score reflects real platform history.

Tokens launch on a bonding curve, graduate to a built-in V2-style DEX at 100,000 MON, and LP tokens are burned
to `0xdead` at graduation — permanent liquidity, zero rug risk.

---

## Current Stage: Live on Mainnet — launch pad gated

**Since 2026-12-07 the platform lists only the founder token, `$LICK`.** It is at **29.0%** of its 100,000 MON
graduation threshold. The moment it graduates, the launch pad opens and anyone can create a token; until then
`/create` and every listing surface say *“Launches open when $LICK graduates.”* Tokens created before the pad
opens stay hidden permanently.

| What's done | Status |
|---|---|
| Solidity contracts (4 audit passes, 240 tests) | done |
| Envio HyperIndex v3 indexer (live GraphQL, `HolderCandidate` + `Trade` entities) | done |
| Off-chain reputation engine (9-factor sigmoid, 61 tests) | done |
| FeeRouter custom fee splits (buyback & burn / LP support / creator / gift) | done |
| LP burned to 0xdead at graduation | done |
| **V3 self-healing vaults** — autonomous buyback-and-burn + LP support via `reconcileUntracked()` | done |
| Frontend (Next.js 15, wagmi, RainbowKit, Figma design tokens) | done |
| USD market cap + MON/USD via cached CoinGecko proxy | done |
| Founder token launch + pinned banner | done |
| Profile custom name/avatar/socials (wallet-signed, Storj-backed) | done |
| Ticker + Discover + Markets with live indexer data | done |
| nad.fun-style trading chart (candles default, PRICE USD/MON/FDV, timeframe stats) | done |
| **Holders** — every ERC-20 `Transfer` recipient, balances verified against on-chain supply | done |
| **Trade history** — keyset-paginated, explorer-linked | done |
| **Launch pad gate** — founder token only until graduation | done |
| **Mainnet launch** | ✅ **LIVE** (2026-06-27, chain 143) |

---

## Tech Stack

| Layer | Tech |
|---|---|
| Chain | Monad mainnet (chain 143) |
| Contracts | Solidity 0.8.27, Foundry, OpenZeppelin |
| Indexer | Envio HyperIndex v3 — hosted, `https://indexer.dev.hyperindex.xyz/6dab24c/v1/graphql` |
| Server RPC | Goldsky Edge (large `eth_getLogs` split server-side) |
| Frontend | Next.js 15.5 (App Router), wagmi, RainbowKit, Tailwind CSS, Lightweight Charts |
| Metadata/images | Storj S3-compatible storage (wallet-signed writes) |
| Reputation | Off-chain TypeScript engine; Merkle anchoring on-chain is Stage 6 (not yet wired) |

---

## Mainnet contracts (chain 143)

| Contract | Address |
|---|---|
| Factory | `0x9845c5625d9f9C48e17956940485aAAAD168aA10` |
| FeeRouter | `0x5BBe528936E627d33DE36f10d9DB946089b9E903` |
| GraduationRouter | `0xb2Dc164Ac4eCDDA7Ea2D4115bC122463c65460b2` |
| PredictionMarket | `0xe9200097cA7d7a48D87ce249B671c36ccB406776` |
| LickFactory (DEX) | `0xee3A05b788f375C34cF4d6EC63Ef3872D87b62c8` |
| LickRouter | `0xD0cC6C69162eb0635A7d423aEb2086F1821cA844` |
| VaultBuybackBurnV3 (active) | `0x207A8a491adf466803F8A71a5C50F3e27bfD1A76` |
| VaultLPSupportV3 (active) | `0xddF07c837a679D8387B843C0D48AF53218684297` |
| Treasury (Safe multisig) | `0x9F3fDE2C42BA3B00110fC4dc3365782dFE2743fA` |

Founder token: **$LICK** `0x0236787a1baaeed46a123fa264a2355eed11d151`

---

## Repo

[github.com/Lick-fun/lick-fun](https://github.com/Lick-fun/lick-fun)

240 Forge tests · 61 reputation tests · 30 indexer tests · 17 frontend tests · All green

Start with [`HANDOFF.md`](HANDOFF.md) for the exact current state and open work.

---

Built for Monad. Reputation over hype.
