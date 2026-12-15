"use client";

import { useId } from "react";
import {
  AUDIENCES,
  GENRES,
  LENGTHS,
  LENGTH_WORDS,
  LIMITS,
  POINTS_OF_VIEW,
  TENSES,
  TONES,
  type StorySettings,
} from "@/lib/story/types";

interface SetupFormProps {
  settings: StorySettings;
  errors: Record<string, string>;
  busy: boolean;
  disabledReason: string | null;
  onChange: (patch: Partial<StorySettings>) => void;
  onSubmit: () => void;
}

const EXAMPLE_PREMISE =
  "A lighthouse keeper finds a bottle with a letter addressed to her younger self, written in her own handwriting.";

function Counter({ value, max, id }: { value: number; max: number; id: string }) {
  const over = value > max;
  return (
    <p id={id} className={`counter ${over ? "counter-over" : ""}`}>
      {value} / {max} characters
    </p>
  );
}

function SelectField<T extends string>({
  id,
  label,
  value,
  options,
  error,
  onChange,
  hint,
}: {
  id: string;
  label: string;
  value: T;
  options: readonly T[];
  error?: string;
  onChange: (value: T) => void;
  hint?: string;
}) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          [hint ? hintId : "", error ? errorId : ""].filter(Boolean).join(" ") || undefined
        }
        onChange={(e) => onChange(e.target.value as T)}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
      {hint && (
        <p id={hintId} className="hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function SetupForm({
  settings,
  errors,
  busy,
  disabledReason,
  onChange,
  onSubmit,
}: SetupFormProps) {
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const premiseCount = settings.premise.length;
  const premiseOver = premiseCount > LIMITS.premiseMax;

  return (
    <form
      className="card form-grid"
      aria-labelledby={id("heading")}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      noValidate
    >
      <div className="card-header">
        <div>
          <h2 id={id("heading")}>Create story</h2>
          <p className="muted">
            Every field is optional. Defaults are filled in for anything you skip.
          </p>
        </div>
      </div>

      <div className="field">
        <label htmlFor={id("premise")}>
          Premise or prompt <span className="muted">(optional)</span>
        </label>
        <textarea
          id={id("premise")}
          value={settings.premise}
          rows={4}
          placeholder="For example: A lighthouse keeper finds a letter from her future self."
          aria-invalid={errors.premise || premiseOver ? true : undefined}
          aria-describedby={`${id("premise-count")} ${errors.premise ? id("premise-error") : ""}`}
          onChange={(e) => onChange({ premise: e.target.value })}
        />
        <Counter id={id("premise-count")} value={premiseCount} max={LIMITS.premiseMax} />
        {(errors.premise || premiseOver) && (
          <p id={id("premise-error")} className="field-error" role="alert">
            {errors.premise ?? `Shorten the premise to ${LIMITS.premiseMax} characters.`}
          </p>
        )}
        <div>
          <button
            type="button"
            className="link-button"
            onClick={() => onChange({ premise: EXAMPLE_PREMISE })}
          >
            Use an example premise
          </button>
        </div>
      </div>

      <div className="field-row">
        <SelectField
          id={id("genre")}
          label="Genre"
          value={settings.genre}
          options={GENRES}
          error={errors.genre}
          onChange={(genre) => onChange({ genre })}
        />
        <SelectField
          id={id("tone")}
          label="Tone"
          value={settings.tone}
          options={TONES}
          error={errors.tone}
          onChange={(tone) => onChange({ tone })}
        />
      </div>

      <div className="field-row">
        <SelectField
          id={id("pov")}
          label="Point of view"
          value={settings.pointOfView}
          options={POINTS_OF_VIEW}
          error={errors.pointOfView}
          onChange={(pointOfView) => onChange({ pointOfView })}
        />
        <SelectField
          id={id("tense")}
          label="Tense"
          value={settings.tense}
          options={TENSES}
          error={errors.tense}
          onChange={(tense) => onChange({ tense })}
        />
      </div>

      <div className="field-row">
        <SelectField
          id={id("audience")}
          label="Audience"
          value={settings.audience}
          options={AUDIENCES}
          error={errors.audience}
          onChange={(audience) => onChange({ audience })}
        />
        <SelectField
          id={id("length")}
          label="Length"
          value={settings.length}
          options={LENGTHS}
          error={errors.length}
          hint={`About ${LENGTH_WORDS[settings.length]} words`}
          onChange={(length) => onChange({ length })}
        />
      </div>

      <div className="field">
        <label htmlFor={id("characters")}>
          Characters <span className="muted">(optional)</span>
        </label>
        <textarea
          id={id("characters")}
          rows={3}
          value={settings.characters}
          placeholder="Names and a line each, e.g. Rosalind - a cautious cartographer"
          aria-invalid={errors.characters ? true : undefined}
          aria-describedby={`${id("characters-count")} ${errors.characters ? id("characters-error") : ""}`}
          onChange={(e) => onChange({ characters: e.target.value })}
        />
        <Counter
          id={id("characters-count")}
          value={settings.characters.length}
          max={LIMITS.notesMax}
        />
        {errors.characters && (
          <p id={id("characters-error")} className="field-error" role="alert">
            {errors.characters}
          </p>
        )}
      </div>

      <div className="field">
        <label htmlFor={id("setting")}>
          Setting notes <span className="muted">(optional)</span>
        </label>
        <textarea
          id={id("setting")}
          rows={3}
          value={settings.setting}
          placeholder="Where and when it happens, e.g. a salt-marsh village in 1920s Portugal"
          aria-invalid={errors.setting ? true : undefined}
          aria-describedby={`${id("setting-count")} ${errors.setting ? id("setting-error") : ""}`}
          onChange={(e) => onChange({ setting: e.target.value })}
        />
        <Counter id={id("setting-count")} value={settings.setting.length} max={LIMITS.notesMax} />
        {errors.setting && (
          <p id={id("setting-error")} className="field-error" role="alert">
            {errors.setting}
          </p>
        )}
      </div>

      {disabledReason && (
        <p className="error-card" role="status">
          {disabledReason}
        </p>
      )}

      {errors.settings && (
        <p className="field-error" role="alert">
          {errors.settings}
        </p>
      )}

      <div className="btn-group">
        <button
          type="submit"
          className="btn btn-primary btn-block"
          disabled={busy || premiseOver || Boolean(disabledReason)}
        >
          {busy ? "Writing…" : "Create story"}
        </button>
      </div>
    </form>
  );
}
