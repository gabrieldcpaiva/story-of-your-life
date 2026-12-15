import { fileStem } from "@/lib/story/text";

export function storyAsMarkdown(title: string, text: string): string {
  const heading = title.trim() ? `# ${title.trim()}\n\n` : "";
  return `${heading}${text.trim()}\n`;
}

export function storyAsPlainText(title: string, text: string): string {
  const heading = title.trim()
    ? `${title.trim()}\n${"=".repeat(Math.min(title.trim().length, 60))}\n\n`
    : "";
  return `${heading}${text.trim()}\n`;
}

/** Triggers a browser download of text content. Revokes the object URL afterwards. */
export function downloadText(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportFileName(title: string, extension: "md" | "txt"): string {
  return `${fileStem(title || "untitled-story")}.${extension}`;
}

/** Copies text to the clipboard, falling back to a hidden textarea where the API is blocked. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}
