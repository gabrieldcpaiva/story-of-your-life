import { NextResponse } from "next/server";
import { resolveWriter } from "@/lib/story/providers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Reports which writer is active. Never includes credentials or configuration values. */
export function GET() {
  const { status } = resolveWriter();
  return NextResponse.json({ provider: status }, { headers: { "Cache-Control": "no-store" } });
}
