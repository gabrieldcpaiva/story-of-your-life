import { OpenAICompatibleWriter } from "./openai-compatible";
import { DemoWriter } from "./demo";
import { WriterError, type StoryWriter } from "./types";
import type { ProviderStatus } from "../types";

export { WriterError };
export type { StoryWriter, WriterInput, WriterOutput, WriterErrorCode } from "./types";

const DEFAULT_TIMEOUT_MS = 60_000;

/** Environment accessor shape; `process.env` satisfies it. Only STORY_* keys are read. */
export type ProviderEnv = Record<string, string | undefined>;

let cached: { key: string; writer: StoryWriter } | null = null;

/**
 * Chooses the story writer from server-side environment variables.
 * - STORY_PROVIDER unset or "demo": the demo writer (no credentials needed).
 * - STORY_PROVIDER="openai-compatible": requires base URL, key, and model. If any are missing,
 *   the returned writer reports itself as not configured instead of silently falling back.
 */
export function resolveWriter(env: ProviderEnv = process.env): StoryWriter {
  const choice = (env.STORY_PROVIDER ?? "demo").trim().toLowerCase() || "demo";
  const timeoutMs = Number(env.STORY_REQUEST_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;
  const cacheKey = [
    choice,
    env.STORY_API_BASE_URL,
    env.STORY_MODEL,
    env.STORY_API_KEY,
    timeoutMs,
  ].join("|");
  if (cached?.key === cacheKey) return cached.writer;

  let writer: StoryWriter;
  if (choice === "openai-compatible") {
    writer = openAICompatible(env, timeoutMs);
  } else if (choice === "demo") {
    writer = new DemoWriter();
  } else {
    writer = notConfigured(
      `STORY_PROVIDER must be "demo" or "openai-compatible" (got "${choice}").`,
    );
  }
  cached = { key: cacheKey, writer };
  return writer;
}

function openAICompatible(env: ProviderEnv, timeoutMs: number): StoryWriter {
  const baseUrl = env.STORY_API_BASE_URL?.trim() ?? "";
  const apiKey = env.STORY_API_KEY?.trim() ?? "";
  const model = env.STORY_MODEL?.trim() ?? "";
  const missing = [
    !baseUrl && "STORY_API_BASE_URL",
    !apiKey && "STORY_API_KEY",
    !model && "STORY_MODEL",
  ].filter(Boolean);
  if (missing.length) {
    return notConfigured(`Live provider selected but missing: ${missing.join(", ")}.`);
  }
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    return notConfigured("STORY_API_BASE_URL is not a valid URL.");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return notConfigured("STORY_API_BASE_URL must use http or https.");
  }
  return new OpenAICompatibleWriter({ baseUrl, apiKey, model, timeoutMs });
}

function notConfigured(message: string): StoryWriter {
  const status: ProviderStatus = {
    id: "openai-compatible",
    label: "Live provider (not configured)",
    live: true,
    configured: false,
    model: null,
    message,
  };
  return {
    status,
    async write() {
      throw new WriterError(
        "not_configured",
        "The live story provider is not configured on the server. See README: Configuration.",
      );
    },
  };
}
