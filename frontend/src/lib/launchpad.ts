/**
 * Launch-pad gating rules.
 *
 * Until the founder token graduates, the platform lists the founder token and
 * nothing else. When it graduates the launch pad opens, and every token created
 * before that moment stays hidden permanently — only launches made after the
 * pad opens appear.
 *
 * Kept pure and dependency-free so the rules can be unit tested and reused by
 * both client components and the server-rendered sitemap.
 *
 * Live progress comes from the founder token's indexed `realMon`; when it
 * graduates the gate opens on the next data refresh — no redeploy needed.
 */

/** Founder token (LICK) — env override, with the deployed mainnet address as fallback. */
export const FOUNDER_TOKEN_ADDRESS = (
  process.env.NEXT_PUBLIC_FOUNDER_TOKEN_ADDRESS ||
  "0x0236787a1baaeed46a123fa264a2355eed11d151"
).toLowerCase();

export const GRADUATION_THRESHOLD_MON = 100_000;

export interface LaunchpadTokenLike {
  id: string;
  createdAt: bigint;
}

export interface FounderTokenLike {
  id?: string;
  createdAt: bigint;
  graduated: boolean;
  graduatedAt?: bigint | null;
}

/** The launch pad opens exactly when the founder token graduates. */
export function isLaunchpadOpen(founder: FounderTokenLike | null | undefined): boolean {
  return founder?.graduated === true;
}

export function isFounderToken(id: string): boolean {
  return id.toLowerCase() === FOUNDER_TOKEN_ADDRESS;
}

/**
 * Whether a token belongs on the platform.
 *
 * - The founder token is always listed.
 * - Before graduation nothing else is listed.
 * - After graduation, tokens created before the pad opened stay hidden for good.
 */
export function isTokenListed(
  token: LaunchpadTokenLike,
  founder: FounderTokenLike | null | undefined,
): boolean {
  if (isFounderToken(token.id)) return true;
  if (!isLaunchpadOpen(founder) || !founder) return false;
  const openedAt = founder.graduatedAt ?? founder.createdAt;
  return token.createdAt > openedAt;
}

/** Filter an arbitrary token list down to what the platform should show. */
export function listedTokens<T extends LaunchpadTokenLike>(
  tokens: readonly T[],
  founder: FounderTokenLike | null | undefined,
): T[] {
  return tokens.filter((token) => isTokenListed(token, founder));
}

/** Founder progress toward graduation, clamped to 0–100 with one decimal. */
export function launchpadProgress(realMonWei: bigint): number {
  const value = Number(realMonWei) / 1e18;
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(100, Math.round((value / GRADUATION_THRESHOLD_MON) * 1000) / 10);
}

/** MON raised so far, rounded down to a whole MON for display. */
export function raisedMon(realMonWei: bigint): number {
  const value = Number(realMonWei) / 1e18;
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** Short, reusable status line for the gate notices. */
export function launchpadStatusLine(realMonWei: bigint): string {
  return `${launchpadProgress(realMonWei).toFixed(1)}% of the way to ${GRADUATION_THRESHOLD_MON.toLocaleString("en-US")} MON`;
}
