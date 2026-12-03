"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { TRADE_PAGE_SIZE, tradePageFilter, type TradeCursor } from "@/lib/activity/tokenActivity";
import type { ChartTrade } from "@/lib/chart/tradeChart";
import { getGraphQLClient } from "@/lib/graphql/client";
import { QUERY_TRADES_BY_TOKEN } from "@/lib/graphql/queries";
import { getMockTradesForToken } from "@/lib/mock/data";
import { MOCK_MODE } from "./useData";

type TradeRow = Omit<ChartTrade, "amountIn" | "amountOut" | "blockTimestamp"> & {
  amountIn: string;
  amountOut: string;
  blockTimestamp: string;
};

export function useTokenTradeHistory(tokenId: string, enabled: boolean) {
  const [navigation, setNavigation] = useState<{ tokenId: string; cursors: TradeCursor[] }>({ tokenId, cursors: [] });
  const cursors = navigation.tokenId === tokenId ? navigation.cursors : [];
  const before = cursors.at(-1);
  const query = useQuery({
    queryKey: ["token-trade-page", tokenId.toLowerCase(), before],
    enabled: !!tokenId && enabled,
    queryFn: async ({ signal }) => {
      const limit = TRADE_PAGE_SIZE + 1;
      if (MOCK_MODE) {
        const rows = getMockTradesForToken(tokenId).slice(cursors.length * TRADE_PAGE_SIZE, cursors.length * TRADE_PAGE_SIZE + limit);
        return { rows: rows.slice(0, TRADE_PAGE_SIZE), hasMore: rows.length > TRADE_PAGE_SIZE };
      }
      const { Trade } = await getGraphQLClient().request<{ Trade: TradeRow[] }>({
        document: QUERY_TRADES_BY_TOKEN, variables: { where: tradePageFilter(tokenId, before), limit }, signal,
      });
      const rows = Trade.slice(0, TRADE_PAGE_SIZE).map(trade => ({ ...trade, amountIn: BigInt(trade.amountIn),
        amountOut: BigInt(trade.amountOut), blockTimestamp: BigInt(trade.blockTimestamp) }));
      return { rows, hasMore: Trade.length > TRADE_PAGE_SIZE };
    },
    staleTime: before ? 60_000 : 10_000,
    refetchInterval: before || MOCK_MODE ? false : 15_000,
  });
  const last = query.data?.rows.at(-1);
  function next() {
    if (last && query.data?.hasMore) setNavigation({ tokenId, cursors: [...cursors, {
      id: last.id, blockNumber: last.blockNumber, blockTimestamp: last.blockTimestamp.toString(),
    }] });
  }
  return { ...query, page: cursors.length + 1, hasNext: !!query.data?.hasMore, next,
    previous: () => setNavigation({ tokenId, cursors: cursors.slice(0, -1) }) };
}
