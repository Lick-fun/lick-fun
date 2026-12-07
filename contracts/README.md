# Contracts — Lickfun.xyz

Foundry project for the Lickfun launchpad. **These contracts are deployed and live on Monad mainnet
(chain 143); do not redeploy casually.** Addresses are in the root [`README.md`](../README.md) and
[`HANDOFF.md`](../HANDOFF.md).

## Layout

| Path | What |
|---|---|
| `src/Factory.sol` | Creates tokens + bonding curves, registers token metadata |
| `src/BondingCurve.sol` | CPMM curve, 2% fee, anti-sniping, graduates at 100,000 MON |
| `src/FeeRouter.sol` | Routes the creator share to buyback/LP/creator/gift splits |
| `src/GraduationRouter.sol` | Migrates liquidity to a LickPair at graduation, burns LP to `0xdead` |
| `src/LickFactory.sol`, `src/LickPair.sol`, `src/LickRouter.sol` | V2-style DEX, 0.25% LP-only fee |
| `src/VaultBuybackBurnV3.sol`, `src/VaultLPSupportV3.sol` | Active vaults; `reconcileUntracked()` self-heals legacy raw-send fees |
| `src/PredictionMarket.sol` | Parimutuel yes/no markets on graduation |
| `src/IdleLaunchpad.sol` | Idle-launchpad helper |
| `script/` | `DeployMainnet.s.sol`, `DeployVaultsV3.s.sol`, `ReconcileVaults.s.sol` |
| `test/` | 21 files, 240 tests (unit, fuzz, audit regressions, vault tests) |

Historical vaults (V1/V2) remain in the tree and in `indexer/config.yaml` only so their events stay indexed.

## Build & test

```bash
forge build
forge test            # 240 tests
forge test --match-path 'test/VaultBuybackBurnV3.t.sol' -vvv
```

## Audit reports

- `AUDIT_MAINNET.md` — 4th pass, mainnet deployment (29 findings, all fixed)
- `AUDIT_PREAUDIT.md` — pre-audit review (H-01 led to the V3 self-healing vaults)
- `AUDIT_VAULTS_V2.md` — vault-specific review (176 tests at the time)

Reports are dated snapshots of the audit; test counts in them are historical.
