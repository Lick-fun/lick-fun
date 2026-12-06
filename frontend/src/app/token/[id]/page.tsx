"use client";

import { useEffect, useRef, useState, useMemo } from "react";
import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  MOCK_MODE, useToken, useMarket, useTokenMeta,
  useTokenPriceBars,
  formatTimeAgo, formatAddress,
} from "@/lib/hooks/useData";
import { useReputation } from "@/lib/hooks/useReputation";
import { useTokenPair } from "@/lib/wagmi/contracts";
import { TradePanel } from "@/components/token/TradePanel";

// PriceChart uses lightweight-charts which accesses window — must be client-only
const PriceChart = dynamic(
  () => import("@/components/token/PriceChart").then((m) => m.PriceChart),
  { ssr: false }
);
import { LoadingSpinner, ErrorState } from "@/components/ui/LoadingSpinner";
import { TokenImage } from "@/components/ui/TokenImage";
import { useTokenIpfsMeta } from "@/lib/hooks/useTokenImage";
import { useMonUsdPrice } from "@/lib/hooks/useMonUsdPrice";
import { ArrowLeft, GraduationCap, TrendingUp, Copy, Check, Globe, Send, Droplets, Flame, User, Gift } from "lucide-react";
import { BetForm } from "@/components/markets/BetForm";
import { cn } from "@/lib/utils";
import { useFeeConfig } from "@/lib/hooks/useFeeConfig";
import { FeeOverviewModal } from "@/components/token/FeeOverviewModal";
import { CreatorBadge } from "@/components/ui/CreatorBadge";
import { useTokenHolders } from "@/lib/hooks/useTokenHolders";
import { useTokenTradeHistory } from "@/lib/hooks/useTokenTradeHistory";
import { useLaunchpad } from "@/lib/hooks/useLaunchpad";
import { isTokenListed } from "@/lib/launchpad";
import { isAddress, transactionHash } from "@/lib/activity/tokenActivity";
import { activeChain } from "@/lib/wagmi/config";

export default function TokenDetailPage() {
  const { id } = useParams<{ id: string }>();
  const tokenId = (id as string) ?? "";
  const [showBetForm, setShowBetForm] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showFeeOverview, setShowFeeOverview] = useState(false);

  // Live clock for prediction market countdown
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const intervalId = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(intervalId);
  }, []);

  const { data: token, isLoading: tokenLoading, error: tokenError, refetch: refetchToken } = useToken(tokenId);
  const launchpad = useLaunchpad();
  const { data: market } = useMarket(tokenId);
  const creatorAddress = token?.creator ?? "";
  const { data: reputation } = useReputation(creatorAddress);
  const { name: tokenName, symbol: tokenSymbol } = useTokenMeta(tokenId, token?.name ?? "", token?.symbol ?? "");
  const chart = useTokenPriceBars(tokenId);
  const { data: ipfsMeta } = useTokenIpfsMeta(tokenId);
  const { data: monUsdPrice } = useMonUsdPrice();
  const { config: feeConfig } = useFeeConfig(tokenId);
  const { pairAddress: onChainPair } = useTokenPair(tokenId as `0x${string}`);
  const pairAddress = isAddress(token?.pairAddress) ? token.pairAddress : onChainPair;

  const [activityTab, setActivityTab] = useState<"trades" | "holders">("trades");
  const tradeHistory = useTokenTradeHistory(tokenId, !!token && activityTab === "trades");
  const knownAddresses = useMemo(() => [...new Set([creatorAddress, ...chart.trades.map(trade => trade.trader)])],
    [chart.trades, creatorAddress]);
  const holderQuery = useTokenHolders({ tokenId, chainId: activeChain.id, enabled: !!token && activityTab === "holders",
    knownAddresses, curveAddress: token?.curve, pairAddress, priceMon: token?.price.monPerToken, monUsdPrice, mock: MOCK_MODE });
  const { holders } = holderQuery;
  const HOLDERS_PER_PAGE = 10;
  const [requestedHolderPage, setHolderPage] = useState(0);
  const holderPageCount = Math.max(1, Math.ceil(holders.length / HOLDERS_PER_PAGE));
  const holderPage = Math.min(requestedHolderPage, holderPageCount - 1);
  const pagedHolders = holders.slice(holderPage * HOLDERS_PER_PAGE, (holderPage + 1) * HOLDERS_PER_PAGE);

  // Price flash effect
  const [priceFlash, setPriceFlash] = useState<"up" | "down" | null>(null);
  const prevPrice = useRef<number | null>(null);
  useEffect(() => {
    const current = token?.price?.monPerToken ?? null;
    if (current !== null && prevPrice.current !== null && current !== prevPrice.current) {
      setPriceFlash(current > prevPrice.current ? "up" : "down");
      const t = setTimeout(() => setPriceFlash(null), 1200);
      prevPrice.current = current;
      return () => clearTimeout(t);
    }
    if (current !== null) prevPrice.current = current;
  }, [token?.price?.monPerToken]);

  // Volume stats
  const volumeMon = useMemo(() => {
    if (!token) return 0;
    return Number(token.totalBuyVolume + token.totalSellVolume) / 1e18;
  }, [token]);
  const buyVolMon = token ? Number(token.totalBuyVolume) / 1e18 : 0;
  const sellVolMon = token ? Number(token.totalSellVolume) / 1e18 : 0;

  function formatVol(n: number): string {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
    return n.toFixed(2);
  }

  async function copyAddress() {
    await navigator.clipboard.writeText(tokenId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (tokenLoading) {
    return <div className="max-w-7xl mx-auto px-4 lg:pl-sidebar lg:pr-4"><LoadingSpinner label="Loading token..." /></div>;
  }
  if (tokenError) {
    return <div className="max-w-7xl mx-auto px-4 lg:pl-sidebar lg:pr-4"><ErrorState message={(tokenError as Error).message} onRetry={() => refetchToken()} /></div>;
  }
  if (!token) {
    return (
      <div className="max-w-7xl mx-auto px-4 lg:pl-sidebar lg:pr-4 text-center py-20">
        <h2 className="text-figma-2xl text-figma-white font-bold mb-2">Token not found</h2>
        <Link href="/discover" className="text-figma-green hover:underline">Back to Discover</Link>
      </div>
    );
  }

  /* ── Launch pad gate ──
     Only the founder token is on the platform until it graduates, and tokens
     created before the launch pad opened stay hidden permanently. Deep links
     to any of them land here instead of rendering the token. */
  if (!isTokenListed(token, launchpad.founder)) {
    return (
      <div className="max-w-3xl mx-auto px-4 lg:pl-sidebar lg:pr-4 text-center py-20">
        <h2 className="text-figma-2xl text-figma-white font-bold mb-2">
          This token isn&apos;t on the platform
        </h2>
        <p className="mx-auto mb-6 max-w-md text-figma-sm text-figma-muted">
          Launches open when $LICK graduates. Until then Lickfun lists the founder
          token only.
        </p>
        <Link href="/" className="text-figma-green hover:underline">
          Back to $LICK
        </Link>
      </div>
    );
  }

  const displayName = tokenName || token.id.slice(0, 10) + "...";
  const displaySymbol = tokenSymbol || "???";
  const shortAddr = `${tokenId.slice(0, 6)}...${tokenId.slice(-4)}`;
  const founderTokenAddress = process.env.NEXT_PUBLIC_FOUNDER_TOKEN_ADDRESS;
  const isFounderToken = !!founderTokenAddress && tokenId.toLowerCase() === founderTokenAddress.toLowerCase();

  // Force the Founder token page's X link to the Lickfun profile, regardless of
  // whatever's in the IPFS metadata. Other token pages keep using ipfsMeta.twitter.
  const twitterUrl = isFounderToken ? "https://x.com/_Lickfunxyz" : ipfsMeta?.twitter;

  return (
    <div className="max-w-7xl mx-auto px-4 lg:pl-sidebar lg:pr-4 pb-24 lg:pb-20">
      {/* Back */}
      <Link href="/discover" className="inline-flex items-center gap-1.5 text-figma-xs text-figma-muted hover:text-figma-white mb-3 transition-colors">
        <ArrowLeft className="w-3.5 h-3.5" />
        Back
      </Link>

      {/* ── Two-column layout (stacks on mobile) ── */}
      <div className="flex flex-col lg:flex-row gap-4 items-start">

        {/* ────────── LEFT COLUMN ────────── */}
        <div className="flex-1 min-w-0 w-full space-y-3 order-2 lg:order-1">

          {/* Token header card */}
          <div className="rounded-2xl border border-figma-purple/15 bg-figma-card shadow-[0_20px_60px_-35px_rgba(139,61,255,0.45)] p-4">
            <div className="flex items-start gap-3">
              <TokenImage
                tokenAddress={tokenId}
                tokenName={displayName}
                size="xl"
                className="shrink-0 rounded-xl"
              />
              <div className="flex-1 min-w-0">
                {/* Name row */}
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className="px-2 py-0.5 rounded bg-figma-surface text-figma-white text-xs font-bold font-mono">
                    {displaySymbol}
                  </span>
                  <button
                    onClick={copyAddress}
                    className="flex items-center gap-1 text-xs text-figma-muted hover:text-figma-white transition-colors font-mono"
                  >
                    {shortAddr}
                    {copied ? <Check className="w-3 h-3 text-figma-green" /> : <Copy className="w-3 h-3" />}
                  </button>
                  {token.graduated ? (
                    <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-400 text-[10px] font-semibold">
                      <GraduationCap className="w-3 h-3" /> Graduated
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-figma-green/10 border border-figma-green/20 text-figma-green text-[10px] font-semibold">
                      <TrendingUp className="w-3 h-3" /> Live
                    </span>
                  )}
                </div>

                {/* Full name */}
                <h1 className="text-lg font-bold text-figma-white leading-tight mb-1">{displayName}</h1>

                {/* Creator + time */}
                <div className="flex items-center gap-2 text-xs text-figma-muted flex-wrap">
                  <Link href={`/profile/${token.creator}`} className="hover:text-figma-white transition-colors font-mono">
                    {formatAddress(token.creator)}
                  </Link>
                  <span>·</span>
                  <span>{formatTimeAgo(token.createdAt)} ago</span>
                  {reputation && (
                    <>
                      <span>·</span>
                      <span className="text-figma-green font-semibold">
                        {reputation.isSparse
                          ? "Rep Unranked"
                          : `Rep ${Math.round(reputation.reputation)}`}
                      </span>
                    </>
                  )}
                </div>

                {/* Fee structure badges + Fee Overview button */}
                <div className="flex items-center gap-2 flex-wrap mt-2">
                  {feeConfig && feeConfig.lpSupportBps > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-[10px] font-semibold">
                      <Droplets className="w-2.5 h-2.5" />
                      LP Support {(feeConfig.lpSupportBps / 100).toFixed(0)}%
                    </span>
                  )}
                  {feeConfig && feeConfig.creatorShareBps > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-figma-purple/10 border border-figma-purple/20 text-figma-purple-soft text-[10px] font-semibold">
                      <User className="w-2.5 h-2.5" />
                      Creator {(feeConfig.creatorShareBps / 100).toFixed(0)}%
                    </span>
                  )}
                  {feeConfig && feeConfig.buybackBurnBps > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-500/10 border border-orange-500/20 text-orange-400 text-[10px] font-semibold">
                      <Flame className="w-2.5 h-2.5" />
                      Buyback &amp; Burn {(feeConfig.buybackBurnBps / 100).toFixed(0)}%
                    </span>
                  )}
                  {feeConfig && feeConfig.giftBps > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-figma-purple-soft/10 border border-figma-purple-soft/20 text-figma-purple-soft text-[10px] font-semibold">
                      <Gift className="w-2.5 h-2.5" />
                      Gift {(feeConfig.giftBps / 100).toFixed(0)}%
                    </span>
                  )}
                  <button
                    onClick={() => setShowFeeOverview(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-figma-surface bg-figma-surface/50 hover:bg-figma-surface text-figma-muted hover:text-figma-white text-[10px] font-semibold transition-all"
                  >
                    Fee Overview
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Founder burn notice — only shown on the founder token page */}
          {isFounderToken && (
            <div className="rounded-xl border border-orange-500/30 bg-orange-500/5 px-4 py-3 flex items-center gap-3">
              <span className="text-lg">🔥</span>
              <div className="flex-1 min-w-0">
                <span className="text-xs text-figma-white font-semibold">Dev wallet sent to burn address</span>
              </div>
              <a
                href="https://monadvision.com/tx/0x4c34c6facbe1e662d6940a8da22764e86d28f083a54bb6633518e6a3b14f6d05"
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-orange-500/40 bg-orange-500/10 text-orange-400 hover:text-orange-300 hover:border-orange-400/60 text-[11px] font-semibold transition-colors no-underline"
              >
                View Tx ↗
              </a>
            </div>
          )}

          {/* Chart card */}
          <div className="rounded-2xl border border-figma-purple/15 bg-figma-card shadow-[0_20px_60px_-35px_rgba(139,61,255,0.45)] p-0 overflow-hidden">
            <div className="p-4 pt-3">
              <PriceChart
                key={tokenId}
                {...chart}
                onRetry={() => void chart.refetch()}
                tokenSymbol={displaySymbol}
                monUsdPrice={monUsdPrice ?? undefined}
                graduated={token.graduated || !!pairAddress}
              />
            </div>
          </div>

          {/* Trades / Holders section */}
          <div className="rounded-2xl border border-figma-purple/15 bg-figma-card shadow-[0_20px_60px_-35px_rgba(139,61,255,0.45)] overflow-hidden">
            {/* Tab bar */}
            <div className="flex items-center gap-0 border-b border-figma-surface">
              <button
                onClick={() => setActivityTab("trades")}
                className={[
                  "px-4 py-3 text-xs font-semibold transition-colors border-b-2 -mb-px flex items-center gap-1.5",
                  activityTab === "trades"
                    ? "text-figma-white border-figma-green"
                    : "text-figma-muted border-transparent hover:text-figma-white",
                ].join(" ")}
              >
                Trades
              </button>
              <button
                onClick={() => setActivityTab("holders")}
                className={[
                  "px-4 py-3 text-xs font-semibold transition-colors border-b-2 -mb-px",
                  activityTab === "holders"
                    ? "text-figma-white border-figma-green"
                    : "text-figma-muted border-transparent hover:text-figma-white",
                ].join(" ")}
              >
                Holders
                {holders.length > 0 && (
                  <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-figma-surface text-figma-muted text-[9px] font-bold">
                    {holders.length}
                  </span>
                )}
              </button>
            </div>

            {activityTab === "trades" ? (
              <div className="overflow-x-auto">
                {(tradeHistory.page > 1 || tradeHistory.hasNext) && (
                  <div className="flex items-center gap-2 px-3 sm:px-4 py-2 border-b border-figma-surface/30">
                    <button type="button" onClick={tradeHistory.previous} disabled={tradeHistory.page === 1}
                      className="px-2 py-1 rounded text-xs text-figma-muted disabled:opacity-30">← Prev</button>
                    <span className="text-xs text-figma-muted font-mono">Page {tradeHistory.page}</span>
                    <button type="button" onClick={tradeHistory.next} disabled={!tradeHistory.hasNext}
                      className="px-2 py-1 rounded text-xs text-figma-muted disabled:opacity-30">Next →</button>
                  </div>
                )}
                {token.graduated && <p className="px-4 py-2 text-xs text-figma-muted">This history does not include post-graduation DEX swaps.</p>}
                {tradeHistory.isLoading ? <LoadingSpinner label="Loading trades…" /> : !tradeHistory.data && tradeHistory.isError ? (
                  <ErrorState message="Couldn’t load trade history." onRetry={() => void tradeHistory.refetch()} />
                ) : !tradeHistory.data?.rows.length ? (
                  <p className="text-xs text-figma-muted py-8 text-center">No indexed trades on this page.</p>
                ) : <>
                  {tradeHistory.isRefetchError && <p role="status" className="px-4 py-2 text-xs text-amber-300">
                    Showing last loaded trades. <button type="button" className="underline" onClick={() => void tradeHistory.refetch()}>Retry refresh</button>
                  </p>}
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-figma-muted border-b border-figma-surface/50">
                        <th className="text-left px-3 sm:px-4 py-2 font-medium">Account</th>
                        <th className="text-left px-3 sm:px-4 py-2 font-medium">Type</th>
                        <th className="text-right px-3 sm:px-4 py-2 font-medium">MON</th>
                        <th className="text-right px-3 sm:px-4 py-2 font-medium hidden sm:table-cell">USD</th>
                        <th className="text-right px-3 sm:px-4 py-2 font-medium">{displaySymbol}</th>
                        <th className="text-right px-3 sm:px-4 py-2 font-medium">Time</th>
                        <th className="text-right px-3 sm:px-4 py-2 font-medium">Tx</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tradeHistory.data.rows.map((trade) => {
                        const hash = transactionHash(trade.id);
                        const isDev = !!creatorAddress && trade.trader.toLowerCase() === creatorAddress.toLowerCase();
                        const monAmt = Number(trade.isBuy ? trade.amountIn : trade.amountOut) / 1e18;
                        const usdAmt = monUsdPrice != null ? monAmt * monUsdPrice : null;
                        return (
                          <tr
                            key={trade.id}
                            className={cn(
                              "border-b border-figma-surface/30 hover:bg-figma-surface/20 transition-colors",
                              isDev && "bg-yellow-500/5"
                            )}
                          >
                            <td className="px-3 sm:px-4 py-2.5">
                              <CreatorBadge address={trade.trader} />
                            </td>
                            <td className="px-3 sm:px-4 py-2.5">
                              <div className="flex items-center gap-1">
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${trade.isBuy ? "bg-figma-green/15 text-figma-green" : "bg-red-500/15 text-red-400"}`}>
                                  {trade.isBuy ? "BUY" : "SELL"}
                                </span>
                                {isDev && (
                                  <span className="px-1 py-0.5 rounded text-[9px] font-bold bg-yellow-500/20 text-yellow-400">
                                    Dev
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 text-right font-mono text-figma-white">
                              {monAmt.toFixed(3)}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 text-right font-mono text-figma-muted hidden sm:table-cell">
                              {usdAmt != null ? `$${usdAmt.toFixed(2)}` : "—"}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 text-right font-mono text-figma-muted">
                              {trade.isBuy
                                ? (Number(trade.amountOut) / 1e18).toFixed(0)
                                : (Number(trade.amountIn) / 1e18).toFixed(0)}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 text-right text-figma-muted">
                              {formatTimeAgo(trade.blockTimestamp)}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 text-right">
                              {hash ? <a href={`${activeChain.blockExplorers.default.url}/tx/${hash}`} target="_blank" rel="noopener noreferrer"
                                aria-label={`View transaction ${hash}`} className="text-figma-purple-soft hover:underline">View ↗</a> : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </>}
              </div>
            ) : holderQuery.isLoading && !holders.length ? (
              <LoadingSpinner label="Loading holder balances…" />
            ) : holderQuery.isError && !holders.length ? (
              <ErrorState message="Couldn’t load holder balances." onRetry={holderQuery.retry} />
            ) : (
              <div className="overflow-x-auto">
                  {holderQuery.covered ? <p role="status" className="px-4 py-2 text-xs text-figma-muted">
                    {holders.length} addresses with a balance. Verified against the full on-chain supply.
                  </p> : <p role="status" className="px-4 py-2 text-xs text-amber-300">
                    Holder list may be incomplete. {MOCK_MODE ? "Live balances are unavailable in preview." : "Showing balances verified on-chain."}{" "}
                    {!MOCK_MODE && <button type="button" onClick={holderQuery.retry} className="underline">Refresh</button>}
                  </p>}
                  {!holders.length && <p className="text-xs text-figma-muted py-8 text-center">No holder balances verified.</p>}
                  {holders.length > 0 && <>
                  {/* Pagination row — sits above the table header */}
                  {holderPageCount > 1 && (
                    <div className="flex items-center gap-2 px-3 sm:px-4 py-2 border-b border-figma-surface/30">
                      <button
                        aria-label="Previous holders page"
                        onClick={() => setHolderPage(holderPage - 1)}
                        disabled={holderPage === 0}
                        className="flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold text-figma-muted hover:text-figma-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                      >
                        ← Prev
                      </button>
                      <span className="text-[10px] text-figma-muted font-mono">
                        {holderPage + 1} / {holderPageCount}
                      </span>
                      <button
                        aria-label="Next holders page"
                        onClick={() => setHolderPage(holderPage + 1)}
                        disabled={holderPage >= holderPageCount - 1}
                        className="flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold text-figma-muted hover:text-figma-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                      >
                        Next →
                      </button>
                    </div>
                  )}
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-figma-muted border-b border-figma-surface/50">
                        <th className="text-left px-3 sm:px-4 py-2 font-medium">#</th>
                        <th className="text-left px-3 sm:px-4 py-2 font-medium">Holder</th>
                        <th className="text-right px-3 sm:px-4 py-2 font-medium">Balance</th>
                        <th className="text-right px-3 sm:px-4 py-2 font-medium hidden sm:table-cell">Value</th>
                        <th className="text-right px-3 sm:px-4 py-2 font-medium">% Supply</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedHolders.map((holder, i) => {
                        const isDevHolder = !!creatorAddress && holder.address.toLowerCase() === creatorAddress.toLowerCase();
                        const globalIndex = holderPage * HOLDERS_PER_PAGE + i + 1;
                        return (
                          <tr
                            key={holder.address}
                            className={cn(
                              "border-b border-figma-surface/30 hover:bg-figma-surface/20 transition-colors",
                              isDevHolder && "bg-yellow-500/5",
                              holder.isLp && "bg-blue-500/5",
                              holder.isCurve && "bg-purple-500/5",
                              holder.isBurned && "bg-red-500/5"
                            )}
                          >
                            <td className="px-3 sm:px-4 py-2.5 text-figma-muted font-mono">{globalIndex}</td>
                            <td className="px-3 sm:px-4 py-2.5">
                              {holder.isLp ? (
                                <div className="flex items-center gap-1.5">
                                  <span className="text-sm">🌊</span>
                                  <span className="text-figma-white font-semibold text-[11px]">Liquidity Pool</span>
                                </div>
                              ) : holder.isCurve ? (
                                <div className="flex items-center gap-1.5">
                                  <span className="text-sm">🌊</span>
                                  <span className="text-figma-white font-semibold text-[11px]">Liquidity Pool</span>
                                  <span className="text-figma-muted text-[9px]">(unsold supply)</span>
                                </div>
                              ) : holder.isBurned ? (
                                <div className="flex items-center gap-1.5">
                                  <span className="text-sm">🔥</span>
                                  <span className="text-figma-white font-semibold text-[11px]">Burned</span>
                                  <span className="text-figma-muted text-[9px]">(dead address)</span>
                                </div>
                              ) : (
                                <div className="flex items-center gap-1.5">
                                  <CreatorBadge address={holder.address} />
                                  {isDevHolder && (
                                    <span className="px-1 py-0.5 rounded text-[9px] font-bold bg-yellow-500/20 text-yellow-400">
                                      Dev
                                    </span>
                                  )}
                                </div>
                              )}
                              <a href={`${activeChain.blockExplorers.default.url}/address/${holder.address}`} target="_blank" rel="noopener noreferrer"
                                aria-label={`View holder ${holder.address}`} className="text-[10px] font-mono text-figma-muted hover:underline">
                                {formatAddress(holder.address)} ↗
                              </a>
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 text-right font-mono text-figma-white">
                              {holder.balanceFormatted >= 1_000_000
                                ? `${(holder.balanceFormatted / 1_000_000).toFixed(2)}M`
                                : holder.balanceFormatted >= 1_000
                                  ? `${(holder.balanceFormatted / 1_000).toFixed(2)}K`
                                  : holder.balanceFormatted.toFixed(2)}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 text-right font-mono text-figma-muted hidden sm:table-cell">
                              {holder.valueUsd != null
                                ? `$${holder.valueUsd.toFixed(2)}`
                                : `${holder.valueMonFormatted.toFixed(3)} MON`}
                            </td>
                            <td className="px-3 sm:px-4 py-2.5 text-right">
                              <span
                                className={cn(
                                  "font-semibold",
                                  (holder.pctOfSupply ?? 0) >= 10
                                    ? "text-red-400"
                                    : (holder.pctOfSupply ?? 0) >= 5
                                      ? "text-yellow-400"
                                      : "text-figma-muted"
                                )}
                              >
                                {holder.pctOfSupply == null ? "—" : `${holder.pctOfSupply.toFixed(2)}%`}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </>}
              </div>
            )}
          </div>
        </div>

        {/* ────────── RIGHT COLUMN ────────── */}
        <div className="w-full lg:w-[340px] lg:shrink-0 space-y-3 order-1 lg:order-2">

          {/* Trade panel */}
          <TradePanel
            tokenId={token.id}
            tokenSymbol={displaySymbol}
            realMon={token.realMon}
            soldTokens={token.soldTokens}
            monPerToken={token.price.monPerToken}
            curveAddress={token.curve}
            graduated={token.graduated}
            pairAddress={pairAddress}
          />

          {/* Bonding Curve progress */}
          <div className="rounded-2xl border border-figma-purple/15 bg-figma-card shadow-[0_20px_60px_-35px_rgba(139,61,255,0.45)] p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-figma-white">Bonding Curve</span>
              <span className="text-xs text-figma-green font-bold">{token.progress.toFixed(1)}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-figma-surface overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${token.graduated ? "bg-purple-500" : "bg-figma-green"}`}
                style={{ width: `${Math.min(token.progress, 100)}%` }}
              />
            </div>
            <p className="text-[10px] text-figma-muted mt-2">
              {token.graduated
                ? "This token has graduated to DEX trading."
                : `${(Number(token.realMon) / 1e18).toFixed(1)} / 100,000 MON raised to graduation.`}
            </p>
          </div>

          {/* Token information */}
          <div className="rounded-2xl border border-figma-purple/15 bg-figma-card shadow-[0_20px_60px_-35px_rgba(139,61,255,0.45)] p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-figma-white">Information</span>
              <div className="flex items-center gap-1 text-xs text-figma-muted">
                <TokenImage tokenAddress={tokenId} tokenName={displayName} size="xs" className="rounded-full" />
                <span className="font-mono">{displaySymbol}</span>
              </div>
            </div>

            {/* Description */}
            {ipfsMeta?.description && (
              <p className="text-xs text-figma-muted leading-relaxed mb-3">
                {ipfsMeta.description}
              </p>
            )}

            {/* Social links */}
            {(ipfsMeta?.telegram || twitterUrl || ipfsMeta?.website) && (
              <div className="flex items-center gap-2 mb-3">
                {ipfsMeta?.telegram && (
                  <a
                    href={ipfsMeta.telegram}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-figma-surface hover:bg-figma-surface/80 transition-colors text-figma-muted hover:text-figma-white text-xs"
                  >
                    <Send className="w-3 h-3" />
                    <span>TG</span>
                  </a>
                )}
                {twitterUrl && (
                  <a
                    href={twitterUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-figma-surface hover:bg-figma-surface/80 transition-colors text-figma-muted hover:text-figma-white text-xs"
                  >
                    <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.741l7.73-8.835L1.254 2.25H8.08l4.26 5.632 5.905-5.632Zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                    </svg>
                    <span>X</span>
                  </a>
                )}
                {ipfsMeta?.website && (
                  <a
                    href={ipfsMeta.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-figma-surface hover:bg-figma-surface/80 transition-colors text-figma-muted hover:text-figma-white text-xs"
                  >
                    <Globe className="w-3 h-3" />
                    <span>Web</span>
                  </a>
                )}
              </div>
            )}

            {/* Price stats grid */}
            <div className="grid grid-cols-3 gap-2 mb-3">
              <div className="bg-figma-surface rounded-lg p-2 text-center">
                <div className="text-[9px] text-figma-muted uppercase tracking-wide mb-0.5">Price USD</div>
                <div className="text-xs font-bold text-figma-white font-mono">
                  {monUsdPrice != null
                    ? `$${(token.price?.monPerToken * monUsdPrice).toFixed(6)}`
                    : `${token.price?.monPerToken.toFixed(6)} MON`}
                </div>
              </div>
              <div className="bg-figma-surface rounded-lg p-2 text-center">
                <div className="text-[9px] text-figma-muted uppercase tracking-wide mb-0.5">Price MON</div>
                <div className="text-xs font-bold text-figma-white font-mono">
                  {token.price?.monPerToken.toFixed(6)}
                </div>
              </div>
              <div className="bg-figma-surface rounded-lg p-2 text-center">
                <div className="text-[9px] text-figma-muted uppercase tracking-wide mb-0.5">Mkt Cap</div>
                <div
                  className={[
                    "text-xs font-bold font-mono transition-colors duration-500",
                    priceFlash === "up" ? "text-figma-green" : priceFlash === "down" ? "text-red-400" : "text-figma-white",
                  ].join(" ")}
                >
                  {token.price?.marketCapMon.toFixed(0)} MON
                </div>
              </div>
            </div>

            {/* Volume / trade stats */}
            <div className="grid grid-cols-3 gap-2 text-center text-xs border-t border-figma-surface pt-3 mb-2">
              <div>
                <div className="text-figma-muted text-[9px] uppercase tracking-wide mb-0.5">TXNS</div>
                <div className="text-figma-white font-semibold">{token.buyCount + token.sellCount}</div>
              </div>
              <div>
                <div className="text-figma-green text-[9px] uppercase tracking-wide mb-0.5">BUYS</div>
                <div className="text-figma-green font-semibold">{token.buyCount}</div>
              </div>
              <div>
                <div className="text-red-400 text-[9px] uppercase tracking-wide mb-0.5">SELLS</div>
                <div className="text-red-400 font-semibold">{token.sellCount}</div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-xs border-t border-figma-surface pt-2">
              <div>
                <div className="text-figma-muted text-[9px] uppercase tracking-wide mb-0.5">VOLUME</div>
                <div className="text-figma-white font-semibold">{formatVol(volumeMon)}</div>
              </div>
              <div>
                <div className="text-figma-green text-[9px] uppercase tracking-wide mb-0.5">BUY VOL</div>
                <div className="text-figma-green font-semibold">{formatVol(buyVolMon)}</div>
              </div>
              <div>
                <div className="text-red-400 text-[9px] uppercase tracking-wide mb-0.5">SELL VOL</div>
                <div className="text-red-400 font-semibold">{formatVol(sellVolMon)}</div>
              </div>
            </div>

            {/* Launched */}
            <div className="mt-3 pt-2 border-t border-figma-surface text-[10px] text-figma-muted flex justify-between">
              <span>Launched {formatTimeAgo(token.createdAt)} ago</span>
              <span>{token.uniqueBuyerCount} unique buyers</span>
            </div>
          </div>

          {/* Prediction Market */}
          {market && (
            <div className="rounded-2xl border border-figma-purple/15 bg-figma-card shadow-[0_20px_60px_-35px_rgba(139,61,255,0.45)] p-4">
              <button
                onClick={() => setShowBetForm((v) => !v)}
                className="w-full flex items-center justify-between mb-3 group"
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-figma-white">Prediction Market</span>
                  {/* Status badge */}
                  <span
                    className={cn(
                      "text-[9px] px-1.5 py-0.5 rounded font-semibold",
                      market.cancelled
                        ? "bg-figma-muted/20 text-figma-muted"
                        : market.resolved
                          ? market.outcome
                            ? "bg-figma-green/20 text-figma-green-soft"
                            : "bg-red-500/20 text-red-400"
                          : "bg-figma-green/20 text-figma-green-soft"
                    )}
                  >
                    {market.cancelled
                      ? "Cancelled"
                      : market.resolved
                        ? market.outcome
                          ? "Graduated"
                          : "Didn't"
                        : "Active"}
                  </span>
                </div>
                <span className="text-[10px] text-figma-muted group-hover:text-figma-white transition-colors">
                  {showBetForm ? "▲ Hide" : "▼ Show"}
                </span>
              </button>

              <div className="mb-2">
                <div className="flex justify-between text-[10px] text-figma-muted mb-1">
                  <span className="text-figma-green font-semibold">YES {market.odds.yesOdds.toFixed(0)}%</span>
                  <span className="text-red-400 font-semibold">NO {market.odds.noOdds.toFixed(0)}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-red-500/20 overflow-hidden">
                  <div className="h-full rounded-full bg-figma-green/60 transition-all" style={{ width: `${market.odds.yesOdds}%` }} />
                </div>
              </div>
              <div className="text-[10px] text-figma-muted mb-2">
                Pool: {(Number(market.totalYesMON + market.totalNoMON) / 1e18).toFixed(2)} MON
                {!market.resolved && !market.cancelled && Number(market.closeTime) > 0 && (
                  <span className="ml-2">
                    · {(() => {
                      const secondsLeft = Number(market.closeTime) - nowSec;
                      if (secondsLeft <= 0) return "Betting closed";
                      return `Closes in ${Math.floor(secondsLeft / 3600)}h ${Math.floor((secondsLeft % 3600) / 60)}m`;
                    })()}
                  </span>
                )}
                {market.resolved && (
                  <span className="ml-2 text-figma-green-soft">
                    · {market.outcome ? "Graduated ✅" : "Didn't graduate ❌"}
                  </span>
                )}
              </div>

              {showBetForm && (
                <div className="border-t border-figma-surface pt-3">
                  <BetForm
                    tokenName={tokenName || displayName}
                    tokenId={tokenId}
                    yesOdds={market.odds.yesOdds}
                    noOdds={market.odds.noOdds}
                    resolved={market.resolved}
                    cancelled={market.cancelled}
                    outcome={market.outcome}
                    closeTime={market.closeTime}
                    userYesBet={market.userYesBet}
                    userNoBet={market.userNoBet}
                    claimed={market.claimed}
                    totalYesMON={market.totalYesMON}
                    totalNoMON={market.totalNoMON}
                    tokenSymbol={tokenSymbol}
                    tokenPrice={token?.price?.monPerToken}
                    tokenMarketCap={token?.price?.marketCapMon}
                    tokenProgress={token?.progress}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Fee Overview Modal */}
      {showFeeOverview && (
        <FeeOverviewModal
          tokenId={tokenId}
          tokenSymbol={displaySymbol}
          monUsdPrice={monUsdPrice}
          onClose={() => setShowFeeOverview(false)}
        />
      )}
    </div>
  );
}
