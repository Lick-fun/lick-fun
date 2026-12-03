export const INTERVALS = [
  ["30S", "30s", 30], ["1", "1m", 60], ["5", "5m", 300], ["15", "15m", 900],
  ["60", "1h", 3_600], ["240", "4h", 14_400], ["1D", "1d", 86_400], ["1W", "1w", 604_800],
  ["1M", "1mo", null],
] as const;

export type ChartResolution = (typeof INTERVALS)[number][0];
export type Quote = "MON" | "USD";
export type Metric = "price" | "fdv";
export const ACTIVITY_WINDOWS = [["30m", 1_800], ["1h", 3_600], ["4h", 14_400], ["24h", 86_400]] as const;
export const CHART_TRADE_LIMIT = 1_000;

// All LickToken launches mint one billion tokens. This is fully diluted
// valuation, not circulating market cap (the curve holds unsold supply).
export const FULL_SUPPLY = 1_000_000_000;

export interface ChartTrade {
  id: string;
  trader: string;
  isBuy: boolean;
  amountIn: bigint;
  amountOut: bigint;
  blockNumber: number;
  blockTimestamp: bigint;
}

export interface OHLCBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  buyVolume: number;
  sellVolume: number;
}

const logIndex = (id: string) => Number(/-(\d+)$/.exec(id)?.[1] ?? 0);
const volumeWei = (trade: ChartTrade) => trade.isBuy ? trade.amountIn : trade.amountOut;

export function prepareTrades(trades: ChartTrade[]) {
  const unique = new Map<string, ChartTrade>();
  for (const trade of trades) {
    if (trade.amountIn > 0n && trade.amountOut > 0n && trade.blockTimestamp > 0n) {
      unique.set(trade.id.toLowerCase(), trade);
    }
  }
  return [...unique.values()].sort((a, b) =>
    Number(a.blockTimestamp - b.blockTimestamp) || Number(a.blockNumber) - Number(b.blockNumber) ||
    logIndex(a.id) - logIndex(b.id) || a.id.localeCompare(b.id)
  );
}

function intervalSeconds(resolution: Exclude<ChartResolution, "1M">) {
  return INTERVALS.find(([id]) => id === resolution)?.[2] ?? 300;
}

function candleOpen(timestamp: number, resolution: ChartResolution) {
  if (resolution === "1M") {
    const date = new Date(timestamp * 1_000);
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) / 1_000;
  }
  const seconds = intervalSeconds(resolution);
  const offset = resolution === "1W" ? 4 * 86_400 : 0; // Monday UTC
  return Math.floor((timestamp - offset) / seconds) * seconds + offset;
}

function nextCandleOpen(timestamp: number, resolution: ChartResolution) {
  if (resolution === "1M") {
    const date = new Date(timestamp * 1_000);
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1) / 1_000;
  }
  return timestamp + intervalSeconds(resolution);
}

export function buildBars(trades: ChartTrade[], resolution: ChartResolution): OHLCBar[] {
  const bars: OHLCBar[] = [];
  for (const trade of trades) {
    const time = candleOpen(Number(trade.blockTimestamp), resolution);
    const price = Number(volumeWei(trade)) / Number(trade.isBuy ? trade.amountOut : trade.amountIn);
    const volume = Number(volumeWei(trade)) / 1e18;
    if (!(Number.isFinite(time) && Number.isFinite(price) && price > 0 && Number.isFinite(volume))) continue;
    const bar = bars.at(-1);
    if (bar?.time === time) {
      bar.high = Math.max(bar.high, price);
      bar.low = Math.min(bar.low, price);
      bar.close = price;
      if (trade.isBuy) bar.buyVolume += volume;
      else bar.sellVolume += volume;
    } else {
      bars.push({ time, open: price, high: price, low: price, close: price,
        buyVolume: trade.isBuy ? volume : 0, sellVolume: trade.isBuy ? 0 : volume });
    }
  }
  return bars;
}

/** UTC time on every bar. A blank slot marks an idle stretch; don't invent trades or expand weeks into thousands of slots. */
export function chartSlots(bars: OHLCBar[], resolution: ChartResolution) {
  return bars.flatMap((bar, i) => {
    if (!i) return [bar];
    const next = nextCandleOpen(bars[i - 1].time, resolution);
    return bar.time > next ? [{ time: next }, bar] : [bar];
  });
}

export function movingAverage(bars: OHLCBar[], period: number) {
  let sum = 0;
  return bars.flatMap((bar, i) => {
    sum += bar.close;
    if (i >= period) sum -= bars[i - period].close;
    return i >= period - 1 ? [{ time: bar.time, value: sum / period }] : [];
  });
}

export function activityStats(trades: ChartTrade[], from: number, through: number) {
  const buyers = new Set<string>();
  const sellers = new Set<string>();
  let buys = 0, sells = 0, buyWei = 0n, sellWei = 0n;
  for (const trade of trades) {
    const time = Number(trade.blockTimestamp);
    if (time < from || time > through) continue;
    if (trade.isBuy) { buys++; buyWei += volumeWei(trade); buyers.add(trade.trader.toLowerCase()); }
    else { sells++; sellWei += volumeWei(trade); sellers.add(trade.trader.toLowerCase()); }
  }
  return { buys, sells, txns: buys + sells, buyVol: Number(buyWei) / 1e18, sellVol: Number(sellWei) / 1e18,
    volume: Number(buyWei + sellWei) / 1e18, buyers: buyers.size, sellers: sellers.size,
    makers: new Set([...buyers, ...sellers]).size };
}

export function displayMultiplier(metric: Metric, quote: Quote, monUsd?: number) {
  return (metric === "fdv" ? FULL_SUPPLY : 1) * (quote === "USD" && validUsd(monUsd) ? monUsd : 1);
}

export function validUsd(value?: number): value is number {
  return value !== undefined && Number.isFinite(value) && value > 0;
}

/** Axis/legend values share a formatter; don't round small positive prices to zero. */
export function formatValue(n: number, digits = 5): string {
  if (!Number.isFinite(n)) return "—";
  if (!n) return "0";
  const abs = Math.abs(n);
  const suffix = ([[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]] as const).find(([base]) => abs >= base);
  if (suffix) return `${Number((n / suffix[0]).toPrecision(digits))}${suffix[1]}`;
  if (abs < 1e-5) return n.toExponential(digits - 1).replace(/\.?0+e/, "e");
  return String(Number(n.toPrecision(digits)));
}

export function formatQuote(value: number, quote: Quote, digits?: number) {
  const text = formatValue(value, digits);
  return quote === "USD" && text !== "—" ? (value < 0 ? `−$${text.slice(1)}` : `$${text}`) : text;
}

export function formatTicks(values: number[], quote: Quote) {
  // Increase precision only when adjacent ticks would look identical.
  for (const digits of [4, 6, 8, 10, 13, 16]) {
    const labels = values.map((value) => formatQuote(value, quote, digits));
    if (new Set(labels).size === new Set(values).size || digits === 16) return labels;
  }
  return [];
}
