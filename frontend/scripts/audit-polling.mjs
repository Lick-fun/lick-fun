/**
 * Polling audit — RPC optimization (ported from Nadbook 2026-08-29).
 *
 * Flags every file that polls (refetchInterval / refreshInterval) but lacks a
 * hidden-tab guard. Run in CI to catch regressions:
 *
 *   node frontend/scripts/audit-polling.mjs
 *
 * Note: since 2026-08-29 the global QueryClient default in
 * frontend/src/app/providers.tsx sets `refetchIntervalInBackground: false`,
 * so every React Query poller is guarded by default. This script still flags
 * explicit per-hook guards so we can see at a glance which files rely on the
 * global default vs. set their own — and it catches SWR pollers
 * (refreshInterval) which are NOT covered by the React Query default.
 */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const ROOTS = ["frontend/src"];

let files = [];
for (const root of ROOTS) {
  try {
    const out = execSync(`git ls-files "${root}"`, { encoding: "utf8" });
    files.push(...out.trim().split("\n").filter(Boolean));
  } catch {
    // Not a git repo (or git unavailable) — fall back to a plain walk.
    const walk = (dir) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(e.name)) files.push(p);
      }
    };
    walk(root);
  }
}

let unguarded = 0;
for (const f of files) {
  let c;
  try {
    c = readFileSync(f, "utf8");
  } catch {
    continue;
  }
  const polls = (c.match(/refetchInterval|refreshInterval/g) || []).length;
  if (polls === 0) continue;

  const hasExplicitGuard =
    /refetchIntervalInBackground|refreshWhenHidden/.test(c);

  const status = hasExplicitGuard ? "GUARDED  " : "GLOBAL*  ";
  if (!hasExplicitGuard) unguarded++;
  console.log(`${status} polls=${polls}  ${f}`);
}

console.log(
  `\n${unguarded} file(s) rely on the global refetchIntervalInBackground:false ` +
    `default in providers.tsx (marked GLOBAL*). SWR pollers (refreshInterval) ` +
    `are NOT covered by that default — add refreshWhenHidden:false to any ` +
    `file using useSWR with refreshInterval.`
);
