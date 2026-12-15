import { describe, expect, it } from "vitest";
import { handleStoryRequest } from "@/lib/story/handle";
import { DemoWriter } from "@/lib/story/providers/demo";
import { WriterError, type StoryWriter } from "@/lib/story/providers/types";
import { DEFAULT_SETTINGS, LIMITS, type ProviderStatus } from "@/lib/story/types";

const signal = () => new AbortController().signal;
const body = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({ action: "create", settings: DEFAULT_SETTINGS, ...overrides });

function fakeWriter(
  impl: () => Promise<{ title: string | null; text: string }>,
  status: Partial<ProviderStatus> = {},
): StoryWriter {
  return {
    status: {
      id: "openai-compatible",
      label: "Fake live",
      live: true,
      configured: true,
      model: "fake",
      message: "",
      ...status,
    },
    write: impl,
  };
}

describe("handleStoryRequest", () => {
  it("returns a demo story with provider metadata", async () => {
    const res = await handleStoryRequest(body(), { signal: signal(), writer: new DemoWriter() });
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    if (res.body.ok) {
      expect(res.body.provider.live).toBe(false);
      expect(res.body.result.text.length).toBeGreaterThan(100);
    }
  });

  it("rejects invalid JSON", async () => {
    const res = await handleStoryRequest("{nope", { signal: signal(), writer: new DemoWriter() });
    expect(res.status).toBe(400);
    expect(res.body.ok).toBe(false);
  });

  it("returns field-level validation errors", async () => {
    const res = await handleStoryRequest(body({ settings: { genre: "Opera" } }), {
      signal: signal(),
      writer: new DemoWriter(),
    });
    expect(res.status).toBe(400);
    if (!res.body.ok) expect(res.body.error.errors?.genre).toBeTruthy();
  });

  it("rejects oversized bodies before parsing", async () => {
    const huge = JSON.stringify({
      action: "create",
      settings: { premise: "x".repeat(LIMITS.requestBodyBytes) },
    });
    const res = await handleStoryRequest(huge, { signal: signal(), writer: new DemoWriter() });
    expect(res.status).toBe(413);
  });

  it("maps a not-configured writer to 503", async () => {
    const writer = fakeWriter(async () => {
      throw new WriterError("not_configured", "not set up");
    });
    const res = await handleStoryRequest(body(), { signal: signal(), writer });
    expect(res.status).toBe(503);
  });

  it("maps rate limits to 429 with retryAfterSec", async () => {
    const writer = fakeWriter(async () => {
      throw new WriterError("rate_limited", "slow down", 9);
    });
    const res = await handleStoryRequest(body(), { signal: signal(), writer });
    expect(res.status).toBe(429);
    expect(res.body.ok === false && res.body.retryAfterSec).toBe(9);
  });

  it("maps timeouts to 504 and upstream failures to 502", async () => {
    const timeout = await handleStoryRequest(body(), {
      signal: signal(),
      writer: fakeWriter(async () => {
        throw new WriterError("timeout", "slow");
      }),
    });
    expect(timeout.status).toBe(504);
    const upstream = await handleStoryRequest(body(), {
      signal: signal(),
      writer: fakeWriter(async () => {
        throw new WriterError("upstream", "bad");
      }),
    });
    expect(upstream.status).toBe(502);
  });

  it("hides unexpected error details behind a generic message", async () => {
    const writer = fakeWriter(async () => {
      throw new Error("secret internal detail sk-abc");
    });
    const res = await handleStoryRequest(body(), { signal: signal(), writer });
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain("sk-abc");
  });

  it("normalises live output: extracts the title and strips markdown", async () => {
    const writer = fakeWriter(async () => ({
      title: null,
      text: "Title: The Glass Harbor\n\n**Maren** stepped onto the pier.\n\n## Later\n\nThe tide turned.",
    }));
    const res = await handleStoryRequest(body(), { signal: signal(), writer });
    expect(res.status).toBe(200);
    if (res.body.ok) {
      expect(res.body.result.title).toBe("The Glass Harbor");
      expect(res.body.result.text).toBe(
        "Maren stepped onto the pier.\n\nLater\n\nThe tide turned.",
      );
      expect(res.body.provider.live).toBe(true);
    }
  });

  it("treats an empty live response as invalid output", async () => {
    const writer = fakeWriter(async () => ({ title: null, text: "   " }));
    const res = await handleStoryRequest(body(), { signal: signal(), writer });
    expect(res.status).toBe(502);
  });

  it("returns no title for rewrites", async () => {
    const writer = fakeWriter(async () => ({ title: "Ignored", text: "Rewritten paragraph." }));
    const res = await handleStoryRequest(body({ action: "rewrite", text: "Original paragraph." }), {
      signal: signal(),
      writer,
    });
    if (res.body.ok) expect(res.body.result.title).toBeNull();
  });
});
