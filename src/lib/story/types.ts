// Shared domain types, option lists, and limits. Pure TypeScript: safe to import from
// both client components and server route handlers.

export const GENRES = [
  "Fantasy",
  "Science fiction",
  "Mystery",
  "Romance",
  "Horror (mild)",
  "Adventure",
  "Comedy",
  "Literary fiction",
  "Fable",
  "Slice of life",
] as const;

export const TONES = [
  "Warm",
  "Wistful",
  "Suspenseful",
  "Playful",
  "Dark",
  "Epic",
  "Calm",
  "Witty",
] as const;

export const POINTS_OF_VIEW = [
  "First person",
  "Third person limited",
  "Third person omniscient",
  "Second person",
] as const;

export const TENSES = ["Past", "Present"] as const;

export const AUDIENCES = ["All ages", "Teens", "Adults"] as const;

export const LENGTHS = ["Short", "Medium", "Long"] as const;

export type Genre = (typeof GENRES)[number];
export type Tone = (typeof TONES)[number];
export type PointOfView = (typeof POINTS_OF_VIEW)[number];
export type Tense = (typeof TENSES)[number];
export type Audience = (typeof AUDIENCES)[number];
export type Length = (typeof LENGTHS)[number];

export interface StorySettings {
  premise: string;
  genre: Genre;
  tone: Tone;
  pointOfView: PointOfView;
  tense: Tense;
  audience: Audience;
  length: Length;
  characters: string;
  setting: string;
}

export const DEFAULT_SETTINGS: StorySettings = {
  premise: "",
  genre: "Fantasy",
  tone: "Warm",
  pointOfView: "Third person limited",
  tense: "Past",
  audience: "All ages",
  length: "Medium",
  characters: "",
  setting: "",
};

/** Approximate word targets for each length choice. */
export const LENGTH_WORDS: Record<Length, number> = {
  Short: 300,
  Medium: 600,
  Long: 1000,
};

export const LIMITS = {
  premiseMax: 1000,
  notesMax: 1000,
  instructionMax: 500,
  paragraphMax: 6000,
  textMax: 60000,
  /** Maximum JSON body size accepted by the story API, in bytes. */
  requestBodyBytes: 200_000,
} as const;

export type StoryAction = "create" | "continue" | "rewrite" | "regenerate";

export const STORY_ACTIONS: readonly StoryAction[] = [
  "create",
  "continue",
  "rewrite",
  "regenerate",
];

/** Body of POST /api/story. All fields are validated server-side. */
export interface StoryRequest {
  action: StoryAction;
  settings: StorySettings;
  /** Full story text for `continue`; the paragraph text for `rewrite`. */
  text?: string;
  instruction?: string;
  /** Varies output between calls for the same settings (regenerate / try again). */
  seed?: number;
}

export interface StoryResult {
  title: string | null;
  text: string;
}

export interface ProviderStatus {
  id: "demo" | "openai-compatible";
  label: string;
  live: boolean;
  configured: boolean;
  model: string | null;
  message: string;
}
