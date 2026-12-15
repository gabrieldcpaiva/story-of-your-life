import type { ProposalAction } from "./types";

export const ACCEPT_LABELS: Record<ProposalAction, string> = {
  create: "Use this draft",
  regenerate: "Replace story with this draft",
  continue: "Add to end of story",
  rewrite: "Replace paragraph",
};

export interface ProposalView {
  action: ProposalAction;
  title: string | null;
  text: string;
  source: "demo" | "live";
  providerLabel: string;
  paragraphNumber?: number;
  instruction?: string;
  stale?: boolean;
}

interface ProposalCardProps {
  proposal: ProposalView;
  acceptLabel: string;
  onAccept: () => void;
  onRetry: () => void;
  onDiscard: () => void;
  busy: boolean;
}

const HEADINGS: Record<ProposalAction, string> = {
  create: "New draft",
  regenerate: "Alternative draft",
  continue: "Continuation",
  rewrite: "Rewrite",
};

export function ProposalCard({
  proposal,
  acceptLabel,
  onAccept,
  onRetry,
  onDiscard,
  busy,
}: ProposalCardProps) {
  const isDemo = proposal.source === "demo";
  return (
    <section className="proposal" aria-labelledby="proposal-heading" tabIndex={-1}>
      <div className="card-header">
        <div>
          <h2 id="proposal-heading">
            {HEADINGS[proposal.action]}
            {proposal.paragraphNumber ? ` of paragraph ${proposal.paragraphNumber}` : ""}
          </h2>
          <p className="muted">
            Nothing changes until you accept. Your current text stays as it is.
          </p>
        </div>
        <span className={`badge ${isDemo ? "badge-demo" : "badge-live"}`}>
          {isDemo ? "Demo output" : "Live model"}
        </span>
      </div>
      {isDemo && (
        <p className="hint">This came from the demo template writer, not a live AI model.</p>
      )}
      {proposal.instruction && <p className="hint">Your direction: {proposal.instruction}</p>}
      {proposal.stale && (
        <p className="field-error" role="alert">
          The paragraph has changed since this rewrite was requested, so accepting it is blocked.
          Discard it and try again.
        </p>
      )}
      {proposal.title && (
        <p>
          <strong>Suggested title:</strong> {proposal.title}
        </p>
      )}
      <div className="proposal-text" tabIndex={0} aria-label="Proposed text">
        {proposal.text}
      </div>
      <div className="btn-group">
        <button
          type="button"
          className="btn btn-primary"
          onClick={onAccept}
          disabled={busy || proposal.stale}
        >
          {acceptLabel}
        </button>
        <button type="button" className="btn" onClick={onRetry} disabled={busy}>
          Try another version
        </button>
        <button type="button" className="btn" onClick={onDiscard} disabled={busy}>
          Discard
        </button>
      </div>
    </section>
  );
}
