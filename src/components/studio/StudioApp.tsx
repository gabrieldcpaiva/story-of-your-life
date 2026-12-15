"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createRecord,
  EMPTY_LIBRARY,
  loadLibrary,
  pushSnapshot,
  saveLibrary,
  type LibraryState,
  type StoryRecord,
} from "@/lib/client/library";
import { fetchProviderStatus, requestStory, StoryApiError } from "@/lib/client/api";
import {
  copyText,
  downloadText,
  exportFileName,
  storyAsMarkdown,
  storyAsPlainText,
} from "@/lib/client/export";
import { appendBlock, blocksOf, replaceBlock } from "@/lib/story/text";
import type { ProviderStatus, StorySettings, StoryAction } from "@/lib/story/types";
import { ProviderNotice } from "./ProviderNotice";
import { SetupForm } from "./SetupForm";
import { StoryPanel, type FailureView } from "./StoryPanel";
import { LibraryPanel } from "./LibraryPanel";
import { ACCEPT_LABELS, type ProposalView } from "./ProposalCard";
import type { ProposalAction } from "./types";

interface RunOptions {
  action: ProposalAction;
  paragraphIndex?: number;
  paragraphText?: string;
  instruction?: string;
}

interface Proposal extends ProposalView {
  paragraphIndex?: number;
  original?: string;
}

interface Job {
  action: ProposalAction;
  startedAt: number;
}

const BUSY_LABEL: Record<ProposalAction, string> = {
  create: "Writing your story…",
  regenerate: "Writing an alternative version…",
  continue: "Continuing your story…",
  rewrite: "Rewriting paragraph…",
};

const UNDO_LABEL: Record<ProposalAction, string> = {
  create: "New draft",
  regenerate: "Regenerated story",
  continue: "Continuation",
  rewrite: "Paragraph rewrite",
};

function randomSeed(): number {
  return Math.floor(Math.random() * 2147483646) + 1;
}

function timeLabel(date: Date): string {
  return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

export function StudioApp() {
  const [library, setLibrary] = useState<LibraryState>(EMPTY_LIBRARY);
  const [ready, setReady] = useState(false);
  const [storageBlocked, setStorageBlocked] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);

  const [provider, setProvider] = useState<ProviderStatus | null>(null);
  const [providerChecked, setProviderChecked] = useState(false);
  const [online, setOnline] = useState(true);

  const [job, setJob] = useState<Job | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [failure, setFailure] = useState<(FailureView & { options: RunOptions }) | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState(false);
  const [editStart, setEditStart] = useState<{ title: string; text: string } | null>(null);
  const [rewriteIndex, setRewriteIndex] = useState<number | null>(null);
  const [rewriteInstruction, setRewriteInstruction] = useState("");
  const [continueDirection, setContinueDirection] = useState("");

  const abortRef = useRef<AbortController | null>(null);
  const proposalRef = useRef<HTMLDivElement | null>(null);

  const active = useMemo(
    () => library.stories.find((s) => s.id === library.activeId) ?? null,
    [library],
  );

  // ----- startup: load library, provider status, connectivity -----
  /* eslint-disable react-hooks/set-state-in-effect -- one-time hydration from browser-only localStorage */
  useEffect(() => {
    const { state, error } = loadLibrary();
    if (error) {
      const fresh = createRecord();
      setLibrary({ version: 1, activeId: fresh.id, stories: [fresh] });
      setStorageBlocked(error);
    } else if (state.stories.length === 0) {
      const fresh = createRecord();
      setLibrary({ version: 1, activeId: fresh.id, stories: [fresh] });
    } else {
      setLibrary(state);
    }
    setReady(true);
    setOnline(navigator.onLine);
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);

    const controller = new AbortController();
    fetchProviderStatus(controller.signal).then((status) => {
      setProvider(status);
      setProviderChecked(true);
    });
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      controller.abort();
    };
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  // ----- autosave to this browser -----
  useEffect(() => {
    if (!ready || storageBlocked) return;
    const timer = setTimeout(() => {
      const result = saveLibrary(library);
      if (result.ok) {
        setSavedAt(new Date());
        setStorageWarning(null);
      } else {
        setStorageWarning(
          "This browser's storage is full or unavailable, so changes can't be saved. Download a copy of your story now.",
        );
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [library, ready, storageBlocked]);

  // Flush pending changes when the page is hidden or closed, so a quick reload keeps the latest text.
  const libraryRef = useRef(library);
  useEffect(() => {
    libraryRef.current = library;
  }, [library]);
  useEffect(() => {
    if (!ready || storageBlocked) return;
    const flush = () => {
      saveLibrary(libraryRef.current);
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [ready, storageBlocked]);

  // ----- elapsed timer while a request is running -----
  useEffect(() => {
    if (!job) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [job]);

  // ----- helpers that update the active story -----
  const patchActive = useCallback((fn: (record: StoryRecord) => StoryRecord) => {
    setLibrary((prev) => {
      if (!prev.activeId) return prev;
      return {
        ...prev,
        stories: prev.stories.map((s) =>
          s.id === prev.activeId ? { ...fn(s), updatedAt: new Date().toISOString() } : s,
        ),
      };
    });
  }, []);

  const updateSettings = (patch: Partial<StorySettings>) => {
    setFieldErrors({});
    patchActive((r) => ({ ...r, settings: { ...r.settings, ...patch } }));
  };

  const clearTransient = () => {
    setFailure(null);
    setProposal(null);
    setNotice("");
    setEditing(false);
    setRewriteIndex(null);
    setFieldErrors({});
  };

  // ----- generation -----
  const run = async (options: RunOptions) => {
    if (!active || job) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setNow(Date.now());
    setJob({ action: options.action, startedAt: Date.now() });
    setFailure(null);
    setNotice("");
    setFieldErrors({});

    const text =
      options.action === "continue"
        ? active.text
        : options.action === "rewrite"
          ? options.paragraphText
          : undefined;

    try {
      const { result, provider: used } = await requestStory(
        {
          action: options.action as StoryAction,
          settings: active.settings,
          text,
          instruction: options.instruction || undefined,
          seed: randomSeed(),
        },
        controller.signal,
      );
      setProposal({
        action: options.action,
        title: result.title,
        text: result.text,
        source: used.live ? "live" : "demo",
        providerLabel: used.label,
        paragraphNumber:
          options.paragraphIndex === undefined ? undefined : options.paragraphIndex + 1,
        instruction: options.instruction,
        paragraphIndex: options.paragraphIndex,
        original: options.paragraphText,
      });
      setRewriteIndex(null);
      setRewriteInstruction("");
    } catch (error) {
      if (error instanceof StoryApiError) {
        if (error.code === "cancelled") {
          setNotice("Cancelled. Nothing was changed.");
        } else if (error.code === "validation" && error.fieldErrors) {
          const { fieldErrors: errors } = error;
          const settingKeys = new Set(Object.keys(active.settings));
          const mapped: Record<string, string> = {};
          for (const [key, message] of Object.entries(errors)) {
            if (settingKeys.has(key)) mapped[key] = message;
          }
          setFieldErrors(mapped);
          const message = Object.values(errors)[0] ?? error.message;
          setFailure({ message, options });
        } else {
          setFailure({ message: error.message, retryAfterSec: error.retryAfterSec, options });
        }
      } else {
        setFailure({ message: "Something unexpected went wrong. Your draft is safe.", options });
      }
    } finally {
      abortRef.current = null;
      setJob(null);
    }
  };

  useEffect(() => {
    if (proposal) proposalRef.current?.focus({ preventScroll: false });
  }, [proposal]);

  const cancelJob = () => abortRef.current?.abort();

  const handleCreate = () => {
    const errors: Record<string, string> = {};
    if (active && active.settings.premise.length > 1000) {
      errors.premise = "Shorten the premise to 1000 characters.";
    }
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      return;
    }
    void run({ action: "create" });
  };

  // ----- proposal handling -----
  const proposalStale = Boolean(
    proposal &&
    proposal.action === "rewrite" &&
    active &&
    proposal.paragraphIndex !== undefined &&
    blocksOf(active.text)[proposal.paragraphIndex] !== proposal.original,
  );

  const acceptProposal = () => {
    if (!proposal || !active || proposalStale) return;
    const label =
      proposal.action === "rewrite"
        ? `${UNDO_LABEL.rewrite} (paragraph ${(proposal.paragraphIndex ?? 0) + 1})`
        : UNDO_LABEL[proposal.action];
    patchActive((r) => {
      let title = r.title;
      let text = r.text;
      if (proposal.action === "create" || proposal.action === "regenerate") {
        text = proposal.text;
        title = proposal.title ?? r.title;
      } else if (proposal.action === "continue") {
        text = appendBlock(r.text, proposal.text);
      } else if (proposal.action === "rewrite" && proposal.paragraphIndex !== undefined) {
        text = replaceBlock(r.text, proposal.paragraphIndex, proposal.text);
      }
      const snapshot = pushSnapshot(r, label, r.title, r.text);
      return {
        ...snapshot,
        title,
        text,
        hasDemoText: r.hasDemoText || proposal.source === "demo",
      };
    });
    setProposal(null);
    setContinueDirection("");
    setNotice(
      proposal.action === "continue"
        ? "Added to the end of your story."
        : "Applied. Undo can restore the previous version.",
    );
  };

  const retryProposal = () => {
    if (!proposal) return;
    const options: RunOptions = {
      action: proposal.action,
      paragraphIndex: proposal.paragraphIndex,
      paragraphText: proposal.original,
      instruction: proposal.instruction,
    };
    setProposal(null);
    void run(options);
  };

  // ----- editing / undo / export -----
  const toggleEdit = () => {
    if (!active) return;
    if (editing) {
      if (editStart && (editStart.text !== active.text || editStart.title !== active.title)) {
        patchActive((r) => pushSnapshot(r, "Manual edits", editStart.title, editStart.text));
        setNotice("Edits saved. Undo can restore the text from before them.");
      }
      setEditStart(null);
      setEditing(false);
    } else {
      setEditStart({ title: active.title, text: active.text });
      setEditing(true);
      setProposal(null);
      setNotice("");
    }
  };

  const undo = () => {
    if (!active || active.history.length === 0 || editing) return;
    const last = active.history[active.history.length - 1];
    patchActive((r) => ({
      ...r,
      title: last.title,
      text: last.text,
      history: r.history.slice(0, -1),
    }));
    setNotice(`Undid: ${last.label}.`);
  };

  const copyStory = async () => {
    if (!active) return;
    const ok = await copyText(storyAsPlainText(active.title || "Untitled story", active.text));
    setNotice(
      ok
        ? "Copied to the clipboard."
        : "Copying isn't available here. Select the text and copy it manually.",
    );
  };

  const download = (extension: "md" | "txt") => {
    if (!active) return;
    const title = active.title || "Untitled story";
    if (extension === "md") {
      downloadText(
        exportFileName(title, "md"),
        storyAsMarkdown(title, active.text),
        "text/markdown",
      );
    } else {
      downloadText(
        exportFileName(title, "txt"),
        storyAsPlainText(title, active.text),
        "text/plain",
      );
    }
    setNotice(`Downloaded ${extension === "md" ? "Markdown" : "plain text"} file.`);
  };

  const saveNow = () => {
    const result = saveLibrary(library);
    if (result.ok) {
      setSavedAt(new Date());
      setStorageWarning(null);
      setNotice("Saved in this browser.");
    } else {
      setStorageWarning(
        "Couldn't save: this browser's storage is full or unavailable. Download a copy now.",
      );
    }
  };

  // ----- library management -----
  const newStory = () => {
    if (!active || job) return;
    if (!active.text.trim() && !active.title.trim()) {
      setNotice("You already have an empty story open.");
      return;
    }
    const record = createRecord(active.settings);
    setLibrary((prev) => ({ ...prev, activeId: record.id, stories: [record, ...prev.stories] }));
    clearTransient();
    setContinueDirection("");
  };

  const openStory = (id: string) => {
    if (job) return;
    setLibrary((prev) => ({ ...prev, activeId: id }));
    clearTransient();
    setContinueDirection("");
  };

  const deleteStory = (id: string) => {
    if (job) return;
    const target = library.stories.find((s) => s.id === id);
    const label = target?.title.trim() || "this untitled story";
    if (!window.confirm(`Delete ${label}? This removes it from this browser.`)) return;
    setLibrary((prev) => {
      const remaining = prev.stories.filter((s) => s.id !== id);
      if (remaining.length === 0) {
        const fresh = createRecord();
        return { ...prev, activeId: fresh.id, stories: [fresh] };
      }
      const activeId = prev.activeId === id ? remaining[0].id : prev.activeId;
      return { ...prev, activeId, stories: remaining };
    });
    clearTransient();
  };

  const startFresh = () => {
    if (!window.confirm("Start a new library? The unreadable saved data will be replaced.")) return;
    const fresh = createRecord();
    setLibrary({ version: 1, activeId: fresh.id, stories: [fresh] });
    setStorageBlocked(null);
  };

  // ----- derived view state -----
  const busy = job !== null;
  const elapsedSec = job ? Math.max(0, Math.floor((now - job.startedAt) / 1000)) : 0;
  const disabledReason = !online
    ? "You're offline. Generation needs a connection, but your draft is saved in this browser."
    : null;

  const savedNote = storageBlocked
    ? "Not saved: storage is unreadable"
    : storageWarning
      ? "Not saved in this browser"
      : savedAt
        ? `Saved in this browser at ${timeLabel(savedAt)}`
        : "Saving in this browser…";

  const acceptLabel = (() => {
    if (!proposal) return "";
    if (proposal.action === "continue") return ACCEPT_LABELS.continue;
    if (proposal.action === "rewrite") return ACCEPT_LABELS.rewrite;
    if (proposal.action === "regenerate") return "Replace story with this draft";
    return active?.text.trim() ? "Replace story with this draft" : "Use this draft";
  })();

  const failureForPanel: FailureView | null = failure
    ? { message: failure.message, retryAfterSec: failure.retryAfterSec }
    : null;

  return (
    <>
      <header className="app-header">
        <div className="brand">
          <h1 className="brand-name">Storyloom</h1>
          <p className="brand-tagline">
            Set up a story, draft it, then shape it one paragraph at a time.
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn" onClick={newStory} disabled={busy || !active}>
            New story
          </button>
        </div>
      </header>

      <ProviderNotice provider={provider} checked={providerChecked} online={online} />

      {storageBlocked && (
        <div className="banner banner-error" role="alert">
          <span>{storageBlocked}</span>
          <button type="button" className="btn btn-small" onClick={startFresh}>
            Start a new library
          </button>
        </div>
      )}
      {storageWarning && !storageBlocked && (
        <div className="banner banner-error" role="alert">
          <span>{storageWarning}</span>
        </div>
      )}

      <main id="main" className="workspace">
        {active && (
          <SetupForm
            settings={active.settings}
            errors={fieldErrors}
            busy={busy}
            disabledReason={disabledReason}
            onChange={updateSettings}
            onSubmit={handleCreate}
          />
        )}

        {active && (
          <StoryPanel
            record={active}
            busy={busy}
            busyLabel={job ? BUSY_LABEL[job.action] : ""}
            elapsedSec={elapsedSec}
            editing={editing}
            savedNote={savedNote}
            notice={notice}
            failure={failureForPanel}
            proposal={proposal ? { ...proposal, stale: proposalStale, acceptLabel } : null}
            proposalRef={proposalRef}
            continueDirection={continueDirection}
            rewriteIndex={rewriteIndex}
            rewriteInstruction={rewriteInstruction}
            onTitleChange={(value) => patchActive((r) => ({ ...r, title: value }))}
            onTextChange={(value) => patchActive((r) => ({ ...r, text: value }))}
            onToggleEdit={toggleEdit}
            onUndo={undo}
            onContinue={() =>
              void run({ action: "continue", instruction: continueDirection.trim() || undefined })
            }
            onContinueDirectionChange={setContinueDirection}
            onRegenerate={() => void run({ action: "regenerate" })}
            onRetryFailure={() => failure && void run(failure.options)}
            onDismissFailure={() => setFailure(null)}
            onCopy={() => void copyStory()}
            onDownload={download}
            onSave={saveNow}
            onCancel={cancelJob}
            onRewriteOpen={(index) => {
              setRewriteIndex(index);
              setRewriteInstruction("");
            }}
            onRewriteInstruction={setRewriteInstruction}
            onRewriteSubmit={() => {
              if (rewriteIndex === null || !active) return;
              const paragraphText = blocksOf(active.text)[rewriteIndex];
              if (!paragraphText) return;
              void run({
                action: "rewrite",
                paragraphIndex: rewriteIndex,
                paragraphText,
                instruction: rewriteInstruction.trim() || undefined,
              });
            }}
            onRewriteCancel={() => setRewriteIndex(null)}
            onAccept={acceptProposal}
            onRetryProposal={retryProposal}
            onDiscardProposal={() => {
              setProposal(null);
              setNotice("Discarded. Your text is unchanged.");
            }}
            onNewStory={newStory}
          />
        )}

        <div className="area-library">
          <LibraryPanel
            stories={library.stories}
            activeId={library.activeId}
            disabled={busy}
            onOpen={openStory}
            onDelete={deleteStory}
          />
        </div>
      </main>

      <footer className="footer">
        <p>
          Storyloom stores your library in this browser only. Stories you generate are sent to this
          app&apos;s server for writing and are not stored there. Demo text is generated locally by
          a template writer.
        </p>
      </footer>
    </>
  );
}
