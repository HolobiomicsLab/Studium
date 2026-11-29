// packages/moodle-client/src/notebook-text.ts
//
// A Jupyter notebook (nbformat 4) as plain text for prepare_sources (owner's decision of 2026-11-29, « notebook oui »):
// markdown and raw cells as their text, code cells as fenced blocks tagged with the kernel's language when the notebook
// names one, in order, empty cells skipped. Every output (streams, results, images, errors), every attachment and every
// execution count is left out, and so is an image written into a cell as a base64 data address. What cannot be read
// gives a reason; nothing here throws.

/** Said with every notebook read, to the assistant and through it to the person. */
export const NOTEBOOK_NOTE = "read from a Jupyter notebook: its text and code only; outputs and images were left out";

type Cell = { cell_type: string; source: string };

/** A language name safe to write after a fence: letters, digits and a few signs, as kernels name them (python, R, c++, c#). */
const LANGUAGE = /^[A-Za-z][A-Za-z0-9_+#.-]{0,31}$/;
const DATA_URL = /data:[A-Za-z0-9.+/-]+;base64,[A-Za-z0-9+/=\s]*/g;

const NOT_NOTEBOOK = "the file is not a Jupyter notebook Studium can read (no list of cells)";

/** A cell's source, which nbformat 4 allows as one string or as a list of strings; null when it is neither. */
function sourceOf(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.every((part) => typeof part === "string")) return value.join("");
  return null;
}

function languageOf(metadata: unknown): string | null {
  const m = (metadata ?? {}) as { kernelspec?: { language?: unknown }; language_info?: { name?: unknown } };
  for (const candidate of [m.kernelspec?.language, m.language_info?.name]) {
    if (typeof candidate === "string" && LANGUAGE.test(candidate)) return candidate;
  }
  return null;
}

/** A fence longer than any run of backticks in the code, three at least. */
function fenced(code: string, language: string | null): string {
  const longest = Math.max(0, ...[...code.matchAll(/`+/g)].map((run) => run[0].length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}${language ?? ""}\n${code}\n${fence}`;
}

export function notebookText(json: string): { text: string } | { reason: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { reason: "the file is not valid JSON, so not a Jupyter notebook Studium can read" };
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return { reason: NOT_NOTEBOOK };
  const nb = parsed as { cells?: unknown; worksheets?: unknown; nbformat?: unknown; metadata?: unknown };
  if (!Array.isArray(nb.cells)) {
    if (nb.worksheets !== undefined || (typeof nb.nbformat === "number" && nb.nbformat < 4)) {
      return { reason: "the notebook is in nbformat 3, an older format Studium does not read: open it in a current Jupyter and save it again" };
    }
    return { reason: NOT_NOTEBOOK };
  }
  const cells: Cell[] = [];
  for (const raw of nb.cells as unknown[]) {
    const cell = (raw ?? {}) as { cell_type?: unknown; source?: unknown };
    const source = sourceOf(cell.source);
    if (typeof cell.cell_type !== "string" || source === null) return { reason: NOT_NOTEBOOK };
    cells.push({ cell_type: cell.cell_type, source });
  }
  const language = languageOf(nb.metadata);
  const parts: string[] = [];
  for (const cell of cells) {
    if (cell.source.trim() === "") continue;
    if (cell.cell_type === "code") parts.push(fenced(cell.source.replace(/\s+$/, ""), language));
    else if (cell.cell_type === "markdown" || cell.cell_type === "raw") {
      const text = cell.source.replace(DATA_URL, "").trim();
      if (text !== "") parts.push(text);
    }
  }
  return { text: parts.join("\n\n") };
}
