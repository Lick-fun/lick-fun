"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BarChart2, CandlestickChart, Maximize2, Minimize2, TrendingUp } from "lucide-react";
import {
  BarSeries, CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries, LineStyle,
  PriceScaleMode, createChart, type MouseEventParams, type PriceFormatCustom, type Time, type UTCTimestamp,
} from "lightweight-charts";
import { cn } from "@/lib/utils";
import {
  ACTIVITY_WINDOWS, CHART_TRADE_LIMIT, FULL_SUPPLY, INTERVALS, activityStats, chartSlots,
  displayMultiplier, formatQuote, formatTicks, formatValue, movingAverage, validUsd,
  type ChartResolution, type ChartTrade, type Metric, type OHLCBar, type Quote,
} from "@/lib/chart/tradeChart";

const UP = "#38c9a3";
const DOWN = "#ff7287";
const BG = "#13121a";
const GRID = "#25232f";
const AXIS = "#aaa8b8";
const CLEAN_SERIES = { priceLineVisible: false, lastValueVisible: false };
const TICK = 0.000001;
const utc = (time: number) => time as UTCTimestamp;
const UTC_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
});
const timeLabel = (time: number) => `${UTC_TIME.format(time * 1000)} UTC`;
const hasOHLC = (slot: { time: number }): slot is OHLCBar => "close" in slot;

type ChartStyle = "candles" | "bars" | "line";
type WindowLabel = (typeof ACTIVITY_WINDOWS)[number][0];

interface Props {
  bars: OHLCBar[];
  trades: ChartTrade[];
  limited: boolean;
  resolution: ChartResolution;
  setResolution: (r: ChartResolution) => void;
  isLoading: boolean;
  isError: boolean;
  isRefetchError: boolean;
  onRetry: () => void;
  tokenSymbol: string;
  monUsdPrice?: number;
  graduated?: boolean;
}

function createTradeChart(container: HTMLElement) {
  const chart = createChart(container, {
    autoSize: true,
    layout: { background: { type: ColorType.Solid, color: BG }, textColor: AXIS, fontSize: 11, attributionLogo: true },
    grid: { vertLines: { color: GRID }, horzLines: { color: GRID } },
    rightPriceScale: { visible: true, minimumWidth: 86, ticksVisible: true, borderColor: GRID,
      scaleMargins: { top: 0.12, bottom: 0.24 }, ensureEdgeTickMarksVisible: true },
    timeScale: { borderColor: GRID, timeVisible: true, secondsVisible: false, rightOffset: 3,
      minBarSpacing: 2, maxBarSpacing: 46, shiftVisibleRangeOnNewBar: true },
    localization: { locale: "en-US", timeFormatter: (time: Time) => typeof time === "number" ? timeLabel(time) : "" },
    crosshair: { mode: CrosshairMode.Normal,
      vertLine: { color: AXIS, style: LineStyle.Dashed, labelBackgroundColor: GRID },
      horzLine: { color: AXIS, style: LineStyle.Dashed, labelBackgroundColor: GRID } },
    handleScroll: { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
    handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: { price: true, time: true }, axisDoubleClickReset: true },
  });
  const primary = { priceScaleId: "right", priceLineVisible: true, lastValueVisible: true, priceLineStyle: LineStyle.Dashed };
  const candles = chart.addSeries(CandlestickSeries, { ...primary, upColor: UP, downColor: DOWN,
    borderUpColor: UP, borderDownColor: DOWN, wickUpColor: UP, wickDownColor: DOWN });
  const bars = chart.addSeries(BarSeries, { ...primary, upColor: UP, downColor: DOWN, visible: false });
  const line = chart.addSeries(LineSeries, { ...primary, color: UP, lineWidth: 2, visible: false, pointMarkersVisible: true, pointMarkersRadius: 2 });
  const sma = chart.addSeries(LineSeries, { ...CLEAN_SERIES, priceScaleId: "right", color: "#f4b95d", lineWidth: 1,
    visible: false, crosshairMarkerVisible: false });
  const volume = chart.addSeries(HistogramSeries, { ...CLEAN_SERIES, priceScaleId: "volume", priceFormat: { type: "volume" } });
  volume.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
  return { chart, candles, bars, line, sma, volume };
}

function Toggle({ selected, children, label, onClick, disabled = false }:
  { selected: boolean; children: ReactNode; label?: string; onClick: () => void; disabled?: boolean }) {
  return <button type="button" aria-pressed={selected} aria-label={label} title={label} onClick={onClick} disabled={disabled}
    className="inline-flex min-h-8 items-center justify-center rounded px-2 text-xs font-medium text-[#bbb9ca] hover:bg-white/10 hover:text-white aria-pressed:bg-[#283142] aria-pressed:text-white disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#79e6cd]">
    {children}
  </button>;
}

export function PriceChart({ bars, trades, limited, resolution, setResolution, isLoading, isError,
  isRefetchError, onRetry, tokenSymbol, monUsdPrice, graduated }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const wrapper = useRef<HTMLElement>(null);
  const expand = useRef<HTMLButtonElement>(null);
  const instance = useRef<ReturnType<typeof createTradeChart> | null>(null);
  const initialized = useRef(false);
  const previousResolution = useRef<ChartResolution | null>(null);
  const [style, setStyle] = useState<ChartStyle>("candles");
  const [metric, setMetric] = useState<Metric>("price");
  const [requestedQuote, setQuote] = useState<Quote>("USD");
  const [log, setLog] = useState(false);
  const [smaOn, setSma] = useState(false);
  const [volumeOn, setVolume] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [hoveredTime, setHoveredTime] = useState<number | null>(null);
  const [windowLabel, setWindowLabel] = useState<WindowLabel>("24h");
  const [clock, setClock] = useState(() => Math.floor(Date.now() / 1000));
  const usdAvailable = validUsd(monUsdPrice);
  const quote = usdAvailable ? requestedQuote : "MON";
  const multiplier = displayMultiplier(metric, quote, monUsdPrice);
  const format = (n: number) => formatQuote(n * multiplier, quote);
  const byTime = useMemo(() => new Map(bars.map((bar) => [bar.time, bar])), [bars]);
  const last = bars.at(-1);
  const hovered = hoveredTime === null ? undefined : byTime.get(hoveredTime);
  const current = hovered ?? last;
  const interval = INTERVALS.find(([id]) => id === resolution)?.[1] ?? resolution;
  const from = clock - (ACTIVITY_WINDOWS.find(([label]) => label === windowLabel)?.[1] ?? 86_400);
  const stats = useMemo(() => activityStats(trades, from, clock), [trades, from, clock]);
  const volumeText = (amount: number) => quote === "USD" && validUsd(monUsdPrice)
    ? formatQuote(amount * monUsdPrice, "USD") : `${formatValue(amount)} MON`;
  const partialStats = limited && Number(trades[0]?.blockTimestamp) >= from;
  const smaAvailable = bars.length >= 9;

  useEffect(() => {
    if (!host.current) return;
    const api = createTradeChart(host.current);
    instance.current = api;
    const onCrosshair = ({ time, point }: MouseEventParams) => setHoveredTime(point && typeof time === "number" ? time : null);
    api.chart.subscribeCrosshairMove(onCrosshair);
    return () => {
      api.chart.unsubscribeCrosshairMove(onCrosshair);
      api.chart.remove();
      instance.current = null;
      initialized.current = false;
      previousResolution.current = null;
    };
  }, []);

  // Keep geometry in scaled MON for every mode. USD/FDV changes formatting,
  // not data or viewport. Scaling the internal units also keeps microprices
  // away from the library's tiny-number tick/rounding thresholds.
  useEffect(() => {
    const api = instance.current;
    if (!api) return;
    const factor = multiplier / FULL_SUPPLY;
    const priceFormat: PriceFormatCustom = { type: "custom", minMove: TICK,
      formatter: (value) => formatQuote(value * factor, quote, 7),
      tickmarksFormatter: (values) => formatTicks(values.map((value) => value * factor), quote) };
    for (const series of [api.candles, api.bars, api.line, api.sma]) series.applyOptions({ priceFormat });
  }, [multiplier, quote]);

  useEffect(() => {
    const api = instance.current;
    if (!api) return;
    const slots = chartSlots(bars, resolution);
    const ohlc = slots.map((slot) => {
      const time = utc(slot.time);
      return hasOHLC(slot) ? { time, open: slot.open * FULL_SUPPLY, high: slot.high * FULL_SUPPLY,
        low: slot.low * FULL_SUPPLY, close: slot.close * FULL_SUPPLY } : { time };
    });
    api.candles.setData(ohlc);
    api.bars.setData(ohlc);
    api.line.setData(slots.map((slot) => hasOHLC(slot) ? { time: utc(slot.time), value: slot.close * FULL_SUPPLY } : { time: utc(slot.time) }));
    const averages = new Map(movingAverage(bars, 9).map(({ time, value }) => [time, value]));
    api.sma.setData(slots.map(({ time }) => {
      const value = averages.get(time);
      return value === undefined ? { time: utc(time) } : { time: utc(time), value: value * FULL_SUPPLY };
    }));
    api.volume.setData(bars.map((bar) => ({ time: utc(bar.time), value: bar.buyVolume + bar.sellVolume,
      color: bar.close >= bar.open ? "#38c9a366" : "#ff728766" })));
    api.chart.timeScale().applyOptions({ secondsVisible: resolution === "30S" });
    if (bars.length && (!initialized.current || previousResolution.current !== resolution)) {
      const end = slots.length - 1;
      api.chart.timeScale().setVisibleLogicalRange({ from: Math.max(-2, end - 85), to: end + 3 });
      api.chart.priceScale("right").setAutoScale(true);
      initialized.current = true;
      previousResolution.current = resolution;
      api.chart.clearCrosshairPosition();
      setHoveredTime(null);
    }
  }, [bars, resolution]);

  useEffect(() => {
    const api = instance.current;
    api?.candles.applyOptions({ visible: style === "candles" });
    api?.bars.applyOptions({ visible: style === "bars" });
    api?.line.applyOptions({ visible: style === "line" });
    api?.sma.applyOptions({ visible: smaOn && smaAvailable });
    api?.volume.applyOptions({ visible: volumeOn });
    api?.chart.priceScale("right").applyOptions({ scaleMargins: { top: 0.12, bottom: volumeOn ? 0.24 : 0.12 } });
  }, [style, smaOn, smaAvailable, volumeOn]);

  useEffect(() => {
    instance.current?.chart.priceScale("right").applyOptions({ mode: log ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal, autoScale: true });
  }, [log]);

  useEffect(() => {
    const id = window.setInterval(() => setClock(Math.floor(Date.now() / 1000)), 15_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onFullscreen = () => {
      setExpanded(document.fullscreenElement === wrapper.current);
    };
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => document.removeEventListener("fullscreenchange", onFullscreen);
  }, []);

  useEffect(() => {
    if (!expanded || document.fullscreenElement === wrapper.current) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onEscape = (event: KeyboardEvent) => { if (event.key === "Escape") { setExpanded(false); expand.current?.focus(); } };
    document.addEventListener("keydown", onEscape);
    return () => { document.body.style.overflow = overflow; document.removeEventListener("keydown", onEscape); };
  }, [expanded]);

  async function toggleFullscreen() {
    if (document.fullscreenElement === wrapper.current) await document.exitFullscreen();
    else if (expanded) setExpanded(false);
    else if (wrapper.current?.requestFullscreen) {
      try { await wrapper.current.requestFullscreen(); } catch { setExpanded(true); }
    } else setExpanded(true);
  }

  function fitChart() {
    const chart = instance.current?.chart;
    chart?.timeScale().fitContent();
    chart?.priceScale("right").setAutoScale(true);
  }

  const summary = [
    ["Price · USD", last && usdAvailable ? formatQuote(last.close * monUsdPrice, "USD") : "—"],
    ["Price · MON", last ? `${formatValue(last.close)} MON` : "—"],
    [`FDV · ${quote}`, last ? `${formatQuote(last.close * displayMultiplier("fdv", quote, monUsdPrice), quote)}${quote === "MON" ? " MON" : ""}` : "—"],
  ];
  const activity = [["Trades", stats.txns], ["Buys", stats.buys], ["Sells", stats.sells],
    ["Volume", volumeText(stats.volume)], ["Buy volume", volumeText(stats.buyVol)], ["Sell volume", volumeText(stats.sellVol)],
    ["Traders", stats.makers], ["Buyers", stats.buyers], ["Sellers", stats.sellers]];

  return (
    <section ref={wrapper} aria-label={`${tokenSymbol} trading chart`}
      className={cn("min-w-0 rounded-xl border border-[#2d2a3a] bg-[#13121a] text-[#f2eff9]",
        expanded && "fixed inset-0 z-[100] overflow-auto rounded-none") }>
      <div className="grid grid-cols-3 gap-2 px-3 py-3 sm:px-4" title="Last indexed trade, not the current executable quote">
        {summary.map(([label, value]) => <div className="min-w-0" key={label}>
          <div className="text-[10px] font-medium uppercase tracking-wide text-[#aaa8b8]">{label}</div>
          <div className="break-words text-xs font-semibold tabular-nums sm:text-sm">{value}</div>
        </div>)}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-y border-[#2d2a3a] px-2 py-1.5 sm:px-3">
        <div className="flex flex-wrap" role="group" aria-label="Candle interval">
          {INTERVALS.map(([id, label]) => <Toggle key={id} selected={resolution === id} onClick={() => setResolution(id)}>{label}</Toggle>)}
        </div>
        <div className="flex gap-0.5" role="group" aria-label="Display metric">
          <Toggle selected={metric === "price"} onClick={() => setMetric("price")}>Price</Toggle>
          <Toggle selected={metric === "fdv"} label="FDV (fully diluted valuation)" onClick={() => setMetric("fdv")}>FDV</Toggle>
        </div>
        <div className="flex gap-0.5" role="group" aria-label="Quote currency">
          <Toggle selected={quote === "MON"} onClick={() => setQuote("MON")}>MON</Toggle>
          <Toggle selected={quote === "USD"} label="USD" disabled={!usdAvailable} onClick={() => setQuote("USD")}>USD</Toggle>
        </div>
        <div className="flex gap-0.5" role="group" aria-label="Chart style">
          <Toggle label="Candlesticks" selected={style === "candles"} onClick={() => setStyle("candles")}><CandlestickChart size={15} aria-hidden /></Toggle>
          <Toggle label="OHLC bars" selected={style === "bars"} onClick={() => setStyle("bars")}><BarChart2 size={15} aria-hidden /></Toggle>
          <Toggle label="Line" selected={style === "line"} onClick={() => setStyle("line")}><TrendingUp size={15} aria-hidden /></Toggle>
        </div>
        <div className="flex flex-wrap items-center gap-0.5" role="group" aria-label="Chart tools">
          <Toggle selected={volumeOn} label="Volume overlay" onClick={() => setVolume((v) => !v)}>Vol</Toggle>
          <Toggle selected={smaOn && smaAvailable} disabled={!smaAvailable} label={smaAvailable ? "SMA 9" : "SMA 9 (needs 9 candles)"} onClick={() => setSma((v) => !v)}>SMA 9</Toggle>
          <Toggle selected={log} label="Logarithmic scale" onClick={() => setLog((v) => !v)}>Log</Toggle>
          <button type="button" onClick={fitChart} disabled={!bars.length} title="Fit history and reset price scale"
            className="min-h-8 rounded px-2 text-xs text-[#bbb9ca] hover:bg-white/10 disabled:opacity-40">Fit</button>
          <button ref={expand} type="button" onClick={() => void toggleFullscreen()} aria-label={expanded ? "Exit fullscreen" : "Fullscreen"}
            className="min-h-8 rounded px-2 text-[#bbb9ca] hover:bg-white/10">
            {expanded ? <Minimize2 size={15} aria-hidden /> : <Maximize2 size={15} aria-hidden />}
          </button>
        </div>
      </div>
      <div className="flex min-h-[3.25rem] flex-wrap content-center items-center gap-x-3 gap-y-1 px-3 py-1.5 text-[11px] tabular-nums" aria-label="Candle details">
        <strong>{metric === "fdv" ? "FDV" : "Price"} · {quote} · {interval}</strong>
        {current && <>
          <span className="text-[#aaa8b8]">{hovered ? "Selected" : "Last candle"} · <time dateTime={new Date(current.time * 1000).toISOString()}>{timeLabel(current.time)}</time></span>
          {([["O", current.open], ["H", current.high], ["L", current.low], ["C", current.close]] as const).map(([label, value]) =>
            <span key={label}><span className="text-[#aaa8b8]">{label} </span>{format(value)}</span>)}
          {volumeOn && <span title={`Buy ${volumeText(current.buyVolume)} · Sell ${volumeText(current.sellVolume)}`}>Vol {volumeText(current.buyVolume + current.sellVolume)}</span>}
          {smaOn && smaAvailable && <span className="text-[#f4b95d]">SMA 9</span>}
        </>}
      </div>
      <div className="relative">
        <div ref={host} onPointerLeave={() => setHoveredTime(null)} data-testid="trade-chart-canvas" aria-hidden="true"
          className={cn("w-full", expanded ? "h-[max(300px,calc(100dvh-13rem))]" : "h-[350px] sm:h-[440px]")} />
        {!bars.length && <div className="absolute inset-0 z-10 grid place-content-center gap-3 bg-[#13121a]/95 text-center text-sm" role="status">
          {isLoading ? "Loading trade history…" : isError ? <>
            <span>Couldn’t load trade history.</span>
            <button type="button" onClick={onRetry} className="mx-auto rounded border border-[#aaa8b8] px-3 py-1.5">Retry</button>
          </> : "No indexed trades yet."}
        </div>}
      </div>
      <div className="border-y border-[#2d2a3a] px-3 py-2 text-[11px] text-[#aaa8b8] sm:px-4">
        {isRefetchError && bars.length > 0 && <div role="status" className="mb-1 text-amber-300">Showing last loaded trades. <button type="button" className="underline" onClick={onRetry}>Retry refresh</button></div>}
        <p>{quote === "USD" && usdAvailable ? `USD estimates use the latest MON rate (${formatQuote(monUsdPrice, "USD", 7)} / MON), not historical FX.` : !usdAvailable ? "USD quote unavailable; showing MON." : "MON execution prices."}
          {" "}Time in UTC. No-trade gaps are compressed and marked by blank slots.{limited ? ` Showing the latest ${CHART_TRADE_LIMIT.toLocaleString("en-US")} trades; the oldest candle may be partial.` : ""}
          {graduated ? " History here covers indexed bonding-curve trades; DEX swaps aren’t included." : ""}</p>
      </div>
      <div className="px-3 pb-3 pt-2 sm:px-4">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h3 className="text-xs font-semibold">Trading activity</h3>
          <div className="flex" role="group" aria-label="Activity window">
            {ACTIVITY_WINDOWS.map(([label]) => <Toggle key={label} selected={windowLabel === label} onClick={() => setWindowLabel(label)}>{label}</Toggle>)}
          </div>
        </div>
        {partialStats && <p className="mb-1 text-[11px] text-amber-300">Partial window: activity is based on the latest {CHART_TRADE_LIMIT.toLocaleString("en-US")} trades.</p>}
        <dl className="grid grid-cols-3 gap-x-2 gap-y-2 pt-1">
          {activity.map(([label, value], index) => <div key={label} className="min-w-0 rounded bg-white/[0.035] px-2 py-1.5">
            <dt className="text-[10px] text-[#aaa8b8]">{label}</dt>
            <dd className="break-words text-xs font-semibold tabular-nums" style={{ color: index % 3 === 1 ? UP : index % 3 === 2 ? DOWN : undefined }}>
              {isLoading || (isError && !bars.length) ? "—" : value}
            </dd>
          </div>)}
        </dl>
      </div>
    </section>
  );
}
