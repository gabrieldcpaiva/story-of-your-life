import { buildMessages, maxTokensFor, temperatureFor } from "../prompts";
import type { ProviderStatus } from "../types";
import { WriterError, type StoryWriter, type WriterInput, type WriterOutput } from "./types";

export interface OpenAICompatibleConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
}

/**
 * Calls a standard chat-completions endpoint (POST {baseUrl}/chat/completions).
 * The API key is sent only in the Authorization header and is never included in errors or logs.
 */
export class OpenAICompatibleWriter implements StoryWriter {
  readonly status: ProviderStatus;
  private readonly config: OpenAICompatibleConfig;

  constructor(config: OpenAICompatibleConfig) {
    this.config = config;
    this.status = {
      id: "openai-compatible",
      label: "Live model (OpenAI-compatible)",
      live: true,
      configured: true,
      model: config.model,
      message: "Stories are written by the configured live model.",
    };
  }

  async write(input: WriterInput, signal: AbortSignal): Promise<WriterOutput> {
    const endpoint = `${this.config.baseUrl.replace(/\/+$/, "")}/chat/completions`;
    const timeout = AbortSignal.timeout(this.config.timeoutMs);
    const combined = AbortSignal.any([signal, timeout]);

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify({
          model: this.config.model,
          messages: buildMessages(input),
          max_tokens: maxTokensFor(input),
          temperature: temperatureFor(input),
          stream: false,
        }),
        signal: combined,
        redirect: "error",
        cache: "no-store",
      });
    } catch (error) {
      if (signal.aborted) throw new WriterError("aborted", "Generation was cancelled.");
      if (timeout.aborted || (error instanceof Error && error.name === "TimeoutError")) {
        throw new WriterError("timeout", "The live model took too long to respond. Try again.");
      }
      throw new WriterError(
        "network",
        "Could not reach the live model. Check the server's network and STORY_API_BASE_URL.",
      );
    }

    if (!response.ok) {
      // Log status only; the response body may echo request content.
      console.warn(`[storyloom] provider responded with HTTP ${response.status}`);
      if (response.status === 429) {
        const retry = Number(response.headers.get("retry-after"));
        throw new WriterError(
          "rate_limited",
          "The live model is rate limiting requests right now. Wait a moment and try again.",
          Number.isFinite(retry) && retry > 0 ? Math.min(retry, 300) : 30,
        );
      }
      if (response.status === 401 || response.status === 403) {
        throw new WriterError(
          "auth",
          "The live model rejected the server's credentials. Check STORY_API_KEY and STORY_MODEL.",
        );
      }
      throw new WriterError(
        "upstream",
        `The live model returned an error (HTTP ${response.status}). Try again shortly.`,
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new WriterError("invalid_output", "The live model returned an unreadable response.");
    }

    const content = extractContent(payload);
    if (!content) {
      throw new WriterError("invalid_output", "The live model returned an empty story. Try again.");
    }
    return { title: null, text: content };
  }
}

function extractContent(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) return null;
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const message = (choices[0] as { message?: { content?: unknown } })?.message;
  const content = message?.content;
  return typeof content === "string" && content.trim().length > 0 ? content : null;
}
