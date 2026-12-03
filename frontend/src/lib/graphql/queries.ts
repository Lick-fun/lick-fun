import { gql } from "graphql-request";

/* ──────────────────────────────────────────────────────────────────────────────── */
/* Type Definitions (mirror Envio GraphQL schema)                                   */
/* ──────────────────────────────────────────────────────────────────────────────── */

export interface TokenEntity {
  id: string;
  creator: string;
  name: string;
  symbol: string;
  curve: string;
  virtualMon: bigint;
  virtualTokens: bigint;
  targetTokenAmount: bigint;
  startTime: bigint;
  startBlock: bigint;
  realMon: bigint;
  soldTokens: bigint;
  graduated: boolean;
  createdAt: bigint;
  graduatedAt?: bigint | null;
  buyCount: number;
  sellCount: number;
  totalBuyVolume: bigint;
  totalSellVolume: bigint;
  uniqueBuyerCount: number;
  creatorSellCount: number;
}

export interface TradeEntity {
  id: string;
  token_id: string;
  trader: string;
  isBuy: boolean;
  amountIn: bigint;
  amountOut: bigint;
  blockNumber: number;
  blockTimestamp: bigint;
  penaltyBps: number;
  /** Optional nested token fields (populated when TRADE_FRAGMENT joins Token) */
  token?: {
    id: string;
    name: string;
    symbol: string;
  } | null;
}

export interface ProfileEntity {
  id: string;
  createdAt: bigint;
  tokenCount: number;
  graduatedCount: number;
  totalBuyVolume: bigint;
  totalSellVolume: bigint;
}

export interface MarketIndexEntity {
  id: string;
  totalYesMON: bigint;
  totalNoMON: bigint;
  resolved: boolean;
  outcome: boolean | null;
  cancelled: boolean;
  closeTime: bigint;
  createdAt: bigint;
  resolvedAt: bigint | null;
}

export interface BetIndexEntity {
  id: string;
  market_id: string;
  bettor: string;
  isYes: boolean;
  amount: bigint;
  lastBetAt: bigint;
}

export interface ClaimIndexEntity {
  id: string;
  market_id: string;
  claimant: string;
  amount: bigint;
  claimedAt: bigint;
}

export interface FeeEventEntity {
  id: string;
  token: string;
  totalAmount: bigint;
  creatorShare: bigint;
  lpShare: bigint;
  buybackShare: bigint;
  blockTimestamp: bigint;
}

export interface VaultExecutionEntity {
  id: string;
  vault: string;
  vaultType: string; // "buyback" | "lp"
  token: string;
  monSpent: bigint;
  tokensResult: bigint;
  blockTimestamp: bigint;
  blockNumber: bigint;
}

export interface EnvioProfileResponse {
  Profile_by_pk?: ProfileEntity | null;
  Token: TokenEntity[];
  Trade: TradeEntity[];
}

/* ──────────────────────────────────────────────────────────────────────────────── */
/* GraphQL Fragments                                                               */
/* ──────────────────────────────────────────────────────────────────────────────── */

const PROFILE_FRAGMENT = gql`
  fragment ProfileFields on Profile {
    id
    createdAt
    tokenCount
    graduatedCount
    totalBuyVolume
    totalSellVolume
  }
`;

const TOKEN_FRAGMENT = gql`
  fragment TokenFields on Token {
    id
    creator
    name
    symbol
    curve
    virtualMon
    virtualTokens
    targetTokenAmount
    startTime
    startBlock
    realMon
    soldTokens
    graduated
    createdAt
    graduatedAt
    buyCount
    sellCount
    totalBuyVolume
    totalSellVolume
    uniqueBuyerCount
    creatorSellCount
  }
`;

const TRADE_FRAGMENT = gql`
  fragment TradeFields on Trade {
    id
    token_id
    token {
      id
      name
      symbol
    }
    trader
    isBuy
    amountIn
    amountOut
    blockNumber
    blockTimestamp
    penaltyBps
  }
`;

/* ──────────────────────────────────────────────────────────────────────────────── */
/* Query Strings (exported for use with graphql-request)                            */
/* NOTE: Envio v3 uses PascalCase query roots (Token, Token_by_pk, Trade, Profile) */
/* ──────────────────────────────────────────────────────────────────────────────── */

export const QUERY_ALL_TOKENS = gql`
  query GetAllTokens($limit: Int, $offset: Int, $orderBy: [Token_order_by!], $where: Token_bool_exp) {
    Token(limit: $limit, offset: $offset, order_by: $orderBy, where: $where) {
      ...TokenFields
    }
  }
  ${TOKEN_FRAGMENT}
`;

export const QUERY_TOKEN = gql`
  query GetToken($id: String!) {
    Token_by_pk(id: $id) {
      ...TokenFields
    }
  }
  ${TOKEN_FRAGMENT}
`;

export const QUERY_TRADES_BY_TOKEN = gql`
  query GetTradesByToken($tokenId: String!, $limit: Int!) {
    Trade(
      where: { token_id: { _eq: $tokenId } }
      order_by: { blockTimestamp: desc }
      limit: $limit
    ) {
      ...TradeFields
    }
  }
  ${TRADE_FRAGMENT}
`;

export const QUERY_PROFILE = gql`
  query GetProfile($address: String!) {
    Profile_by_pk(id: $address) {
      ...ProfileFields
    }
  }
  ${PROFILE_FRAGMENT}
`;

export const QUERY_PROFILE_SCORE = gql`
  query GetProfileScore($address: String!) {
    Profile_by_pk(id: $address) {
      ...ProfileFields
    }
    Token(where: { creator: { _eq: $address } }) {
      ...TokenFields
    }
    Trade(
      where: { trader: { _eq: $address } }
      order_by: { blockTimestamp: asc }
    ) {
      ...TradeFields
    }
  }
  ${PROFILE_FRAGMENT}
  ${TOKEN_FRAGMENT}
  ${TRADE_FRAGMENT}
`;

export const QUERY_ALL_PROFILES = gql`
  query GetAllProfiles {
    Profile {
      ...ProfileFields
    }
  }
  ${PROFILE_FRAGMENT}
`;

export const QUERY_LEADERBOARD = gql`
  query GetLeaderboard($limit: Int!) {
    Profile(
      order_by: { graduatedCount: desc }
      limit: $limit
    ) {
      ...ProfileFields
    }
  }
  ${PROFILE_FRAGMENT}
`;

export const QUERY_RECENT_TRADES = gql`
  query GetRecentTrades($limit: Int!) {
    Trade(
      order_by: { blockTimestamp: desc }
      limit: $limit
    ) {
      ...TradeFields
    }
  }
  ${TRADE_FRAGMENT}
`;

/**
 * Earliest trade for each token in the last 24h. Used as a reference price
 * for computing 24h percentage change without requiring stored snapshots.
 *
 * Envio does not support `_in` with `_gte` composite filters across many IDs
 * in one query for dynamic lists, so callers iterate per token or keep limit
 * high enough to capture all relevant trades. This query is intentionally
 * simple and additive only.
 *
 * @deprecated Prefer QUERY_TRADES_24H_BATCH — this per-token query caused an
 * N+1 request pattern (one GraphQL round-trip per displayed token, up to 60,
 * every 15s) on the home/discover grids. Kept only for the single-token case.
 */
export const QUERY_TRADES_24H = gql`
  query GetTrades24h($since: numeric!, $tokenId: String!, $limit: Int!) {
    Trade(
      where: { blockTimestamp: { _gte: $since }, token_id: { _eq: $tokenId } }
      order_by: { blockTimestamp: asc }
      limit: $limit
    ) {
      ...TradeFields
    }
  }
  ${TRADE_FRAGMENT}
`;

/**
 * Batched 24h reference-price query — fetches trades since `$since` for ALL
 * `$tokenIds` in ONE request (Envio supports `_in` combined with other
 * filters). Callers reduce client-side to the earliest trade per token.
 * Replaces the N+1 pattern of firing QUERY_TRADES_24H once per token.
 *
 * `limit` should be generous enough to capture the earliest trade for every
 * token in the list (trades ordered ASC, so the first N per token appear
 * before later ones, but a single flat limit can't guarantee per-token
 * coverage on very active tokens — acceptable tradeoff: worst case a very
 * high-volume token's 24h-change badge falls back to neutral).
 */
export const QUERY_TRADES_24H_BATCH = gql`
  query GetTrades24hBatch($since: numeric!, $tokenIds: [String!]!, $limit: Int!) {
    Trade(
      where: { blockTimestamp: { _gte: $since }, token_id: { _in: $tokenIds } }
      order_by: { blockTimestamp: asc }
      limit: $limit
    ) {
      ...TradeFields
    }
  }
  ${TRADE_FRAGMENT}
`;

/** Most recent trades first, with a stable database tie-breaker. The chart
 * restores actual block/log order before deriving the first and last OHLC prices. */
export const QUERY_CHART_TRADES = gql`
  query GetChartTrades($tokenId: String!, $limit: Int!) {
    Trade(
      where: { token_id: { _eq: $tokenId } }
      order_by: [{ blockTimestamp: desc }, { blockNumber: desc }, { id: desc }]
      limit: $limit
    ) {
      id
      trader
      isBuy
      amountIn
      amountOut
      blockNumber
      blockTimestamp
    }
  }
`;

/**
 * Fetches all trader addresses for a token (deduplicated on the client).
 * Uses a high limit to capture every wallet that has ever traded.
 * Balance is determined on-chain via balanceOf multicall.
 */
export const QUERY_TRADERS_BY_TOKEN = gql`
  query GetTradersByToken($tokenId: String!, $limit: Int!) {
    Trade(
      where: { token_id: { _eq: $tokenId } }
      order_by: { blockTimestamp: desc }
      limit: $limit
    ) {
      trader
    }
  }
`;

/* ──────────────────────────────────────────────────────────────────────────────── */
/* Prediction Market Queries                                                       */
/* ──────────────────────────────────────────────────────────────────────────────── */

const MARKET_FRAGMENT = gql`
  fragment MarketFields on Market {
    id
    totalYesMON
    totalNoMON
    resolved
    outcome
    cancelled
    closeTime
    createdAt
    resolvedAt
  }
`;

const BET_FRAGMENT = gql`
  fragment BetFields on Bet {
    id
    market_id
    bettor
    isYes
    amount
    lastBetAt
  }
`;

const CLAIM_FRAGMENT = gql`
  fragment ClaimFields on Claim {
    id
    market_id
    claimant
    amount
    claimedAt
  }
`;

/**
 * Fetches all prediction markets from the indexer. Used for historical/resolved
 * views and leaderboards. Live odds and user positions still come from on-chain
 * multicalls in useAllMarkets/useMarket.
 */
export const QUERY_ALL_MARKETS = gql`
  query GetAllMarkets($limit: Int, $offset: Int, $orderBy: [Market_order_by!], $where: Market_bool_exp) {
    Market(limit: $limit, offset: $offset, order_by: $orderBy, where: $where) {
      ...MarketFields
    }
  }
  ${MARKET_FRAGMENT}
`;

/**
 * Fetches a single prediction market by token address.
 */
export const QUERY_MARKET = gql`
  query GetMarket($id: String!) {
    Market_by_pk(id: $id) {
      ...MarketFields
    }
  }
  ${MARKET_FRAGMENT}
`;

/**
 * Fetches all bets for a market, ordered by amount descending. Used for
 * "top bettors" leaderboards.
 */
export const QUERY_BETS_BY_MARKET = gql`
  query GetBetsByMarket($marketId: String!, $limit: Int!) {
    Bet(
      where: { market_id: { _eq: $marketId } }
      order_by: { amount: desc }
      limit: $limit
    ) {
      ...BetFields
    }
  }
  ${BET_FRAGMENT}
`;

/**
 * Fetches all bets placed by a specific wallet address. Used for "My Positions"
 * views across all markets.
 */
export const QUERY_MY_BETS = gql`
  query GetMyBets($bettor: String!, $limit: Int!) {
    Bet(
      where: { bettor: { _eq: $bettor } }
      order_by: { lastBetAt: desc }
      limit: $limit
    ) {
      ...BetFields
    }
  }
  ${BET_FRAGMENT}
`;

/**
 * Fetches all winnings claims for a market. Used for "recent winners" displays.
 */
export const QUERY_CLAIMS_BY_MARKET = gql`
  query GetClaimsByMarket($marketId: String!, $limit: Int!) {
    Claim(
      where: { market_id: { _eq: $marketId } }
      order_by: { claimedAt: desc }
      limit: $limit
    ) {
      ...ClaimFields
    }
  }
  ${CLAIM_FRAGMENT}
`;

/* ──────────────────────────────────────────────────────────────────────────────── */
/* Profile Holdings & Creator Fees Queries                                         */
/* ──────────────────────────────────────────────────────────────────────────────── */

const FEE_EVENT_FRAGMENT = gql`
  fragment FeeEventFields on FeeEvent {
    id
    token
    totalAmount
    creatorShare
    lpShare
    buybackShare
    blockTimestamp
  }
`;

/**
 * Fetches all trades placed by a specific wallet address, ordered by timestamp
 * descending. Used to compute token holdings (aggregate buys/sells per token)
 * and to power the "Activity" tab on the profile page.
 */
export const QUERY_TRADES_BY_TRADER = gql`
  query GetTradesByTrader($trader: String!, $limit: Int!) {
    Trade(
      where: { trader: { _eq: $trader } }
      order_by: { blockTimestamp: desc }
      limit: $limit
    ) {
      ...TradeFields
    }
  }
  ${TRADE_FRAGMENT}
`;

/**
 * Fetches all FeeEvents for a list of token addresses. Used to compute
 * creator fees distributed per token on the profile page.
 *
 * Envio supports `_in` filtering on string fields, so we can fetch all
 * FeeEvents for a creator's tokens in one query.
 */
export const QUERY_FEE_EVENTS_BY_TOKENS = gql`
  query GetFeeEventsByTokens($tokenIds: [String!]!, $limit: Int!) {
    FeeEvent(
      where: { token: { _in: $tokenIds } }
      order_by: { blockTimestamp: desc }
      limit: $limit
    ) {
      ...FeeEventFields
    }
  }
  ${FEE_EVENT_FRAGMENT}
`;

/**
 * Fetches all FeeEvents for a single token. Used to show fee breakdown
 * on the token detail page (future use).
 */
export const QUERY_FEE_EVENTS_BY_TOKEN = gql`
  query GetFeeEventsByToken($tokenId: String!, $limit: Int!) {
    FeeEvent(
      where: { token: { _eq: $tokenId } }
      order_by: { blockTimestamp: desc }
      limit: $limit
    ) {
      ...FeeEventFields
    }
  }
  ${FEE_EVENT_FRAGMENT}
`;

/**
 * Fetches all VaultExecution events for a single token — the actual automated
 * buyback-and-burn and LP-deepening executions. Used to show real execution
 * history ("Executed N times", "Total burned", "Last executed") in the Fee
 * Overview modal.
 */
export const QUERY_VAULT_EXECUTIONS_BY_TOKEN = gql`
  query GetVaultExecutionsByToken($tokenId: String!, $limit: Int!) {
    VaultExecution(
      where: { token: { _eq: $tokenId } }
      order_by: { blockTimestamp: desc }
      limit: $limit
    ) {
      id
      vault
      vaultType
      token
      monSpent
      tokensResult
      blockTimestamp
      blockNumber
    }
  }
`;
