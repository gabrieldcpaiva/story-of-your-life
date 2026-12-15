import { NextResponse } from "next/server";
import { handleStoryRequest } from "@/lib/story/handle";
import { LIMITS } from "@/lib/story/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > LIMITS.requestBodyBytes) {
    return NextResponse.json(
      { ok: false, error: { code: "too_large", message: "The request is too large." } },
      { status: 413 },
    );
  }

  const body = await request.text();
  const { status, body: payload } = await handleStoryRequest(body, { signal: request.signal });
  const headers: Record<string, string> = { "Cache-Control": "no-store" };
  if (!payload.ok && payload.retryAfterSec) headers["Retry-After"] = String(payload.retryAfterSec);
  return NextResponse.json(payload, { status, headers });
}
