"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useReadContracts } from "wagmi";
import { gql } from "graphql-request";
import { erc20Abi } from "viem";
import { DEAD_ADDRESS, holderCandidates, isAddress } from "@/lib/activity/tokenActivity";
import { getGraphQLClient } from "@/lib/graphql/client";

const CANDIDATE_LIMIT = 2_000;
const BATCH = 250;
const QUERY_HOLDER_CANDIDATES = gql`
  query GetHolderCandidates($token: String!, $after: String!, $limit: Int!) {
    HolderCandidate(where: { tokenAddress: { _eq: $token }, id: { _gt: $after } }, order_by: { id: asc }, limit: $limit) {
      id
      holderAddress
    }
  }
`;

type Candidate = { id: string; holderAddress: string };

export function useTokenHolders({ tokenId, enabled, chainId, knownAddresses, curveAddress, pairAddress, priceMon, monUsdPrice, mock }:
  { tokenId: string; enabled: boolean; chainId: number; knownAddresses: string[]; curveAddress?: string | null;
    pairAddress?: string | null; priceMon?: number; monUsdPrice?: number | null; mock: boolean }) {
  const token = tokenId.toLowerCase();
  const candidates = useQuery({
    queryKey: ["holder-transfer-candidates", token],
    enabled: enabled && isAddress(token) && !mock,
    queryFn: async ({ signal }) => {
      const addresses: string[] = [];
      let after = "";
      const client = getGraphQLClient();
      try {
        while (addresses.length < CANDIDATE_LIMIT) {
          const { HolderCandidate } = await client.request<{ HolderCandidate: Candidate[] }>({
            document: QUERY_HOLDER_CANDIDATES, variables: { token, after, limit: BATCH }, signal,
          });
          addresses.push(...HolderCandidate.map(row => row.holderAddress));
          if (HolderCandidate.length < BATCH) break;
          after = HolderCandidate[HolderCandidate.length - 1].id;
        }
      } catch (error) {
        // Existing deployments do not yet have the transfer entity. Keep the
        // RPC-verified known holders available during an indexer backfill.
        if (!(error instanceof Error) || !/field ['"]HolderCandidate['"] not found/i.test(error.message)) throw error;
      }
      return addresses;
    },
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
  const addresses = useMemo(() => holderCandidates([
    ...knownAddresses, ...(candidates.data ?? []), DEAD_ADDRESS, curveAddress, pairAddress,
  ]), [knownAddresses, candidates.data, curveAddress, pairAddress]);
  const contracts = useMemo(() => {
    if (!isAddress(token)) return [];
    return [
      { address: token, abi: erc20Abi, functionName: "totalSupply" as const, chainId },
      ...addresses.map(address => ({ address: token, abi: erc20Abi,
        functionName: "balanceOf" as const, args: [address] as const, chainId })),
    ];
  }, [addresses, token, chainId]);
  const balances = useReadContracts({ contracts, query: {
    enabled: enabled && contracts.length > 0 && !mock,
    staleTime: 30_000,
    refetchInterval: 45_000,
  } });
  const result = useMemo(() => {
    const supply = balances.data?.[0]?.result;
    const holders = [];
    let checkedSupply = 0n;
    let failed = 0;
    if (balances.data) for (const [index, address] of addresses.entries()) {
      const balance = balances.data[index + 1]?.result;
      if (typeof balance !== "bigint") { failed++; continue; }
      if (balance === 0n) continue;
      checkedSupply += balance;
      const balanceFormatted = Number(balance) / 1e18;
      const valueMonFormatted = balanceFormatted * (priceMon ?? 0);
      holders.push({ address, balance, balanceFormatted, valueMonFormatted,
        pctOfSupply: typeof supply === "bigint" && supply > 0n ? Number(balance * 1_000_000n / supply) / 10_000 : null,
        valueUsd: monUsdPrice != null ? valueMonFormatted * monUsdPrice : null,
        isLp: address === pairAddress?.toLowerCase(), isCurve: address === curveAddress?.toLowerCase(),
        isBurned: address === DEAD_ADDRESS });
    }
    holders.sort((a, b) => a.balance === b.balance ? a.address.localeCompare(b.address) : a.balance > b.balance ? -1 : 1);
    return { holders, failed, covered: typeof supply === "bigint" && supply === checkedSupply && failed === 0 };
  }, [addresses, balances.data, priceMon, monUsdPrice, curveAddress, pairAddress]);

  return { ...result, isLoading: enabled && (candidates.isLoading || balances.isLoading),
    isError: balances.isError || result.failed === addresses.length,
    retry: () => { void candidates.refetch(); void balances.refetch(); } };
}
