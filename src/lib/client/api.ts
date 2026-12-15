import type { ProviderStatus, StoryRequest, StoryResult } from "@/lib/story/types";

export interface StoryApiSuccess {
  result: StoryResult;
  provider: { id: string; label: string; live: boolean; model: string | null };
}

/** Error with a code and user-facing message. Field errors map to setup form fields. */
export class StoryApiError extends Error {
  readonly code: string;
  readonly retryAfterSec?: number;
  readonly fieldErrors?: Record<string, string>;

  constructor(
    code: string,
    message: string,
    options: { retryAfterSec?: number; fieldErrors?: Record<string, string> } = {},
  ) {
    super(message);
    this.name = "StoryApiError";
    this.code = code;
    this.retryAfterSec = options.retryAfterSec;
    this.fieldErrors = options.fieldErrors;
  }
}

export function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

export async function requestStory(
  body: StoryRequest,
  signal: AbortSignal,
): Promise<StoryApiSuccess> {
  if (isOffline()) {
    throw new StoryApiError(
      "offline",
      "You appear to be offline. Your draft is still saved in this browser; reconnect and try again.",
    );
  }

  let response: Response;
  try {
    response = await fetch("/api/story", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal,
      cache: "no-store",
    });
  } catch (error) {
    if (signal.aborted)
      throw new StoryApiError("cancelled", "Generation cancelled. Your draft is unchanged.");
    if (isOffline()) {
      throw new StoryApiError(
        "offline",
        "You went offline during generation. Your draft is unchanged.",
      );
    }
    void error;
    throw new StoryApiError(
      "network",
      "Could not reach the Storyloom server. Check your connection and try again.",
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new StoryApiError(
      "bad_response",
      `The server sent an unexpected response (HTTP ${response.status}).`,
    );
  }

  const data = payload as {
    ok?: boolean;
    result?: StoryResult;
    provider?: StoryApiSuccess["provider"];
    error?: { code?: string; message?: string; errors?: Record<string, string> };
    retryAfterSec?: number;
  };

  if (response.ok && data.ok && data.result && data.provider) {
    return { result: data.result, provider: data.provider };
  }

  const retryHeader = Number(response.headers.get("retry-after"));
  throw new StoryApiError(
    data.error?.code ?? "unknown",
    data.error?.message ?? "Something went wrong. Try again.",
    {
      retryAfterSec:
        data.retryAfterSec ??
        (Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : undefined),
      fieldErrors: data.error?.errors,
    },
  );
}

export async function fetchProviderStatus(signal?: AbortSignal): Promise<ProviderStatus | null> {
  try {
    const response = await fetch("/api/status", { cache: "no-store", signal });
    if (!response.ok) return null;
    const data = (await response.json()) as { provider?: ProviderStatus };
    return data.provider ?? null;
  } catch {
    return null;
  }
}
