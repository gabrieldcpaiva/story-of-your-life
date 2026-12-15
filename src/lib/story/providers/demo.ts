import { LENGTH_WORDS, type ProviderStatus, type StorySettings } from "../types";
import { splitParagraphs } from "../text";
import { WriterError, type StoryWriter, type WriterInput, type WriterOutput } from "./types";

/**
 * DEMO WRITER. A deterministic, template-based generator that works without any credentials.
 * It is NOT a language model and its output must never be presented as live AI writing.
 * Output is fully reproducible for the same input and seed.
 */

// ---------- seeded randomness ----------

export function hashString(input: string): number {
  // FNV-1a, 32-bit.
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: small, fast, seedable PRNG. */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rng = () => number;
const pick = <T>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng() * items.length)];

// ---------- vocabulary ----------

interface GenrePool {
  places: string[];
  objects: string[];
  nouns: string[];
}

const GENRE_POOLS: Record<StorySettings["genre"], GenrePool> = {
  Fantasy: {
    places: ["the mossy archive", "the drowned market", "the silver ridge", "the lantern tower"],
    objects: ["a cracked compass", "a sealed letter", "an old map of the coast"],
    nouns: ["Lantern", "Crown", "Thread", "Oath"],
  },
  "Science fiction": {
    places: ["the orbital dock", "the hydroponic deck", "the dust-blown relay station"],
    objects: ["a humming data slate", "a sealed capsule", "a salvaged ion key"],
    nouns: ["Signal", "Orbit", "Horizon", "Relay"],
  },
  Mystery: {
    places: ["the rain-soaked harbor", "the locked library", "the closed theater"],
    objects: ["a torn ticket", "a pocket watch", "a note with no signature"],
    nouns: ["Clue", "Alibi", "Shadow", "Witness"],
  },
  Romance: {
    places: ["the seaside café", "the rooftop garden", "the late-night train platform"],
    objects: ["a borrowed umbrella", "a pressed flower", "a handwritten postcard"],
    nouns: ["Letter", "Promise", "Harbor", "Second Chance"],
  },
  "Horror (mild)": {
    places: ["the empty boarding house", "the fog-bound lane", "the attic at the end of the hall"],
    objects: ["a music box", "a candle that will not stay lit", "a photograph turned face-down"],
    nouns: ["Whisper", "Hallway", "Hour", "Knock"],
  },
  Adventure: {
    places: ["the canyon road", "the sunken temple", "the border mountains"],
    objects: ["a brass sextant", "a water-stained journal", "a rope ladder"],
    nouns: ["Trail", "Summit", "Compass", "Expedition"],
  },
  Comedy: {
    places: ["the overcrowded bakery", "the town fair", "the wrong wedding hall"],
    objects: ["a goat with opinions", "a suspiciously large cake", "a clipboard nobody can read"],
    nouns: ["Mix-Up", "Recipe", "Festival", "Misunderstanding"],
  },
  "Literary fiction": {
    places: ["the house on Alder Street", "the hospital garden", "the kitchen after midnight"],
    objects: ["a chipped teacup", "a letter never sent", "a coat with someone else's name"],
    nouns: ["Season", "Inheritance", "Silence", "Room"],
  },
  Fable: {
    places: ["the riverbank village", "the wild hollow beneath the oaks", "the hilltop well"],
    objects: ["a silver bell", "a golden acorn", "a wooden flute"],
    nouns: ["Acorn", "River", "Bargain", "Wind"],
  },
  "Slice of life": {
    places: ["the corner laundromat", "the community garden", "the late bus home"],
    objects: ["a jar of seeds", "a tangled kite", "a thermos of tea"],
    nouns: ["Morning", "Garden", "Errand", "Bus Stop"],
  },
};

const TONE_ADJECTIVES: Record<StorySettings["tone"], string[]> = {
  Warm: ["gentle", "golden", "kind"],
  Wistful: ["faded", "quiet", "distant"],
  Suspenseful: ["tense", "sharp", "breathless"],
  Playful: ["cheerful", "silly", "bright"],
  Dark: ["grim", "hollow", "cold"],
  Epic: ["vast", "storied", "thundering"],
  Calm: ["still", "soft", "patient"],
  Witty: ["dry", "clever", "sly"],
};

const DEFAULT_NAMES = [
  "Maren",
  "Tobias",
  "Ines",
  "Kai",
  "Ada",
  "Rafi",
  "Lio",
  "Sena",
  "Oren",
  "Bea",
];

// Sentence templates. Verb forms are written explicitly as {v:base|past|third-person-singular}
// and resolved from the chosen point of view and tense. {V:...} is always third person (fixed
// subject such as a named ally, an object, or a plural noun phrase). Placeholders: {S} subject at
// sentence start, {s} subject mid-sentence, {poss} possessive, {ally} secondary name, {place},
// {obj}, {adj}, {line} quoted line.
type Stage = "open" | "middle" | "turn" | "end";

const SENTENCES: Record<Stage, string[]> = {
  open: [
    "{S} {v:live|lived|lives} at the edge of {place}, where life {V:move|moved|moves} at a patient, {adj} pace.",
    "One morning, {S} {v:find|found|finds} {obj} resting on the step, as though it had been left there on purpose.",
    "{poss} first instinct {V:urge|urged|urges} caution, but curiosity {V:pull|pulled|pulls} harder.",
    "{S} {v:turn|turned|turns} it over twice, and something inside it {V:click|clicked|clicks} like a promise kept.",
    "{ally} {V:watch|watched|watches} from across the square and {V:say|said|says} nothing at all.",
    "Small things in {place} {V:have|had|have} a way of seeming {adj}.",
  ],
  middle: [
    "{S} {v:follow|followed|follows} a faint trail through {place}, past shuttered windows and open gates.",
    "Every clue {V:lead|led|leads} somewhere {adj}, and every answer {V:bring|brought|brings} two more questions.",
    "{S} {v:stop|stopped|stops} beside a door that should not have been there, and {v:hear|heard|hears} a familiar voice call from inside.",
    "{ally} {V:admit|admitted|admits} to knowing more than {s} {v:expect|expected|expects}.",
    "For a moment, {s} {v:wonder|wondered|wonders} whether turning back would be the wiser choice.",
    "{poss} hands {V:shake|shook|shake} as {s} {v:reach|reached|reaches} for {obj}.",
    "Not far away, a bell {V:ring|rang|rings} once, and {s} {v:realize|realized|realizes} that the hour {V:have|had|has} already grown late.",
    '"I did not think you would actually come," {ally} {V:say|said|says}, stepping out of the {adj} shadows.',
  ],
  turn: [
    "Then the truth {V:surface|surfaced|surfaces} all at once: {obj} had belonged to {ally} all along.",
    "A choice {V:wait|waited|waits} ahead, and {s} {v:know|knew|knows} that whatever {s} {v:decide|decided|decides} will change everything.",
    "The {adj} silence {V:break|broke|breaks} with footsteps on the stairs, quick and getting closer.",
    "{S} {v:feel|felt|feels} a sudden, {adj} certainty that the whole town {V:know|knew|knows} more than it admits.",
  ],
  end: [
    "In the end, {S} {v:return|returned|returns} to {place}, but nothing there {V:look|looked|looks} quite the same.",
    '{ally} {V:smile|smiled|smiles} and {V:hand|handed|hands} over {obj}, saying only, "Keep it safe for the next one."',
    "{S} {v:understand|understood|understands} at last that the real journey {V:begin|began|begins} with a single open door.",
    "A {adj} quiet {V:settle|settled|settles} over {place}, and for once, {s} {v:let|let|lets} it stay.",
  ],
};

// ---------- rendering ----------

interface Cast {
  hero: string;
  ally: string;
  pov: StorySettings["pointOfView"];
  tense: StorySettings["tense"];
  place: string;
  obj: string;
  adj: string;
}

function subjectFor(
  pov: StorySettings["pointOfView"],
  name: string,
): { subj: string; poss: string } {
  switch (pov) {
    case "First person":
      return { subj: "I", poss: "my" };
    case "Second person":
      return { subj: "you", poss: "your" };
    default:
      return { subj: name, poss: `${name}'s` };
  }
}

function resolveVerb(form: string, cast: Cast): string {
  const [base, past, thirdSingular] = form.split("|");
  if (cast.tense === "Past") return past;
  return cast.pov === "First person" || cast.pov === "Second person" ? base : thirdSingular;
}

function renderSentence(template: string, cast: Cast): string {
  const { subj, poss } = subjectFor(cast.pov, cast.hero);
  let out = template
    .replace(/\{v:([^}]+)\}/g, (_, form: string) => resolveVerb(form, cast))
    .replace(/\{V:([^}]+)\}/g, (_, form: string) => {
      // Fixed third-person subject: the present form is always the third-person one.
      const [, past, third] = form.split("|");
      return cast.tense === "Past" ? past : third;
    });
  out = out.replace(/\{S\}/g, subj).replace(/\{s\}/g, subj);
  out = out.replace(/\{poss\}/g, poss);
  out = out.replace(/\{ally\}/g, cast.ally).replace(/\{place\}/g, cast.place);
  out = out.replace(/\{obj\}/g, cast.obj).replace(/\{adj\}/g, cast.adj);
  return out.charAt(0).toUpperCase() + out.slice(1);
}

function buildCast(input: WriterInput, rng: Rng): Cast {
  const { settings } = input;
  const pool = GENRE_POOLS[settings.genre];
  const names = Array.from(
    new Set((settings.characters.match(/\b[A-Z][a-z]{2,}\b/g) ?? []).filter((n) => n.length > 2)),
  );
  const hero = names[0] ?? pick(rng, DEFAULT_NAMES);
  const ally =
    names[1] ??
    pick(
      rng,
      DEFAULT_NAMES.filter((n) => n !== hero),
    );
  const settingLine = settings.setting
    .split("\n")[0]
    ?.trim()
    .replace(/[.!?]+$/, "");
  const place =
    settingLine && settingLine.length <= 80
      ? /^(the|a|an)\s/i.test(settingLine)
        ? settingLine.charAt(0).toLowerCase() + settingLine.slice(1)
        : `the ${settingLine}`
      : pick(rng, pool.places);
  const obj = pick(rng, pool.objects);
  const adj = pick(rng, TONE_ADJECTIVES[settings.tone]);
  return { hero, ally, pov: settings.pointOfView, tense: settings.tense, place, obj, adj };
}

/**
 * Builds one paragraph. `used` tracks template usage across the whole story so that fresh
 * sentences are preferred and repetition only happens once a stage's pool is exhausted.
 */
function paragraph(stage: Stage, cast: Cast, rng: Rng, count: number, used: Set<string>): string {
  const pool = SENTENCES[stage];
  const local = new Set<number>();
  const sentences: string[] = [];
  while (sentences.length < count) {
    const all = pool.map((_, i) => i).filter((i) => !local.has(i));
    if (all.length === 0) break;
    const fresh = all.filter((i) => !used.has(`${stage}:${i}`));
    const idx = pick(rng, fresh.length > 0 ? fresh : all);
    local.add(idx);
    used.add(`${stage}:${idx}`);
    sentences.push(renderSentence(pool[idx], cast));
  }
  return sentences.join(" ");
}

function stageFor(index: number, total: number): Stage {
  const ratio = total <= 1 ? 1 : index / (total - 1);
  if (index === 0) return "open";
  if (ratio < 0.7) return "middle";
  if (ratio < 0.9) return "turn";
  return "end";
}

function titleFor(settings: StorySettings, rng: Rng): string {
  const pool = GENRE_POOLS[settings.genre];
  const noun = pick(rng, pool.nouns);
  const place = pick(rng, pool.places);
  // Title-case the place, keeping a lowercase "the" in the middle of the title.
  const titleCase = place.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/^The\b/, "the");
  return `The ${noun} of ${titleCase}`;
}

function oneLine(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/[.!?]+$/, "")
    .trim();
}

function createStory(input: WriterInput, rng: Rng): WriterOutput {
  const cast = buildCast(input, rng);
  const used = new Set<string>();
  const totalWords = LENGTH_WORDS[input.settings.length];
  const paragraphCount = Math.max(3, Math.round(totalWords / 70));
  const paragraphs: string[] = [];

  if (input.settings.premise) {
    paragraphs.push(
      `It all began with an idea: "${oneLine(input.settings.premise)}." ` +
        paragraph("open", cast, rng, 2, used),
    );
  } else {
    paragraphs.push(paragraph("open", cast, rng, 4, used));
  }

  for (let i = 1; i < paragraphCount; i++) {
    const count = 3 + Math.floor(rng() * 2);
    paragraphs.push(paragraph(stageFor(i, paragraphCount), cast, rng, count, used));
  }

  return { title: titleFor(input.settings, rng), text: paragraphs.join("\n\n") };
}

function continueStory(input: WriterInput, rng: Rng): WriterOutput {
  const cast = buildCast(input, rng);
  const used = new Set<string>();
  const paragraphs: string[] = [];
  if (input.instruction) {
    paragraphs.push(
      `The next turn of events: ${oneLine(input.instruction)}. ` +
        paragraph("turn", cast, rng, 2, used),
    );
  }
  const count = Math.max(2, Math.round(LENGTH_WORDS[input.settings.length] / 140));
  for (let i = 0; i < count; i++) {
    const stage: Stage = i === count - 1 && !input.instruction ? "turn" : "middle";
    paragraphs.push(paragraph(stage, cast, rng, 3 + Math.floor(rng() * 2), used));
  }
  return { title: null, text: paragraphs.join("\n\n") };
}

// Light, meaning-preserving phrasing changes for the demo rewrite.
const SYNONYMS: [RegExp, string][] = [
  [/\bvery\b/gi, "truly"],
  [/\bquickly\b/gi, "swiftly"],
  [/\bsmall\b/gi, "slight"],
  [/\bbright\b/gi, "brilliant"],
  [/\bdark\b/gi, "shadowed"],
  [/\bcold\b/gi, "chilled"],
  [/\bsudden\b/gi, "abrupt"],
  [/\bbegan\b/gi, "started"],
  [/\bsaid\b/gi, "murmured"],
  [/\blooked\b/gi, "glanced"],
  [/\bhuge\b/gi, "vast"],
  [/\bmany\b/gi, "numerous"],
];

function rewriteParagraph(text: string): string {
  let out = text;
  for (const [pattern, replacement] of SYNONYMS) {
    out = out.replace(pattern, (match) =>
      match[0] === match[0].toUpperCase() && match[0] !== match[0].toLowerCase()
        ? replacement.charAt(0).toUpperCase() + replacement.slice(1)
        : replacement,
    );
  }
  // Tighten a common filler construction.
  out = out.replace(/\s+in order to\b/gi, " to").replace(/\s{2,}/g, " ");
  return out.trim();
}

export class DemoWriter implements StoryWriter {
  readonly status: ProviderStatus = {
    id: "demo",
    label: "Demo writer",
    live: false,
    configured: true,
    model: null,
    message:
      "Demo mode: a built-in template writer, not a live AI model. Configure a live provider on the server to write with a model.",
  };

  async write(input: WriterInput, signal: AbortSignal): Promise<WriterOutput> {
    if (signal.aborted) throw new WriterError("aborted", "Generation was cancelled.");
    const seedMaterial = [
      input.action,
      input.seed,
      input.settings.premise,
      input.settings.genre,
      input.settings.characters,
      input.settings.setting,
      input.text ?? "",
      input.instruction ?? "",
    ].join("\u0001");
    const rng = createRng(hashString(seedMaterial));

    if (input.action === "rewrite") {
      const paragraphs = splitParagraphs(input.text ?? "");
      return { title: null, text: rewriteParagraph(paragraphs.join(" ")) };
    }
    if (input.action === "continue") return continueStory(input, rng);
    return createStory(input, rng);
  }
}
