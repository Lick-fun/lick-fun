import { GraphQLClient } from "graphql-request";

export const DEFAULT_ENVIO_URL = "https://indexer.dev.hyperindex.xyz/6dab24c/v1/graphql";

export function getGraphQLClient(): GraphQLClient {
  const url = process.env.NEXT_PUBLIC_ENVIO_GRAPHQL_URL || DEFAULT_ENVIO_URL;
  return new GraphQLClient(url);
}
