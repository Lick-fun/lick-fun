"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useConfig } from "wagmi";
import { getBlock, multicall } from "wagmi/actions";
import { erc20Abi } from "viem";
import { DEAD_ADDRESS, holderCandidates, isAddress } from "@/lib/activity/tokenActivity";
import { LICK_MAINNET_TOKEN, readIndexedHolderCandidates } from "@/lib/activity/holderDiscovery";

type Backfill = { throughBlock: number; addresses: string[] };

export function useTokenHolders({ tokenId, enabled, chainId, knownAddresses, curveAddress, pairAddress, priceMon, monUsdPrice, mock }:
  { tokenId: string; enabled: boolean; chainId: number; knownAddresses: string[]; curveAddress?: string | null;
    pairAddress?: string | null; priceMon?: number; monUsdPrice?: number | null; mock: boolean }) {
  const token = tokenId.toLowerCase();
  const config = useConfig();
  const canRead = enabled && isAddress(token) && !mock;
  const backfill = useQuery({
    queryKey: ["lick-mainnet-backfill"],
    enabled: canRead && chainId === 143 && token === LICK_MAINNET_TOKEN,
    queryFn: async ({ signal }): Promise<Backfill> => {
      const response = await fetch("/api/lick-holder-candidates", { signal });
      if (!response.ok) throw new Error("Couldn’t load the LICK transfer backfill");
      return response.json();
    },
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
  const candidates = useQuery({
    queryKey: ["holder-transfer-candidates", chainId, token],
    enabled: canRead,
    queryFn: ({ signal }) => readIndexedHolderCandidates(token, signal),
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
  const addresses = useMemo(() => holderCandidates([
    ...knownAddresses, ...(candidates.data ?? []), ...(backfill.data?.addresses ?? []),
    DEAD_ADDRESS, curveAddress, pairAddress,
  ]), [knownAddresses, candidates.data, backfill.data, curveAddress, pairAddress]);
  const balances = useQuery({
    queryKey: ["verified-holder-balances", chainId, token, addresses],
    enabled: canRead && !backfill.isLoading && !candidates.isLoading,
    queryFn: async ({ signal }) => {
      if (!isAddress(token)) throw new Error("Invalid token address");
      const { number: blockNumber } = await getBlock(config, { chainId, blockTag: "finalized" });
      const tokenContract = { address: token, abi: erc20Abi } as const;
      const contracts = [
        { ...tokenContract, functionName: "totalSupply" as const },
        ...addresses.map(address => ({ ...tokenContract, functionName: "balanceOf" as const, args: [address] as const })),
      ];
      // Limit concurrent RPC calls for tokens with many historical recipients.
      // All calls use the same block, so transfers during the scan cannot
      // make the supply reconciliation falsely report a complete list.
      const results = [];
      for (let i = 0; i < contracts.length; i += 100) {
        signal.throwIfAborted();
        results.push(...await multicall(config, { chainId, blockNumber, contracts: contracts.slice(i, i + 100) }));
      }
      return results;
    },
    staleTime: 30_000,
    refetchInterval: 45_000,
  });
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

  return { ...result, isLoading: enabled && (backfill.isLoading || candidates.isLoading || balances.isLoading),
    isError: balances.isError || result.failed === addresses.length,
    retry: () => {
      if (chainId === 143 && token === LICK_MAINNET_TOKEN) void backfill.refetch();
      void candidates.refetch();
      void balances.refetch();
    } };
}
