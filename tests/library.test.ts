import { describe, expect, it } from "vitest";
import {
  LIBRARY_KEY,
  MAX_HISTORY,
  createRecord,
  loadLibrary,
  pushSnapshot,
  saveLibrary,
  type LibraryState,
} from "@/lib/client/library";

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  constructor(private readonly quota = Infinity) {}
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    if (value.length > this.quota) throw new DOMException("full", "QuotaExceededError");
    this.map.set(key, value);
  }
}

function libraryWith(text: string): LibraryState {
  const record = { ...createRecord(), title: "T", text };
  return { version: 1, activeId: record.id, stories: [record] };
}

describe("library persistence", () => {
  it("round-trips a library", () => {
    const storage = new MemoryStorage();
    const state = libraryWith("Hello.");
    expect(saveLibrary(state, storage).ok).toBe(true);
    const loaded = loadLibrary(storage);
    expect(loaded.error).toBeNull();
    expect(loaded.state.stories[0].text).toBe("Hello.");
  });

  it("starts empty when nothing is stored", () => {
    expect(loadLibrary(new MemoryStorage()).state.stories).toEqual([]);
  });

  it("reports corrupted data without throwing", () => {
    const storage = new MemoryStorage();
    storage.setItem(LIBRARY_KEY, "{not json");
    const result = loadLibrary(storage);
    expect(result.error).toMatch(/could not be read/);
    expect(result.state.stories).toEqual([]);
  });

  it("drops records that are missing required fields", () => {
    const storage = new MemoryStorage();
    storage.setItem(LIBRARY_KEY, JSON.stringify({ version: 1, stories: [{ nope: true }] }));
    expect(loadLibrary(storage).state.stories).toEqual([]);
  });

  it("trims history to make room when storage is nearly full", () => {
    const big = "x".repeat(2000);
    let state = libraryWith(big);
    for (let i = 0; i < 10; i++) {
      state = { ...state, stories: [pushSnapshot(state.stories[0], `s${i}`, "T", big)] };
    }
    const storage = new MemoryStorage(Math.floor(JSON.stringify(state).length * 0.6));
    const result = saveLibrary(state, storage);
    expect(result.ok).toBe(true);
    expect(loadLibrary(storage).state.stories[0].history.length).toBeLessThanOrEqual(3);
  });

  it("reports quota failure instead of throwing", () => {
    const storage = new MemoryStorage(10);
    expect(saveLibrary(libraryWith("A long story body"), storage)).toEqual({
      ok: false,
      reason: "quota",
    });
  });

  it("caps undo history", () => {
    let record = createRecord();
    for (let i = 0; i < MAX_HISTORY + 5; i++) record = pushSnapshot(record, `s${i}`, "", "");
    expect(record.history.length).toBe(MAX_HISTORY);
    expect(record.history[record.history.length - 1].label).toBe(`s${MAX_HISTORY + 4}`);
  });
});
