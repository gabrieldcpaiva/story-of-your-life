import type { ProviderStatus, StoryAction, StorySettings } from "../types";

/** A provider turns a validated story request into raw prose. Server-side only. */
export interface WriterInput {
  action: StoryAction;
  settings: StorySettings;
  text?: string;
  instruction?: string;
  seed: number;
}

export interface WriterOutput {
  title: string | null;
  /** Raw model output; it is normalised by the caller before use. */
  text: string;
}

export interface StoryWriter {
  readonly status: ProviderStatus;
  write(input: WriterInput, signal: AbortSignal): Promise<WriterOutput>;
}

export type WriterErrorCode =
  | "not_configured"
  | "rate_limited"
  | "timeout"
  | "upstream"
  | "auth"
  | "invalid_output"
  | "network"
  | "aborted";

/** Provider failure with a safe, user-facing message. Never embed secrets or story text. */
export class WriterError extends Error {
  readonly code: WriterErrorCode;
  readonly retryAfterSec?: number;

  constructor(code: WriterErrorCode, message: string, retryAfterSec?: number) {
    super(message);
    this.name = "WriterError";
    this.code = code;
    this.retryAfterSec = retryAfterSec;
  }
}
