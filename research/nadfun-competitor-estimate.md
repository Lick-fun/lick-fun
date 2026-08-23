# Lick.fun — 5-Year Revenue Projection & Competitor Benchmark (nad.fun)

**Prepared:** 2026-07-06 (revised with live research data)
**Status:** Projection for planning/pitch purposes, built on verified current data + forward-looking assumptions clearly labeled as such.

---

## 1. Verified Data on nad.fun (as of July 2026)

Sourced live via DeFiLlama, Gate.com, Backpack Learn, and Crypto-Fundraising.info. Unlike the initial draft of this document, these are **real, sourced figures** — not a guess.

| Metric | Value | Source |
|---|---|---|
| Annualized Fees (total, all take) | **$2.11M/yr** | [DeFiLlama: Nad.fun](https://defillama.com/protocol/nad.fun) |
| **Annualized Revenue** (protocol's own net take) | **$1.53M/yr** | DeFiLlama |
| Cumulative Revenue since mainnet launch (~8 months) | $936,306 | DeFiLlama |
| Cumulative Fees since launch | $1.29M | DeFiLlama |
| DEX Volume (30-day) | $2.58M | DeFiLlama |
| DEX Volume (7-day) | $298,463 | DeFiLlama |
| Cumulative DEX Volume (since Nov 24, 2025 launch) | $70.11M | DeFiLlama |
| TVL | $106,700 | DeFiLlama |
| Total Raised (Seed, Nov 2025) | $1.1M | Investors: Neoclassic Capital |
| Bonding-curve fee | 1% flat taker fee on buys/sells + 1% graduation fee (in MON) | [Backpack Learn](https://learn.backpack.exchange/articles/what-is-nad-fun-monad), [Gate.com](https://www.gate.com/news/detail/16450473) |
| Post-graduation fee model | Standard DEX trading fees on Capricorn CLMM, split across Creator Fees / LP Fees / Foundation (protocol) Fees — **100% of graduated LP fees are redirected back to the ecosystem/projects**, not kept as platform revenue in the traditional sense | Gate.com |
| Launch date | Live on Monad mainnet since **Nov 24, 2025** | Startup Fortune, DeFiLlama |

### ⚠️ Correction to the original $5M/yr assumption

The user's original estimate that nad.fun makes "$5 million a year" **overstates actual current revenue by ~3.3x**. The real, DeFiLlama-verified annualized figures are:
- **Revenue (protocol's own take): ~$1.53M/yr** ← the correct benchmark for "how much nad.fun makes"
- **Total fees collected (before splits to creators/LPs): ~$2.11M/yr**

Also notable: the 30-day DEX volume run-rate ($2.58M/mo → ~$31M/yr annualized) is meaningfully lower than the cumulative volume since launch annualized (~$70.11M / 8 months × 12 ≈ $105M/yr), suggesting **volume has cooled from initial launch hype** — a common pattern for bonding-curve launchpads. This is an important realism check: competitor revenue is not static or guaranteed to keep climbing.

---

## 2. Lick.fun's Own Fee Economics (for comparison)

| Parameter | Value | Source |
|---|---|---|
| Bonding-curve fee | 2% total (1% protocol + 1% creator) | `contracts/src/BondingCurve.sol` — `PROTOCOL_FEE_BPS = 100` |
| Lick.fun's own protocol cut | 1% of bonding-curve volume | Same |
| Post-graduation DEX fee | 0.25%, LP-only (not protocol revenue) | `README.md` |
| Graduation threshold | 100,000 MON per token | `README.md` |

This mirrors nad.fun's structure closely (1% taker fee + graduation fee model) — the two platforms are genuinely comparable, which supports using nad.fun as the benchmark.

---

## 3. Forward-Looking Market Assumption (Years 1–5)

nad.fun currently represents close to the entire Monad meme-launchpad market as the dominant incumbent (~$1.53M/yr revenue). The Monad ecosystem itself is growing quickly — TVL crossed **$355M within its first 5 months** (Startup Fortune, verified), with continued DeFi integrations (Aave V3 crossed $100M on Monad in July 2026 per CoinMarketCap). 

Assuming the total addressable "Monad launchpad revenue pool" (nad.fun + Lick.fun + any future competitors) grows alongside the broader ecosystem — roughly 50–65%/yr, a reasonable but *unverified, illustrative* compounding assumption — the total market size could look like:

| Year | Total Monad Launchpad Market Revenue (assumption) |
|---|---|
| 1 (now) | $1.53M *(verified nad.fun current run-rate)* |
| 2 | $2.5M |
| 3 | $4.0M |
| 4 | $6.0M |
| 5 | $9.0M |

**This growth curve is a projection, not a guarantee** — it assumes Monad's DeFi/launchpad activity keeps expanding at a pace comparable to its first-5-months trajectory, which is optimistic to sustain for 5 straight years.

---

## 4. Three Scenarios: Lick.fun's Share of the Total Market

| Year | Conservative (share) | Base (share) | Optimistic (share) |
|---|---|---|---|
| 1 | 1% | 3% | 8% |
| 2 | 2% | 8% | 18% |
| 3 | 3% | 15% | 30% |
| 4 | 4% | 22% | 40% |
| 5 | 5% | 30% | 50% |

### Lick.fun Protocol Revenue ($/yr)

| Year | Conservative | Base | Optimistic |
|---|---|---|---|
| 1 | $15,300 | $45,900 | $122,400 |
| 2 | $50,000 | $200,000 | $450,000 |
| 3 | $120,000 | $600,000 | $1,200,000 |
| 4 | $240,000 | $1,320,000 | $2,400,000 |
| 5 | $450,000 | $2,700,000 | $4,500,000 |
| **5-yr cumulative** | **$875,300** | **$4,865,900** | **$8,672,400** |

---

## 5. What This Means for a 5% Revenue Share + 5% Equity Investment

Offer: **$2,000 for 5% of gross protocol revenue (paid quarterly) + 5% equity.**

### 5% Gross Revenue Share — Annual Payout

| Year | Conservative | Base | Optimistic |
|---|---|---|---|
| 1 | $765 | $2,295 | $6,120 |
| 2 | $2,500 | $10,000 | $22,500 |
| 3 | $6,000 | $30,000 | $60,000 |
| 4 | $12,000 | $66,000 | $120,000 |
| 5 | $22,500 | $135,000 | $225,000 |
| **5-yr cumulative** | **$43,765** | **$243,295** | **$433,620** |

### Return Multiple on $2,000 (revenue share alone)

| Scenario | 5-yr Revenue Share | Multiple |
|---|---|---|
| Conservative | $43,765 | ~22x |
| Base | $243,295 | ~122x |
| Optimistic | $433,620 | ~217x |

### Plus 5% Equity Value (illustrative — 5x Year-5-revenue multiple)

| Scenario | Year 5 Revenue | Implied Business Value | 5% Equity Value |
|---|---|---|---|
| Conservative | $450,000 | $2,250,000 | $112,500 |
| Base | $2,700,000 | $13,500,000 | $675,000 |
| Optimistic | $4,500,000 | $22,500,000 | $1,125,000 |

### Combined Total Value to Friend (5-yr)

| Scenario | Revenue Share | Equity Value | **Total** | Multiple on $2,000 |
|---|---|---|---|---|
| Conservative | $43,765 | $112,500 | **~$156,265** | ~78x |
| Base | $243,295 | $675,000 | **~$918,295** | ~459x |
| Optimistic | $433,620 | $1,125,000 | **~$1,558,620** | ~779x |

---

## 6. Caveats & Realism Check

- **nad.fun's own volume has already cooled** from its post-launch peak (30d run-rate vs. cumulative-since-launch run-rate) — this is normal for launchpads but means the "total market" assumption above is optimistic if it doesn't account for the same cooling pattern hitting the whole category.
- **Market-growth assumption (Section 3) is illustrative, not sourced** — it extrapolates from Monad's early TVL growth, which is unlikely to compound at the same rate for 5 years straight.
- **Equity valuation multiple (5x revenue) is a placeholder heuristic**, not a real valuation — actual value depends on funding rounds, acquisition interest, or a formal cap table.
- **Nad.fun redirects 100% of post-graduation LP fees back to projects/ecosystem** rather than keeping it as platform profit — worth studying as a potential model, since it may explain why their bonding-curve "Revenue" figure is the more relevant comparison point (rather than the larger "Fees" figure).
- **This is a two-horse (at least) market on a very young chain** (Monad mainnet is under 8 months old as of writing) — both upside and downside risk are higher than in a mature market.
- Recommend re-checking [DeFiLlama's nad.fun page](https://defillama.com/protocol/nad.fun) periodically, since these are live, moving figures.

---

## 7. Quick Reference Summary (for the letter)

| Metric | Conservative | Base | Optimistic |
|---|---|---|---|
| 5-yr cumulative protocol revenue | $875K | $4.87M | $8.67M |
| Friend's 5% revenue share (5-yr total) | $43,765 | $243,295 | $433,620 |
| Friend's 5% equity value (Yr 5) | $112,500 | $675,000 | $1,125,000 |
| **Total value to friend (5-yr)** | **~$156K** | **~$918K** | **~$1.56M** |
| Return multiple on $2,000 | ~78x | ~459x | ~779x |

**Benchmark used:** nad.fun's real, DeFiLlama-verified annualized revenue of **$1.53M/yr** (not the earlier unverified $5M/yr estimate).
