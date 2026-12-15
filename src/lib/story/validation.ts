import {
  AUDIENCES,
  GENRES,
  LENGTHS,
  LIMITS,
  POINTS_OF_VIEW,
  STORY_ACTIONS,
  TENSES,
  TONES,
  DEFAULT_SETTINGS,
  type StoryAction,
  type StoryRequest,
  type StorySettings,
} from "./types";

export type FieldErrors = Record<string, string>;
export type ValidationResult<T> = { ok: true; value: T } | { ok: false; errors: FieldErrors };

// Remove control characters except tab and newline; normalise line endings.
export function cleanText(input: string): string {
  return input
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
}

function pickEnum<T extends readonly string[]>(
  value: unknown,
  allowed: T,
  fallback: T[number],
): T[number] | null {
  if (value === undefined || value === null || value === "") return fallback;
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T[number])
    : null;
}

/**
 * Validates and normalises story settings. Every field is optional: missing values fall back
 * to defaults, and empty optional text is accepted.
 */
export function validateSettings(input: unknown): ValidationResult<StorySettings> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, errors: { settings: "Settings must be an object." } };
  }
  const raw = input as Record<string, unknown>;
  const errors: FieldErrors = {};

  const text = (key: "premise" | "characters" | "setting", max: number): string => {
    const value = raw[key];
    if (value === undefined || value === null) return "";
    if (typeof value !== "string") {
      errors[key] = "Must be text.";
      return "";
    }
    const cleaned = cleanText(value);
    if (cleaned.length > max) {
      errors[key] = `Keep this under ${max} characters (currently ${cleaned.length}).`;
    }
    return cleaned;
  };

  const premise = text("premise", LIMITS.premiseMax);
  const characters = text("characters", LIMITS.notesMax);
  const setting = text("setting", LIMITS.notesMax);

  const genre = pickEnum(raw.genre, GENRES, DEFAULT_SETTINGS.genre);
  const tone = pickEnum(raw.tone, TONES, DEFAULT_SETTINGS.tone);
  const pointOfView = pickEnum(raw.pointOfView, POINTS_OF_VIEW, DEFAULT_SETTINGS.pointOfView);
  const tense = pickEnum(raw.tense, TENSES, DEFAULT_SETTINGS.tense);
  const audience = pickEnum(raw.audience, AUDIENCES, DEFAULT_SETTINGS.audience);
  const length = pickEnum(raw.length, LENGTHS, DEFAULT_SETTINGS.length);

  if (genre === null) errors.genre = "Choose a genre from the list.";
  if (tone === null) errors.tone = "Choose a tone from the list.";
  if (pointOfView === null) errors.pointOfView = "Choose a point of view from the list.";
  if (tense === null) errors.tense = "Choose a tense from the list.";
  if (audience === null) errors.audience = "Choose an audience from the list.";
  if (length === null) errors.length = "Choose a length from the list.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      premise,
      genre: genre as StorySettings["genre"],
      tone: tone as StorySettings["tone"],
      pointOfView: pointOfView as StorySettings["pointOfView"],
      tense: tense as StorySettings["tense"],
      audience: audience as StorySettings["audience"],
      length: length as StorySettings["length"],
      characters,
      setting,
    },
  };
}

function isAction(value: unknown): value is StoryAction {
  return typeof value === "string" && (STORY_ACTIONS as readonly string[]).includes(value);
}

/** Validates a full request body for POST /api/story. */
export function validateStoryRequest(input: unknown): ValidationResult<StoryRequest> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, errors: { body: "Request body must be a JSON object." } };
  }
  const raw = input as Record<string, unknown>;
  const errors: FieldErrors = {};

  if (!isAction(raw.action)) {
    errors.action = `Action must be one of: ${STORY_ACTIONS.join(", ")}.`;
  }

  const settings = validateSettings(raw.settings ?? {});
  if (!settings.ok) Object.assign(errors, settings.errors);

  let text: string | undefined;
  if (raw.text !== undefined && raw.text !== null) {
    if (typeof raw.text !== "string") {
      errors.text = "Text must be a string.";
    } else {
      text = cleanText(raw.text);
      const max = raw.action === "rewrite" ? LIMITS.paragraphMax : LIMITS.textMax;
      if (text.length > max) errors.text = `Text is too long (maximum ${max} characters).`;
    }
  }
  if (raw.action === "rewrite" && !text) {
    errors.text = "Choose a paragraph to rewrite.";
  }
  if (raw.action === "continue" && !text) {
    errors.text = "Write or generate some story text before continuing.";
  }

  let instruction: string | undefined;
  if (raw.instruction !== undefined && raw.instruction !== null) {
    if (typeof raw.instruction !== "string") {
      errors.instruction = "Instruction must be text.";
    } else {
      instruction = cleanText(raw.instruction);
      if (instruction.length > LIMITS.instructionMax) {
        errors.instruction = `Keep instructions under ${LIMITS.instructionMax} characters.`;
      }
    }
  }

  let seed: number | undefined;
  if (raw.seed !== undefined && raw.seed !== null) {
    if (typeof raw.seed !== "number" || !Number.isInteger(raw.seed) || raw.seed < 0) {
      errors.seed = "Seed must be a non-negative integer.";
    } else {
      seed = raw.seed % 2147483647;
    }
  }

  if (Object.keys(errors).length > 0 || !settings.ok || !isAction(raw.action)) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      action: raw.action,
      settings: settings.value,
      text,
      instruction: instruction || undefined,
      seed,
    },
  };
}
