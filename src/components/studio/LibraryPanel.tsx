import type { StoryRecord } from "@/lib/client/library";

interface LibraryPanelProps {
  stories: StoryRecord[];
  activeId: string | null;
  disabled: boolean;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
}

function describe(record: StoryRecord): string {
  const words = record.text.trim() ? record.text.trim().split(/\s+/).length : 0;
  const when = new Date(record.updatedAt).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return `${words} words · edited ${when}`;
}

export function LibraryPanel({ stories, activeId, disabled, onOpen, onDelete }: LibraryPanelProps) {
  return (
    <section className="card" aria-labelledby="library-heading">
      <div className="card-header">
        <div>
          <h2 id="library-heading">Library</h2>
          <p className="muted">Saved in this browser only. Export a copy to keep it elsewhere.</p>
        </div>
      </div>
      {stories.length === 0 ? (
        <p className="muted">Stories you create will appear here.</p>
      ) : (
        <ul className="library-list" aria-label="Saved stories">
          {stories.map((story) => {
            const label = story.title.trim() || "Untitled story";
            return (
              <li key={story.id} className="library-item">
                <button
                  type="button"
                  className="library-open"
                  aria-current={story.id === activeId ? "true" : undefined}
                  disabled={disabled}
                  onClick={() => onOpen(story.id)}
                >
                  <span className="library-title">
                    {label}
                    {story.hasDemoText ? " · demo" : ""}
                  </span>
                  <span className="library-meta">{describe(story)}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-small btn-danger"
                  disabled={disabled}
                  aria-label={`Delete ${label}`}
                  onClick={() => onDelete(story.id)}
                >
                  Delete
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
