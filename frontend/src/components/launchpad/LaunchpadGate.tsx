"use client";

import Link from "next/link";
import { ArrowRight, Lock } from "lucide-react";
import { useLaunchpad } from "@/lib/hooks/useLaunchpad";
import { FOUNDER_TOKEN_ADDRESS, GRADUATION_THRESHOLD_MON } from "@/lib/launchpad";

/**
 * "Launches open when LICK graduates" notice.
 *
 * `full` replaces the create form; `compact` sits above the token grids on the
 * home and discover pages. Renders nothing once the launch pad is open.
 */
export function LaunchpadGate({ variant = "compact" }: { variant?: "compact" | "full" }) {
  const { open, founder, progress, raisedMon, statusLine, isLoading } = useLaunchpad();
  if (open) return null;

  if (variant === "full") {
    return (
      <div className="mx-auto max-w-2xl px-5 pb-20 pt-10">
        <div className="rounded-2xl border border-figma-purple/25 bg-figma-card p-6 text-center shadow-[0_24px_70px_-45px_rgba(139,61,255,0.6)] sm:p-10">
          <span className="mx-auto flex size-12 items-center justify-center rounded-xl bg-figma-purple/15 text-figma-purple-soft">
            <Lock className="size-6" />
          </span>
          <h1 className="mt-5 font-display text-2xl font-extrabold tracking-tight text-figma-white sm:text-3xl">
            Launches open when $LICK graduates.
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-figma-muted">
            {isLoading || !founder
              ? "Checking the founder token's progress toward graduation."
              : `$LICK is ${statusLine}. The moment it graduates, the launch pad opens and anyone can create a token here.`}
          </p>

          {founder && (
            <div className="mx-auto mt-6 max-w-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-figma-muted">
                <span>{raisedMon.toLocaleString("en-US")} MON raised</span>
                <span className="text-figma-white">{GRADUATION_THRESHOLD_MON.toLocaleString("en-US")} MON</span>
              </div>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-figma-surface">
                <div
                  className="h-full rounded-full bg-figma-green transition-[width] duration-500"
                  style={{ width: `${Math.max(progress, 0.5)}%` }}
                />
              </div>
              <div className="mt-2 text-right text-xs font-bold text-figma-green">{progress.toFixed(1)}%</div>
            </div>
          )}

          <div className="mt-7 flex flex-col items-center justify-center gap-2 sm:flex-row">
            <Link
              href={`/token/${FOUNDER_TOKEN_ADDRESS}`}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-figma-purple px-5 py-3 text-sm font-extrabold text-figma-white transition-colors hover:bg-figma-purple-soft"
            >
              Follow $LICK <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/how-it-works"
              className="inline-flex items-center justify-center rounded-xl border border-figma-purple/25 px-5 py-3 text-sm font-bold text-figma-white transition-colors hover:bg-figma-purple/10"
            >
              How it works
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto mt-6 max-w-[1100px]">
      <div className="flex flex-col gap-3 rounded-xl border border-figma-purple/20 bg-figma-card/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <Lock className="mt-0.5 size-4 shrink-0 text-figma-purple-soft" />
          <p className="text-xs leading-relaxed text-figma-muted">
            <span className="font-bold text-figma-white">Launches open when $LICK graduates.</span>{" "}
            {founder ? `It is ${statusLine}.` : "The founder token is still on its bonding curve."}
          </p>
        </div>
        <Link
          href={`/token/${FOUNDER_TOKEN_ADDRESS}`}
          className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-figma-green hover:underline"
        >
          View $LICK <ArrowRight className="size-3.5" />
        </Link>
      </div>
    </div>
  );
}
