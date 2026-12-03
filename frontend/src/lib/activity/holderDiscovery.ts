import { gql } from "graphql-request";
import { getGraphQLClient } from "../graphql/client";

export const LICK_MAINNET_TOKEN = "0x0236787a1baaeed46a123fa264a2355eed11d151";
const BATCH = 250;
const query = gql`
  query GetHolderCandidates($token: String!, $after: String!, $limit: Int!) {
    HolderCandidate(where: { tokenAddress: { _eq: $token }, id: { _gt: $after } }, order_by: { id: asc }, limit: $limit) {
      id
      holderAddress
    }
  }
`;

type Candidate = { id: string; holderAddress: string };

export async function readIndexedHolderCandidates(token: string, signal: AbortSignal) {
  const client = getGraphQLClient();
  const addresses: string[] = [];
  let after = "";
  try {
    while (true) {
      const { HolderCandidate: rows } = await client.request<{ HolderCandidate: Candidate[] }>({
        document: query, variables: { token, after, limit: BATCH }, signal,
      });
      addresses.push(...rows.map(row => row.holderAddress));
      if (rows.length < BATCH) return addresses;
      const next = rows[rows.length - 1].id;
      if (next <= after) throw new Error("Holder candidate cursor did not advance");
      after = next;
    }
  } catch (error) {
    // Before the transfer backfill is deployed, other discovery sources still work.
    if (error instanceof Error && /field ['"]HolderCandidate['"] not found/i.test(error.message)) return [];
    throw error;
  }
}
