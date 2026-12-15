import { DEFAULT_SETTINGS, type StorySettings } from "@/lib/story/types";

// Client-side persistence. Everything lives in this browser's localStorage. Nothing is uploaded
// except the text needed for a generation request, which the server processes and does not store.

export const LIBRARY_KEY = "storyloom.library.v1";
export const MAX_HISTORY = 20;

export interface Snapshot {
  label: string;
  at: string;
  title: string;
  text: string;
}

export interface StoryRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  title: string;
  text: string;
  settings: StorySettings;
  /** True once any accepted text came from the demo writer. Shown as a visible label. */
  hasDemoText: boolean;
  history: Snapshot[];
}

export interface LibraryState {
  version: 1;
  activeId: string | null;
  stories: StoryRecord[];
}

export const EMPTY_LIBRARY: LibraryState = { version: 1, activeId: null, stories: [] };

export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createRecord(settings: StorySettings = DEFAULT_SETTINGS): StoryRecord {
  const now = new Date().toISOString();
  return {
    id: newId(),
    createdAt: now,
    updatedAt: now,
    title: "",
    text: "",
    settings: { ...DEFAULT_SETTINGS, ...settings },
    hasDemoText: false,
    history: [],
  };
}

function isRecord(value: unknown): value is StoryRecord {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    typeof v.title === "string" &&
    typeof v.text === "string" &&
    typeof v.settings === "object" &&
    v.settings !== null &&
    Array.isArray(v.history)
  );
}

/** Loads the library, tolerating missing or corrupted data by starting fresh (never throws). */
export function loadLibrary(storage: Storage | undefined = safeStorage()): {
  state: LibraryState;
  error: string | null;
} {
  if (!storage)
    return { state: EMPTY_LIBRARY, error: "Local storage is unavailable in this browser." };
  const raw = storage.getItem(LIBRARY_KEY);
  if (!raw) return { state: EMPTY_LIBRARY, error: null };
  try {
    const parsed = JSON.parse(raw) as Partial<LibraryState>;
    const stories = Array.isArray(parsed.stories) ? parsed.stories.filter(isRecord) : [];
    const activeId =
      typeof parsed.activeId === "string" && stories.some((s) => s.id === parsed.activeId)
        ? parsed.activeId
        : (stories[0]?.id ?? null);
    return { state: { version: 1, activeId, stories }, error: null };
  } catch {
    return {
      state: EMPTY_LIBRARY,
      error: "Your saved library could not be read and was not overwritten yet.",
    };
  }
}

export type SaveResult = { ok: true } | { ok: false; reason: "quota" | "unavailable" };

/**
 * Saves the library. If storage is full, drops the oldest history snapshots and retries once
 * before reporting the failure, so the user's current text is never silently discarded.
 */
export function saveLibrary(
  state: LibraryState,
  storage: Storage | undefined = safeStorage(),
): SaveResult {
  if (!storage) return { ok: false, reason: "unavailable" };
  try {
    storage.setItem(LIBRARY_KEY, JSON.stringify(state));
    return { ok: true };
  } catch {
    const trimmed: LibraryState = {
      ...state,
      stories: state.stories.map((s) => ({ ...s, history: s.history.slice(-3) })),
    };
    try {
      storage.setItem(LIBRARY_KEY, JSON.stringify(trimmed));
      return { ok: true };
    } catch {
      return { ok: false, reason: "quota" };
    }
  }
}

export function safeStorage(): Storage | undefined {
  try {
    if (typeof window === "undefined") return undefined;
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export function pushSnapshot(
  record: StoryRecord,
  label: string,
  title: string,
  text: string,
): StoryRecord {
  const history = [...record.history, { label, at: new Date().toISOString(), title, text }].slice(
    -MAX_HISTORY,
  );
  return { ...record, history };
}
