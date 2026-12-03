import { NextResponse } from "next/server";
import { getLickHolderCandidates } from "@/lib/server/lickHolderCandidates";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await getLickHolderCandidates(), {
    headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=60" },
  });
}
