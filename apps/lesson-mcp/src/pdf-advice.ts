// apps/lesson-mcp/src/pdf-advice.ts
//
// What the assistant is told to do with a PDF, where one reaches it (fetch_moodle_sources downloads it) or is refused
// (prepare_sources reads text only). Trial report of 2026-11-29, point 12, first step: a recommended command and what to
// do without it; Studium itself extracts nothing.

/** One paragraph, for next_step and for the hint of a refused PDF. */
export const PDF_TEXT_ADVICE =
  "To extract a PDF's text, run `pdftotext -layout <path> -` (from poppler) when it is available; when it is not, ask " +
  "the person to export the text from their PDF reader, or to install poppler. Slides come out with footers repeated on " +
  "every page and pages duplicated by progressive reveals: remove them before prepare_sources.";

/** The refusal prepare_sources gives a PDF (packages/lesson-session-host, source-file.ts). */
const PDF_REFUSAL = "is a PDF, not text";

/** `issues` with PDF_TEXT_ADVICE added to the hint of each refused PDF; the others as they are. */
export function withPdfAdvice<T extends { message: string; hint?: string }>(issues: readonly T[]): T[] {
  return issues.map((issue) => (issue.message === PDF_REFUSAL
    ? { ...issue, hint: issue.hint ? `${issue.hint}. ${PDF_TEXT_ADVICE}` : PDF_TEXT_ADVICE }
    : issue));
}
