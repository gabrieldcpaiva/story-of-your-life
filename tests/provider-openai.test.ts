import { afterEach, describe, expect, it, vi } from "vitest";
import { OpenAICompatibleWriter } from "@/lib/story/providers/openai-compatible";
import { resolveWriter } from "@/lib/story/providers";
import { DEFAULT_SETTINGS } from "@/lib/story/types";
import type { WriterInput } from "@/lib/story/providers/types";

const SECRET = "sk-test-secret-value-123";

const input: WriterInput = { action: "create", settings: { ...DEFAULT_SETTINGS }, seed: 5 };

function writer(timeoutMs = 5000) {
  return new OpenAICompatibleWriter({
    baseUrl: "https://llm.example.test/v1/",
    apiKey: SECRET,
    model: "test-model",
    timeoutMs,
  });
}

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
    ...init,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("OpenAICompatibleWriter", () => {
  it("posts to the chat completions endpoint with the key in the Authorization header only", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ choices: [{ message: { content: "Title: Test\n\nHello there." } }] }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const out = await writer().write(input, new AbortController().signal);

    expect(out.text).toContain("Hello there.");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://llm.example.test/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${SECRET}`);
    const body = JSON.parse(String(init.body)) as {
      model: string;
      stream: boolean;
      messages: unknown[];
    };
    expect(body.model).toBe("test-model");
    expect(body.stream).toBe(false);
    expect(body.messages.length).toBe(2);
    expect(String(init.body)).not.toContain(SECRET);
  });

  it("maps HTTP 429 to rate_limited with Retry-After", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () => new Response("slow down", { status: 429, headers: { "Retry-After": "12" } }),
      ),
    );
    await expect(writer().write(input, new AbortController().signal)).rejects.toMatchObject({
      code: "rate_limited",
      retryAfterSec: 12,
    });
  });

  it("maps 401 to auth without echoing the key", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(`bad key ${SECRET}`, { status: 401 })),
    );
    const error = await writer()
      .write(input, new AbortController().signal)
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "auth" });
    expect(String((error as Error).message)).not.toContain(SECRET);
  });

  it("maps 5xx to upstream", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("boom", { status: 503 })),
    );
    await expect(writer().write(input, new AbortController().signal)).rejects.toMatchObject({
      code: "upstream",
    });
  });

  it("reports an empty completion as invalid_output", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ choices: [{ message: { content: "   " } }] })),
    );
    await expect(writer().write(input, new AbortController().signal)).rejects.toMatchObject({
      code: "invalid_output",
    });
  });

  it("reports unreadable JSON as invalid_output", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>", { status: 200 })),
    );
    await expect(writer().write(input, new AbortController().signal)).rejects.toMatchObject({
      code: "invalid_output",
    });
  });

  it("reports a network failure safely", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    await expect(writer().write(input, new AbortController().signal)).rejects.toMatchObject({
      code: "network",
    });
  });

  it("reports a timeout as timeout", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () => {
              const err = new Error("timed out");
              err.name = "TimeoutError";
              reject(err);
            });
          }),
      ),
    );
    await expect(writer(20).write(input, new AbortController().signal)).rejects.toMatchObject({
      code: "timeout",
    });
  });

  it("reports a caller cancellation as aborted", async () => {
    const controller = new AbortController();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () =>
              reject(new DOMException("aborted", "AbortError")),
            );
          }),
      ),
    );
    const pending = writer().write(input, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: "aborted" });
  });
});

describe("resolveWriter", () => {
  it("defaults to the demo writer with no environment", () => {
    expect(resolveWriter({}).status.id).toBe("demo");
    expect(resolveWriter({}).status.live).toBe(false);
  });

  it("reports missing live-provider settings by name, not value", async () => {
    const w = resolveWriter({ STORY_PROVIDER: "openai-compatible", STORY_API_KEY: SECRET });
    expect(w.status.configured).toBe(false);
    expect(w.status.message).toContain("STORY_API_BASE_URL");
    expect(w.status.message).toContain("STORY_MODEL");
    expect(w.status.message).not.toContain(SECRET);
    await expect(w.write(input, new AbortController().signal)).rejects.toMatchObject({
      code: "not_configured",
    });
  });

  it("rejects non-http base URLs", () => {
    const w = resolveWriter({
      STORY_PROVIDER: "openai-compatible",
      STORY_API_BASE_URL: "file:///etc/passwd",
      STORY_API_KEY: SECRET,
      STORY_MODEL: "m",
    });
    expect(w.status.configured).toBe(false);
  });

  it("builds a configured live writer when everything is set", () => {
    const w = resolveWriter({
      STORY_PROVIDER: "openai-compatible",
      STORY_API_BASE_URL: "https://llm.example.test/v1",
      STORY_API_KEY: SECRET,
      STORY_MODEL: "m",
    });
    expect(w.status.configured).toBe(true);
    expect(w.status.live).toBe(true);
    expect(JSON.stringify(w.status)).not.toContain(SECRET);
  });

  it("rejects unknown provider names", () => {
    const w = resolveWriter({ STORY_PROVIDER: "magic" });
    expect(w.status.configured).toBe(false);
  });
});
