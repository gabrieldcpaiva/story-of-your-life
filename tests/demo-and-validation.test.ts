import { describe, expect, it } from "vitest";
import { DemoWriter, createRng, hashString } from "@/lib/story/providers/demo";
import { validateSettings, validateStoryRequest } from "@/lib/story/validation";
import { DEFAULT_SETTINGS, type StorySettings } from "@/lib/story/types";
import { normalizeProse, splitParagraphs } from "@/lib/story/text";
import type { WriterInput } from "@/lib/story/providers/types";

const signal = new AbortController().signal;

function input(overrides: Partial<WriterInput> = {}): WriterInput {
  return {
    action: "create",
    settings: { ...DEFAULT_SETTINGS },
    seed: 42,
    ...overrides,
  };
}

describe("seeded randomness", () => {
  it("is deterministic for the same seed", () => {
    const a = createRng(hashString("abc"));
    const b = createRng(hashString("abc"));
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

describe("validateSettings", () => {
  it("accepts an empty object and applies defaults", () => {
    const result = validateSettings({});
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toEqual(DEFAULT_SETTINGS);
  });

  it("rejects unknown enum values with a field error", () => {
    const result = validateSettings({ genre: "Cooking show" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.genre).toBeTruthy();
  });

  it("rejects overly long premises and non-string notes", () => {
    const long = validateSettings({ premise: "x".repeat(1001) });
    expect(long.ok).toBe(false);
    const wrongType = validateSettings({ characters: 12 });
    expect(wrongType.ok).toBe(false);
  });

  it("strips control characters and trims whitespace", () => {
    const result = validateSettings({ premise: "  hello\u0007 world  " });
    expect(result.ok && result.value.premise).toBe("hello world");
  });
});

describe("validateStoryRequest", () => {
  it("requires text for continue and rewrite", () => {
    expect(validateStoryRequest({ action: "continue" }).ok).toBe(false);
    expect(validateStoryRequest({ action: "rewrite" }).ok).toBe(false);
    expect(validateStoryRequest({ action: "rewrite", text: "A paragraph." }).ok).toBe(true);
  });

  it("rejects unknown actions and bad seeds", () => {
    expect(validateStoryRequest({ action: "delete" }).ok).toBe(false);
    expect(validateStoryRequest({ action: "create", seed: -1 }).ok).toBe(false);
    expect(validateStoryRequest({ action: "create", seed: 1.5 }).ok).toBe(false);
  });

  it("rejects non-object bodies", () => {
    expect(validateStoryRequest(null).ok).toBe(false);
    expect(validateStoryRequest([]).ok).toBe(false);
  });
});

describe("normalizeProse", () => {
  it("extracts a Title line and removes markdown", () => {
    const out = normalizeProse(
      "Title: The Quiet Door\n\n**Maren** waited.\n\n## Part two\n\nIt rained.",
    );
    expect(out.title).toBe("The Quiet Door");
    expect(out.text).toBe("Maren waited.\n\nPart two\n\nIt rained.");
  });

  it("returns null title when none is present", () => {
    expect(normalizeProse("Just prose.").title).toBeNull();
  });
});

describe("splitParagraphs", () => {
  it("splits on blank lines and drops empties", () => {
    expect(splitParagraphs("One.\n\n\nTwo\nlines.\n\n")).toEqual(["One.", "Two lines."]);
  });
});

describe("DemoWriter", () => {
  const writer = new DemoWriter();

  it("is clearly reported as not live", () => {
    expect(writer.status.live).toBe(false);
    expect(writer.status.label).toMatch(/demo/i);
  });

  it("produces the same story for the same input and seed", async () => {
    const a = await writer.write(input(), signal);
    const b = await writer.write(input(), signal);
    expect(a).toEqual(b);
  });

  it("changes output when the seed changes", async () => {
    const a = await writer.write(input({ seed: 1 }), signal);
    const b = await writer.write(input({ seed: 2 }), signal);
    expect(a.text).not.toBe(b.text);
  });

  it("scales paragraph count with length", async () => {
    const short = await writer.write(
      input({ settings: { ...DEFAULT_SETTINGS, length: "Short" } }),
      signal,
    );
    const long = await writer.write(
      input({ settings: { ...DEFAULT_SETTINGS, length: "Long" } }),
      signal,
    );
    expect(splitParagraphs(long.text).length).toBeGreaterThan(splitParagraphs(short.text).length);
  });

  it("uses present tense forms when asked", async () => {
    const settings: StorySettings = {
      ...DEFAULT_SETTINGS,
      tense: "Present",
      pointOfView: "First person",
    };
    const out = await writer.write(input({ settings }), signal);
    expect(out.text).toMatch(/\bI (live|find|turn|follow)\b/);
    expect(out.text).not.toMatch(/\bI (lived|found|turned|followed)\b/);
  });

  it("uses past tense for past third-person prose", async () => {
    const out = await writer.write(
      input({ settings: { ...DEFAULT_SETTINGS, tense: "Past" } }),
      signal,
    );
    expect(out.text).not.toMatch(/\b(he|she) (lives|finds)\b/);
    expect(out.text).toMatch(/\b(lived|found|turned|followed)\b/);
  });

  it("uses the supplied character names and setting", async () => {
    const settings: StorySettings = {
      ...DEFAULT_SETTINGS,
      characters: "Rosalind - a cartographer\nBarnaby - her apprentice",
      setting: "the salt flats outside Porto",
    };
    const out = await writer.write(input({ settings }), signal);
    expect(out.text).toContain("Rosalind");
    expect(out.text).toContain("the salt flats outside Porto");
  });

  it("continues with the author's direction", async () => {
    const out = await writer.write(
      input({
        action: "continue",
        text: "Maren stood in the rain.",
        instruction: "a stranger knocks on the door",
      }),
      signal,
    );
    expect(out.text.startsWith("The next turn of events: a stranger knocks on the door.")).toBe(
      true,
    );
  });

  it("rewrites a paragraph while keeping its content", async () => {
    const original = "It was very quiet and the old house looked empty.";
    const out = await writer.write(input({ action: "rewrite", text: original }), signal);
    expect(out.text).toBe("It was truly quiet and the old house glanced empty.");
  });

  it("honours an already-aborted signal", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(writer.write(input(), controller.signal)).rejects.toMatchObject({
      code: "aborted",
    });
  });
});
