import { LIMITS, type StoryRequest, type StoryResult } from "./types";
import { validateStoryRequest } from "./validation";
import { normalizeProse } from "./text";
import { resolveWriter, WriterError, type ProviderEnv, type StoryWriter } from "./providers";

export interface ApiSuccess {
  ok: true;
  result: StoryResult;
  provider: { id: string; label: string; live: boolean; model: string | null };
}

export interface ApiFailure {
  ok: false;
  error: { code: string; message: string; field?: string; errors?: Record<string, string> };
  retryAfterSec?: number;
}

export interface HandlerResponse {
  status: number;
  body: ApiSuccess | ApiFailure;
}

const STATUS_FOR_CODE: Record<string, number> = {
  not_configured: 503,
  rate_limited: 429,
  timeout: 504,
  upstream: 502,
  auth: 502,
  invalid_output: 502,
  network: 502,
  aborted: 499,
};

function fail(
  status: number,
  code: string,
  message: string,
  extra?: Partial<ApiFailure>,
): HandlerResponse {
  return { status, body: { ok: false, error: { code, message }, ...extra } };
}

/**
 * Framework-independent request handler for POST /api/story. Takes the raw JSON body and returns
 * a status and JSON body. Keeps provider details, validation, and error mapping in one place.
 */
export async function handleStoryRequest(
  rawBody: string,
  options: { signal: AbortSignal; env?: ProviderEnv; writer?: StoryWriter },
): Promise<HandlerResponse> {
  if (new TextEncoder().encode(rawBody).byteLength > LIMITS.requestBodyBytes) {
    return fail(413, "too_large", "The request is too large.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return fail(400, "invalid_json", "The request body is not valid JSON.");
  }

  const validated = validateStoryRequest(parsed);
  if (!validated.ok) {
    const first = Object.values(validated.errors)[0] ?? "The request is invalid.";
    return {
      status: 400,
      body: {
        ok: false,
        error: { code: "validation", message: first, errors: validated.errors },
      },
    };
  }

  const request: StoryRequest = validated.value;
  const writer = options.writer ?? resolveWriter(options.env ?? process.env);
  const seed = request.seed ?? Math.floor(Math.random() * 2147483646);

  try {
    const output = await writer.write(
      {
        action: request.action,
        settings: request.settings,
        text: request.text,
        instruction: request.instruction,
        seed,
      },
      options.signal,
    );
    const normalized = normalizeProse(output.text);
    if (!normalized.text) {
      throw new WriterError("invalid_output", "The writer returned no text. Try again.");
    }
    const { status } = writer;
    return {
      status: 200,
      body: {
        ok: true,
        result: {
          title: request.action === "rewrite" ? null : (output.title ?? normalized.title),
          text: normalized.text.slice(0, LIMITS.textMax),
        },
        provider: { id: status.id, label: status.label, live: status.live, model: status.model },
      },
    };
  } catch (error) {
    if (error instanceof WriterError) {
      return fail(STATUS_FOR_CODE[error.code] ?? 500, error.code, error.message, {
        retryAfterSec: error.retryAfterSec,
      });
    }
    console.error(
      "[storyloom] unexpected generation error",
      error instanceof Error ? error.name : "unknown",
    );
    return fail(
      500,
      "internal",
      "Something went wrong while writing. Your draft is safe; try again.",
    );
  }
}
