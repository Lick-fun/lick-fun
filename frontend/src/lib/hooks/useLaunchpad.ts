"use client";

import { useCallback } from "react";
import { useToken } from "./useData";
import {
  FOUNDER_TOKEN_ADDRESS,
  isTokenListed,
  launchpadProgress,
  launchpadStatusLine,
  raisedMon,
  type LaunchpadTokenLike,
} from "@/lib/launchpad";

/**
 * Reads the founder token and derives the launch-pad state.
 *
 * `useToken` is shared through react-query with the token detail page, so this
 * costs no extra request on pages that already load the founder token.
 */
export function useLaunchpad() {
  const query = useToken(FOUNDER_TOKEN_ADDRESS);
  const founder = query.data ?? null;
  const open = founder?.graduated === true;

  const filterTokens = useCallback(
    <T extends LaunchpadTokenLike>(tokens: readonly T[]) =>
      tokens.filter((token) => isTokenListed(token, founder)),
    [founder],
  );

  return {
    founder,
    open,
    isLoading: query.isLoading,
    progress: founder ? launchpadProgress(founder.realMon) : 0,
    raisedMon: founder ? raisedMon(founder.realMon) : 0,
    statusLine: founder ? launchpadStatusLine(founder.realMon) : "",
    filterTokens,
  };
}
