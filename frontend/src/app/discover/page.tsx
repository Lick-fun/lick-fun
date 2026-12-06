"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import {
  useAllTokens,
  useTokensMeta,
  useTokenPriceChanges,
} from "@/lib/hooks/useData";
import { useMonUsdPrice } from "@/lib/hooks/useMonUsdPrice";
import {
  formatMarketCapUsd,
  formatPriceMon,
  formatVolume,
  formatTxCount,
} from "@/lib/format";
import { TokenCard } from "@/components/token/TokenCard";
import { TokenCardSkeleton } from "@/components/ui/Skeleton";
import { LaunchpadGate } from "@/components/launchpad/LaunchpadGate";
import { useLaunchpad } from "@/lib/hooks/useLaunchpad";
import { Search, Plus, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

type SortKey = "newest" | "progress" | "volume";
type FilterKey = "all" | "live" | "graduated";

const FILTER_LABELS: Record<FilterKey, string> = {
  all: "All",
  live: "Live",
  graduated: "Graduated",
};
const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "newest",   label: "Newest" },
  { key: "progress", label: "Progress" },
  { key: "volume",   label: "Volume" },
];

function getTokenDisplayName(name: string, id: string): string {
  if (name && name.trim()) return name;
  return `${id.slice(0, 6)}…${id.slice(-4)}`;
}

function getTokenDisplaySymbol(symbol: string): string {
  if (symbol && symbol.trim()) return symbol;
  return "???";
}

/**
 * Discover page — mirrors the working page.tsx pattern:
 *   - pl-sidebar offset via --sidebar-w token (no inline styles)
 *   - Real data from useAllTokens
 *   - TokenCardSkeleton placeholders
 *   - Empty state with CTA
 *   - USD market cap (via useMonUsdPrice) with MON fallback
 *   - Live price + 24h change on each card (parity with homepage)
 */
export default function DiscoverPage() {
  const { data: tokens = [], isLoading } = useAllTokens();
  const { data: monUsdPrice } = useMonUsdPrice();
  const { open: launchpadOpen } = useLaunchpad();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("newest");
  const [filter, setFilter] = useState<FilterKey>("all");

  /* Resolve any empty token names/symbols by reading them from the contract directly.
     Same pattern as page.tsx so discover cards show real names. */
  const tokensWithMeta = useTokensMeta(tokens);

  /* Build the current-price map and fetch 24h percentage-change reference prices
     so each card can show the same ▲/▼ change row as the homepage. */
  const tokenIdsForPriceChanges = useMemo(() => {
    return tokensWithMeta.map((t) => t.id);
  }, [tokensWithMeta]);

  const currentPricesMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of tokensWithMeta) {
      m.set(t.id.toLowerCase(), t.price.monPerToken);
    }
    return m;
  }, [tokensWithMeta]);

  const { data: priceChangeMap = new Map<string, number>() } =
    useTokenPriceChanges(tokenIdsForPriceChanges, currentPricesMap);

  const filtered = useMemo(() => {
    return tokensWithMeta
      .filter((t) => {
        if (filter === "graduated" && !t.graduated) return false;
        if (filter === "live" && t.graduated) return false;
        if (search) {
          const q = search.toLowerCase();
          return (
            t.name.toLowerCase().includes(q) ||
            t.symbol.toLowerCase().includes(q) ||
            t.creator.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        switch (sort) {
          case "newest":   return Number(b.createdAt - a.createdAt);
          case "progress": return b.progress - a.progress;
          case "volume":   return Number(b.totalBuyVolume - a.totalBuyVolume);
          default:         return 0;
        }
      });
  }, [tokensWithMeta, search, sort, filter]);

  return (
    <div className="min-h-screen px-5 pb-20 lg:pb-10">
      <div className="mx-auto max-w-[1500px]">
      {/* Page Header */}
      <div className="pb-8 pt-10">
        <span className="text-xs font-extrabold uppercase tracking-[0.18em] text-figma-purple-soft">The meme lake</span>
        <h1 className="mt-2 font-display text-4xl font-extrabold tracking-tight text-figma-white md:text-5xl">Find your next obsession.</h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-figma-muted">Filter fresh launches, inspect creator reputation, and discover what&apos;s moving on Monad.</p>
      </div>

      {/* Launch pad gate: opens when the founder token graduates */}
      <LaunchpadGate />

      {/* Search + Controls */}
      <div className="space-y-3 mb-8">
        {/* Search bar */}
        <div className="relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-figma-muted" />
          <input
            type="text"
            placeholder="Search by name, symbol, or creator address..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-2xl border border-figma-purple/20 bg-figma-card py-3.5 pl-11 pr-4 text-sm text-figma-white outline-none transition-all placeholder:text-figma-muted focus:border-figma-purple/70 focus:shadow-glow-purple-sm"
          />
        </div>

        {/* Filter + Sort row */}
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
          {/* Filter pills */}
          <div className="flex gap-1.5 p-1 rounded-pill bg-figma-surface border border-figma-card-alt">
            {(["all", "live", "graduated"] as FilterKey[]).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={cn(
                  "px-4 py-1.5 rounded-pill text-sm font-medium transition-all",
                  filter === f
                    ? "bg-figma-purple text-figma-white shadow-glow-purple-sm"
                    : "text-figma-muted hover:text-figma-white"
                )}
              >
                {FILTER_LABELS[f]}
              </button>
            ))}
          </div>

          {/* Sort segmented control */}
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-figma-muted" />
            <div className="flex gap-1 p-1 rounded-pill bg-figma-surface border border-figma-card-alt">
              {SORT_OPTIONS.map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => setSort(key)}
                  className={cn(
                    "px-3 py-1.5 rounded-pill text-xs font-medium transition-all",
                    sort === key
                      ? "bg-figma-card text-figma-white border border-figma-card-alt"
                      : "text-figma-muted hover:text-figma-white"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Results count */}
      {!isLoading && (
        <p className="text-figma-xs text-figma-muted mb-4">
          {filtered.length} token{filtered.length !== 1 ? "s" : ""} found
        </p>
      )}

      {/* Grid */}
      {isLoading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <TokenCardSkeleton key={i} />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-20 text-figma-muted">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-figma-purple/15 text-figma-purple-soft"><Search className="size-6" /></div>
          <p className="text-figma-lg text-figma-white font-medium mb-2">
            Nothing here yet
          </p>
          <p className="text-figma-sm mb-6">
            {launchpadOpen
              ? "Try a different search or filter."
              : "Launches open when $LICK graduates — follow its progress in the meantime."}
          </p>
          <Link
            href={launchpadOpen ? "/create" : "/"}
            className="btn-lick text-sm inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            {launchpadOpen ? "Create the first one" : "Back to $LICK"}
          </Link>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((token) => {
            const pct = priceChangeMap.get(token.id.toLowerCase());
            return (
              <Link
                key={token.id}
                href={`/token/${token.id}`}
                className="no-underline"
              >
                <TokenCard
                  tokenAddress={token.id}
                  tokenName={getTokenDisplayName(token.name, token.id)}
                  symbol={getTokenDisplaySymbol(token.symbol)}
                  description=""
                  mc={formatMarketCapUsd(token.price.marketCapMon, monUsdPrice)}
                  percentage={`${token.progress.toFixed(0)}%`}
                  volume={formatVolume(token.totalBuyVolume, token.totalSellVolume)}
                  txCount={formatTxCount(token.buyCount, token.sellCount)}
                  progress={token.progress}
                  priceMon={formatPriceMon(token.price.monPerToken)}
                  priceChangePct={pct}
                  creator={token.creator}
                />
              </Link>
            );
          })}
        </div>
      )}

      {/* Mobile FAB — only once the launch pad is open */}
      {launchpadOpen && (
        <Link
          href="/create"
          className="md:hidden fixed bottom-20 right-4 z-40 w-14 h-14 rounded-full gradient-lick flex items-center justify-center"
        >
          <Plus className="w-6 h-6 text-figma-bg" />
        </Link>
      )}
      </div>
    </div>
  );
}
