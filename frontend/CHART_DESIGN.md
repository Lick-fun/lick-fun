# Token chart: design and data contract

## Reference and research

- [Nad.fun token page](https://nad.fun/tokens/0x350035555E10d9AfAF1566AaebfCeD5BA6C27777): keep the USD price, MON price and FDV above the chart, and let users select 30m/1h/4h/24h activity independently of candle size. Use the hierarchy, not a copy of the product or its trading terminal.
- [TradingView Lightweight Charts price scale](https://tradingview.github.io/lightweight-charts/docs/price-scale) and [time scale](https://tradingview.github.io/lightweight-charts/docs/time-scale): use the installed library's measured axes, series-native latest price, pan, zoom, and UTC timestamps. Avoid guessing the width of the price axis or writing a separate wheel handler.
- [ChartMimic](https://arxiv.org/abs/2406.09961) evaluates rendered charts and low-level chart elements separately: a chart can resemble its reference without faithfully encoding the data. It benchmarks chart-to-code, not real-time trading UIs. For this UI, the practical consequence is to test trade ordering, units and formatting separately from the DOM, then exercise toggles and check the *canvas axis labels* in a browser rather than relying on a screenshot or button state.

## What the chart means

- Each candle represents real indexed executions. Buys use MON in / tokens out, and sells use MON out / tokens in. Latest indexed execution is not a live executable quote. A single execution produces a flat candle without invented highs and lows. Input is deduplicated and sorted by timestamp, block, and numeric log index before aggregation.
- Price vs FDV and MON vs USD are independent. FDV uses total minted supply (one billion); it isn't circulating market cap. All USD values are an estimate at the **latest** MON/USD rate, not a historical FX backfill. With no quote, show MON rather than relabeling it as USD.
- Internally, the canvas uses one consistently scaled MON series to maintain useful tick spacing and preserve the viewport when units change. Axis ticks, crosshair prices and last-price labels use the selected formatter. Each visible primary series owns its own last-price line. The separate volume layer represents traded MON notional and displays an equivalent USD value in the legend when applicable; histogram colours indicate candle direction, not the dominant trade side.
- Real UTC bucket starts are used (Monday for weekly, calendar starts for monthly). Long idle periods are compressed into one empty slot, not populated with invented candles. SMA 9 averages the last nine candles that actually traded. The chart is a view of the latest 1,000 indexed trades, not guaranteed all-time history, and flags potentially partial activity windows when it hits that cap. Envio currently does not index post-graduation DEX swaps as `Trade` entities; the chart identifies that coverage gap instead of silently treating the last curve trade as DEX data.

## Verification

For Railway’s workspace build, run `pnpm --filter lick-fun-frontend... install --frozen-lockfile` from the repository root before `pnpm --filter lick-fun-frontend build`. The RainbowKit → Cuer override lives in root `package.json` because pnpm 9.15.9 does not read that setting from `pnpm-workspace.yaml`. Include the root `package.json`, `pnpm-lock.yaml`, and `pnpm-workspace.yaml` in the frontend service’s watch paths so workspace fixes trigger a deploy.

Run pure-data regression tests with Node.js 22.18+:

```sh
cd frontend
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/tradeChart.test.mjs
```

For a browser smoke test, use a token page with trades. On desktop and at ~375px: confirm multiple distinct right-axis prices for Price/MON, Price/USD, FDV/MON and FDV/USD (including a sub-cent token); switch candles/bars/line and check the last-price line; test interval changes, crosshair, pan/zoom, Log, SMA, Volume, Fit and fullscreen; verify changing an activity window doesn't change candle size. Repeat with a missing FX response and check that the axis falls back to MON and USD is disabled. Test empty/error and one-trade data as well as a normally populated chart.
