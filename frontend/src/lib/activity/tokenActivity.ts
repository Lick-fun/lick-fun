export const TRADE_PAGE_SIZE = 10;
export const DEAD_ADDRESS = "0x000000000000000000000000000000000000dead";

export function transactionHash(tradeId: string) {
  return /^(0x[a-f0-9]{64})-\d+$/i.exec(tradeId)?.[1];
}

export interface TradeCursor {
  id: string;
  blockNumber: number;
  blockTimestamp: string;
}

export function tradePageFilter(tokenId: string, before?: TradeCursor) {
  const token_id = { _eq: tokenId.toLowerCase() };
  if (!before) return { token_id };
  const time = { _eq: before.blockTimestamp };
  return { token_id, _or: [
    { blockTimestamp: { _lt: before.blockTimestamp } },
    { blockTimestamp: time, blockNumber: { _lt: before.blockNumber } },
    { blockTimestamp: time, blockNumber: { _eq: before.blockNumber }, id: { _lt: before.id } },
  ] };
}

export const isAddress = (value: string | null | undefined): value is `0x${string}` =>
  !!value && /^0x[a-f0-9]{40}$/i.test(value) && !/^0x0{40}$/i.test(value);

export function holderCandidates(addresses: (string | undefined | null)[]) {
  return Array.from(new Set(addresses.filter(isAddress).map(address => address.toLowerCase() as `0x${string}`))).sort();
}
