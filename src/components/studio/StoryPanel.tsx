"use client";

import { useId, type ReactNode } from "react";
import type { StoryRecord } from "@/lib/client/library";
import { blocksOf, countWords } from "@/lib/story/text";
import { LIMITS } from "@/lib/story/types";
import { ProposalCard, type ProposalView } from "./ProposalCard";

export interface FailureView {
  message: string;
  retryAfterSec?: number;
}

export interface StoryPanelProps {
  record: StoryRecord;
  busy: boolean;
  busyLabel: string;
  elapsedSec: number;
  editing: boolean;
  savedNote: string;
  notice: string;
  failure: FailureView | null;
  proposal: (ProposalView & { acceptLabel: string }) | null;
  proposalRef: React.RefObject<HTMLDivElement | null>;
  continueDirection: string;
  rewriteIndex: number | null;
  rewriteInstruction: string;
  onTitleChange: (value: string) => void;
  onTextChange: (value: string) => void;
  onToggleEdit: () => void;
  onUndo: () => void;
  onContinue: () => void;
  onContinueDirectionChange: (value: string) => void;
  onRegenerate: () => void;
  onRetryFailure: () => void;
  onDismissFailure: () => void;
  onCopy: () => void;
  onDownload: (extension: "md" | "txt") => void;
  onSave: () => void;
  onCancel: () => void;
  onRewriteOpen: (index: number) => void;
  onRewriteInstruction: (value: string) => void;
  onRewriteSubmit: () => void;
  onRewriteCancel: () => void;
  onAccept: () => void;
  onRetryProposal: () => void;
  onDiscardProposal: () => void;
  onNewStory: () => void;
}

export function StoryPanel(props: StoryPanelProps) {
  const {
    record,
    busy,
    busyLabel,
    elapsedSec,
    editing,
    savedNote,
    notice,
    failure,
    proposal,
    proposalRef,
    continueDirection,
    rewriteIndex,
    rewriteInstruction,
  } = props;
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const blocks = blocksOf(record.text);
  const hasText = record.text.trim().length > 0;
  const words = countWords(record.text);
  const continueDisabledReason = !hasText
    ? "Write or generate a story first. Continue adds to existing text."
    : busy
      ? "Wait for the current request to finish."
      : null;

  let proposalNode: ReactNode = null;
  if (proposal) {
    proposalNode = (
      <div ref={proposalRef} tabIndex={-1}>
        <ProposalCard
          proposal={proposal}
          acceptLabel={proposal.acceptLabel}
          busy={busy}
          onAccept={props.onAccept}
          onRetry={props.onRetryProposal}
          onDiscard={props.onDiscardProposal}
        />
      </div>
    );
  }

  return (
    <article className="card area-story" aria-labelledby={id("heading")}>
      <div className="card-header">
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 id={id("heading")} className="sr-only">
            Your story
          </h2>
          <label htmlFor={id("title")} className="sr-only">
            Story title
          </label>
          <input
            id={id("title")}
            type="text"
            className="story-title-input"
            value={record.title}
            placeholder="Untitled story"
            maxLength={160}
            onChange={(e) => props.onTitleChange(e.target.value)}
          />
          <div className="story-meta">
            <span>{words} words</span>
            <span aria-hidden="true">·</span>
            <span>{savedNote}</span>
            {record.hasDemoText && (
              <>
                <span aria-hidden="true">·</span>
                <span className="badge badge-demo">Contains demo text</span>
              </>
            )}
          </div>
        </div>
        <button type="button" className="btn" onClick={props.onNewStory} disabled={busy}>
          New story
        </button>
      </div>

      {busy && (
        <div className="status-line" role="status">
          <span className="spinner" aria-hidden="true" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div>
              {busyLabel} <span aria-hidden="true">({elapsedSec}s)</span>
            </div>
            {elapsedSec >= 20 && (
              <div className="muted" style={{ color: "inherit" }}>
                Still working. Live models can be slow; you can cancel at any time.
              </div>
            )}
            <div className="progress" aria-hidden="true">
              <span />
            </div>
          </div>
          <button type="button" className="btn btn-small" onClick={props.onCancel}>
            Cancel
          </button>
        </div>
      )}

      {failure && (
        <div className="error-card" role="alert">
          <strong>Something went wrong.</strong>
          <p>{failure.message}</p>
          {failure.retryAfterSec ? (
            <p>You can try again in about {failure.retryAfterSec} seconds.</p>
          ) : null}
          <p className="muted" style={{ color: "inherit" }}>
            Your text and settings are unchanged.
          </p>
          <div className="btn-group">
            <button
              type="button"
              className="btn btn-small"
              onClick={props.onRetryFailure}
              disabled={busy}
            >
              Try again
            </button>
            <button type="button" className="btn btn-small" onClick={props.onDismissFailure}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {notice && (
        <p className="toast" role="status">
          {notice}
        </p>
      )}

      {proposalNode}

      <div className="toolbar" role="toolbar" aria-label="Story actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={props.onContinue}
          disabled={Boolean(continueDisabledReason) || editing}
          aria-describedby={continueDisabledReason ? id("continue-reason") : undefined}
        >
          Continue story
        </button>
        <button
          type="button"
          className="btn"
          onClick={props.onRegenerate}
          disabled={busy || editing}
        >
          Regenerate
        </button>
        <button type="button" className="btn" onClick={props.onToggleEdit} aria-pressed={editing}>
          {editing ? "Done editing" : "Edit text"}
        </button>
        <button
          type="button"
          className="btn"
          onClick={props.onUndo}
          disabled={record.history.length === 0 || editing || busy}
          aria-describedby={id("undo-hint")}
        >
          Undo
        </button>
        <button type="button" className="btn" onClick={props.onCopy} disabled={!hasText}>
          Copy
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => props.onDownload("md")}
          disabled={!hasText}
        >
          Download .md
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => props.onDownload("txt")}
          disabled={!hasText}
        >
          Download .txt
        </button>
        <button type="button" className="btn" onClick={props.onSave}>
          Save now
        </button>
      </div>
      <p id={id("undo-hint")} className="sr-only">
        Undo restores the previous version of the story. It is available after an accepted change.
      </p>
      {continueDisabledReason && (
        <p id={id("continue-reason")} className="hint" style={{ marginTop: "-0.5rem" }}>
          {continueDisabledReason}
        </p>
      )}

      <div className="field" style={{ marginBottom: "1.25rem" }}>
        <label htmlFor={id("direction")}>
          Direction for the next part <span className="muted">(optional)</span>
        </label>
        <input
          id={id("direction")}
          type="text"
          value={continueDirection}
          maxLength={LIMITS.instructionMax}
          placeholder="e.g. the bell rings and someone knocks"
          onChange={(e) => props.onContinueDirectionChange(e.target.value)}
        />
        <p className="hint">
          Used by “Continue story”. Your text is never replaced without your approval.
        </p>
      </div>

      {!hasText && !proposal && (
        <div className="empty-state">
          <h2>Your story will appear here</h2>
          <p>
            Describe a premise, pick a few options on the left, and choose{" "}
            <strong>Create story</strong>. You can keep the draft, try another version, edit it, or
            continue it.
          </p>
        </div>
      )}

      {editing ? (
        <div className="field">
          <label htmlFor={id("editor")} className="sr-only">
            Story text
          </label>
          <textarea
            id={id("editor")}
            className="story-textarea"
            value={record.text}
            onChange={(e) => props.onTextChange(e.target.value)}
            aria-describedby={id("editor-hint")}
          />
          <p id={id("editor-hint")} className="hint">
            Separate paragraphs with a blank line. Choose “Done editing” to finish. Undo can restore
            the text from before this edit.
          </p>
        </div>
      ) : (
        <div className="story-body">
          {blocks.map((block, index) => (
            <div className="paragraph" key={`${index}-${block.slice(0, 24)}`}>
              <p className="paragraph-text">{block}</p>
              <div className="paragraph-actions">
                <button
                  type="button"
                  className="btn btn-small"
                  onClick={() => props.onRewriteOpen(index)}
                  disabled={busy}
                  aria-label={`Rewrite paragraph ${index + 1}`}
                  aria-expanded={rewriteIndex === index}
                >
                  Rewrite
                </button>
              </div>
              {rewriteIndex === index && (
                <form
                  className="rewrite-form"
                  aria-label={`Rewrite paragraph ${index + 1}`}
                  onSubmit={(event) => {
                    event.preventDefault();
                    props.onRewriteSubmit();
                  }}
                >
                  <label htmlFor={id(`rw-${index}`)}>Direction for this rewrite (optional)</label>
                  <input
                    id={id(`rw-${index}`)}
                    type="text"
                    value={rewriteInstruction}
                    maxLength={LIMITS.instructionMax}
                    placeholder="e.g. make it more tense, or keep the dialogue"
                    onChange={(e) => props.onRewriteInstruction(e.target.value)}
                  />
                  <div className="btn-group">
                    <button type="submit" className="btn btn-primary btn-small" disabled={busy}>
                      Generate rewrite
                    </button>
                    <button type="button" className="btn btn-small" onClick={props.onRewriteCancel}>
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          ))}
        </div>
      )}
    </article>
  );
}
