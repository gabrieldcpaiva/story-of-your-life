// Text helpers shared by the server (normalising provider output) and the client (display).

/** Splits story text into paragraphs on blank lines. Empty paragraphs are dropped. */
export function splitParagraphs(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter((p) => p.length > 0);
}

export function joinParagraphs(paragraphs: string[]): string {
  return paragraphs.join("\n\n");
}

export function countWords(text: string): number {
  const matches = text.trim().match(/\S+/g);
  return matches ? matches.length : 0;
}

/**
 * Cleans model output into plain prose: removes markdown headings/emphasis markers and code
 * fences, and strips leading "Title:" lines. Output is still plain text; the UI never renders
 * it as HTML.
 */
export function normalizeProse(raw: string): { title: string | null; text: string } {
  let text = raw.replace(/\r\n?/g, "\n").trim();

  // Drop code fences if the model wrapped its answer in them.
  text = text.replace(/^```[a-zA-Z]*\n?/, "").replace(/\n?```$/, "");

  let title: string | null = null;
  const lines = text.split("\n");
  const titleLine = lines[0]?.match(/^\s*(?:#+\s*|\*\*)?\s*(?:title\s*:\s*)(.+?)(?:\*\*)?\s*$/i);
  if (titleLine) {
    title = titleLine[1].replace(/^["'“”]|["'“”]$/g, "").trim() || null;
    lines.shift();
    text = lines.join("\n").trim();
  } else {
    const heading = lines[0]?.match(/^\s*#{1,3}\s+(.+?)\s*$/);
    if (heading) {
      title = heading[1].replace(/\*+/g, "").trim() || null;
      lines.shift();
      text = lines.join("\n").trim();
    }
  }

  text = text
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "") // stray markdown headings
    .replace(/\*\*(.+?)\*\*/g, "$1") // bold
    .replace(/(^|\s)_(.+?)_(?=\s|[.,!?;:]|$)/g, "$1$2") // italics written with underscores
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (title && title.length > 120) title = title.slice(0, 120).trim();
  return { title, text };
}

/** Converts a title into a safe, short file name stem. */
export function fileStem(title: string): string {
  const stem = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  return stem.slice(0, 60) || "story";
}

/**
 * Splits text into blocks on blank lines WITHOUT altering block contents, so user formatting
 * survives edits. Use `replaceBlock` to swap one non-empty block by index.
 */
export function blocksOf(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n+/)
    .map((b) => b.replace(/^\n+|\n+$/g, ""))
    .filter((b) => b.trim().length > 0);
}

export function replaceBlock(text: string, index: number, replacement: string): string {
  const blocks = blocksOf(text);
  if (index < 0 || index >= blocks.length) return text;
  blocks[index] = replacement.trim();
  return joinParagraphs(blocks);
}

export function appendBlock(text: string, block: string): string {
  const trimmed = text.trimEnd();
  return trimmed ? `${trimmed}\n\n${block.trim()}` : block.trim();
}
