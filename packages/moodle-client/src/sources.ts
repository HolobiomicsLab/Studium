// packages/moodle-client/src/sources.ts
//
// From course items the person chose to sources for prepare_sources. Text is read where Moodle has it
// (a Page's content, a Label's or an Assignment's intro, a text file in strict UTF-8, an HTML file, a Jupyter
// notebook's cells without their outputs);
// a PDF or an office document is downloaded byte for byte into <downloadsDir>/<site key>/<course>/,
// for the assistant to extract the text itself; anything else is skipped with its reason. An item
// over a cap is skipped whole: nothing is cut, and nothing partial is left on disk.
import { createHash, randomBytes } from "node:crypto";
import { constants as fsConstants, copyFileSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import type { MoodleClient } from "./client.js";
import { type CourseFile, type CourseModule, courseContent, courseVisible, moduleHtml } from "./course.js";
import { MoodleError } from "./errors.js";
import { htmlToText } from "./html-text.js";
import { NOTEBOOK_NOTE, notebookText } from "./notebook-text.js";
import { siteKey } from "./site-url.js";

export type FetchedItem =
  | { kind: "text"; cmid: number; file?: string; title: string; text: string; url: string; note?: string; hidden?: true }
  | { kind: "download"; cmid: number; file: string; title: string; path: string; bytes: number; sha256: string; mimetype: string | null; url: string; hidden?: true }
  | { kind: "skipped"; cmid: number; file?: string; reason: string };

export interface FetchOptions {
  downloadsDir: string;
  maxItems: number;
  maxTextChars: number;
  maxTotalChars: number;
  maxFileBytes: number;
  maxCallBytes: number;
  /** The person's Moodle userid: given, the course's own visibility is asked too (one request more), and every item
   *  taken from a course hidden from students is marked hidden (trial report point 8). */
  userid?: number;
}

const TEXT_EXT = new Set([".txt", ".md", ".markdown", ".csv", ".tsv", ".tex", ".rst"]);
const TEXT_MIME = new Set(["text/plain", "text/markdown", "text/x-markdown", "text/csv"]);
const HTML_EXT = new Set([".html", ".htm"]);
/** A Jupyter notebook is JSON whatever type Moodle declares for it (text/plain on one site, application/json on Moodle
 *  5.1.9), with outputs encoded in it: judged by its extension (trial report point 7) and read as the text of its cells,
 *  outputs left out (owner's decision of 2026-11-29). */
const NOTEBOOK_EXT = ".ipynb";
const DOWNLOAD_EXT = new Set([".pdf", ".doc", ".docx", ".odt", ".ppt", ".pptx", ".odp", ".xls", ".xlsx", ".ods", ".rtf"]);
/** Errors that say the connection as a whole is broken: every item would fail the same way, so the call stops. A site
 *  unreachable before any item fails in courseContent, before the items are read; any other failure (a time-out or a
 *  reset during one download, an HTTP error or a redirect on one file, a file-system error on its name) concerns that
 *  item only, which is skipped with its reason. */
const FATAL = new Set(["token_invalid", "token_expired"]);

/** The reason of a skipped item for an error that is not a MoodleError: its code only, never its message (which
 *  holds paths and names). */
function localReason(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  const safe = typeof code === "string" && /^[A-Z0-9_]{1,32}$/.test(code) ? ` (${code})` : "";
  return `the file could not be saved in the downloads folder${safe}`;
}

type Take = "text" | "html" | "notebook" | "download" | null;

export function fileTake(file: Pick<CourseFile, "path" | "mimetype">): "text" | "download" | null {
  const take = classify(file);
  return take === "html" || take === "notebook" ? "text" : take;
}

function classify(file: Pick<CourseFile, "path" | "mimetype">): Take {
  const ext = extname(file.path).toLowerCase();
  const mime = (file.mimetype ?? "").toLowerCase();
  if (ext === NOTEBOOK_EXT) return "notebook";
  if (HTML_EXT.has(ext) || mime === "text/html") return "html";
  if (TEXT_EXT.has(ext) || TEXT_MIME.has(mime)) return "text";
  if (DOWNLOAD_EXT.has(ext) || mime === "application/pdf") return "download";
  return null;
}

const baseName = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

/** The longest file name written, in bytes of UTF-8 (file systems allow 255; " (2)" may still be added). */
export const MAX_FILE_NAME_BYTES = 200;
/** An extension longer than this is part of the name, not an extension to keep. */
const MAX_EXTENSION_BYTES = 40;
/** Names Windows gives to devices, whatever extension follows (the part before the first dot, trailing spaces dropped). */
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$/i;

const utf8Bytes = (s: string): number => Buffer.byteLength(s, "utf8");

/** The longest start of `s` within `max` bytes of UTF-8, cut between characters only. */
function cutToBytes(s: string, max: number): string {
  let out = "";
  let used = 0;
  for (const ch of s) {
    const n = utf8Bytes(ch);
    if (used + n > max) break;
    out += ch;
    used += n;
  }
  return out;
}

/** A file name safe in one folder on any system: no separator, no parent reference, no control character, no
 *  leading or trailing dot or space, no Windows device name, at most MAX_FILE_NAME_BYTES with its extension kept. */
export function safeFileName(name: string, cmid: number): string {
  const edges = /^[. ]+|[. ]+$/g;
  let cleaned = [...name]
    .map((ch) => (ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f || '/\\:*?"<>|'.includes(ch) ? "_" : ch))
    .join("")
    .replace(edges, "");
  if (cleaned === "") return `file-${cmid}`;
  if (WINDOWS_RESERVED.test(cleaned.split(".")[0]!.trimEnd())) cleaned = `_${cleaned}`;
  let ext = extname(cleaned);
  if (ext === cleaned || utf8Bytes(ext) > MAX_EXTENSION_BYTES) ext = "";
  // A cut may leave a dot or a space at the end, which matters only when no extension follows it.
  let stem = cutToBytes(cleaned.slice(0, cleaned.length - ext.length), MAX_FILE_NAME_BYTES - utf8Bytes(ext));
  if (ext === "") stem = stem.replace(edges, "");
  return stem === "" ? `file-${cmid}${ext}` : `${stem}${ext}`;
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Puts `pending` at `candidate` only if nothing is there: a hard link (atomic, whole file), or where the file
 *  system has none an exclusive copy. False when a file is already there. */
function placeExclusive(pending: string, candidate: string): boolean {
  const exists = (e: unknown) => (e as { code?: string } | null)?.code === "EEXIST";
  try {
    linkSync(pending, candidate);
    return true;
  } catch (e) {
    if (exists(e)) return false;
  }
  try {
    copyFileSync(pending, candidate, fsConstants.COPYFILE_EXCL);
    return true;
  } catch (e) {
    if (exists(e)) return false;
    throw e;
  }
}

/** Where the bytes go: the same name, or "name (2).ext" when a different file holds it; an identical file is reused.
 *  Never overwrites: a file another writer created in the meantime (another Studium server) is kept as it is. */
function placeFile(dir: string, name: string, bytes: Uint8Array, digest: string): string {
  mkdirSync(dir, { recursive: true });
  const ext = extname(name);
  const stem = name.slice(0, name.length - ext.length);
  const pending = join(dir, `.${randomBytes(6).toString("hex")}.part`);
  try {
    writeFileSync(pending, bytes, { flag: "wx" });
    for (let n = 1; ; n += 1) {
      const candidate = join(dir, n === 1 ? name : `${stem} (${n})${ext}`);
      if (placeExclusive(pending, candidate)) return candidate;
      if (sha256(readFileSync(candidate)) === digest) return candidate;
    }
  } finally {
    rmSync(pending, { force: true });
  }
}

export async function fetchItems(
  client: MoodleClient,
  courseId: number,
  items: readonly { cmid: number; file?: string }[],
  opts: FetchOptions,
): Promise<FetchedItem[]> {
  const modules = new Map<number, CourseModule>();
  /** Modules Moodle hides from students (trial report point 9): the module's own flag, its section's, or for a
   *  subsection the section holding it. Read from the listing already asked for; the course's own flag is not. */
  const hidden = new Set<number>();
  const sections = await courseContent(client, courseId);
  /** The course itself hidden from students: every item taken from it is too. Unknown (no userid, or the course not in
   *  the person's list) marks nothing. */
  const courseHidden = opts.userid !== undefined && (await courseVisible(client, opts.userid, courseId)) === false;
  const sectionShown = new Map(sections.map((s) => [s.number, s.visible]));
  for (const section of sections) {
    const shown = section.visible && (section.parentSection === undefined || sectionShown.get(section.parentSection) !== false);
    for (const m of section.modules) {
      modules.set(m.cmid, m);
      if (courseHidden || !shown || !m.visible) hidden.add(m.cmid);
    }
  }
  let totalChars = 0;
  let callBytes = 0;
  const out: FetchedItem[] = [];

  const skip = (item: { cmid: number; file?: string }, reason: string): FetchedItem =>
    item.file === undefined ? { kind: "skipped", cmid: item.cmid, reason } : { kind: "skipped", cmid: item.cmid, file: item.file, reason };

  const keepText = (base: { cmid: number; file?: string }, title: string, text: string, url: string, note?: string): FetchedItem => {
    if (text.trim() === "") return skip(base, "it holds no text");
    if (text.length > opts.maxTextChars) return skip(base, `its text is longer than ${opts.maxTextChars} characters`);
    if (totalChars + text.length > opts.maxTotalChars) return skip(base, `the texts of this call would go over ${opts.maxTotalChars} characters`);
    totalChars += text.length;
    const kept: FetchedItem = base.file === undefined ? { kind: "text", cmid: base.cmid, title, text, url } : { kind: "text", cmid: base.cmid, file: base.file, title, text, url };
    return note === undefined ? kept : { ...kept, note };
  };

  const one = async (item: { cmid: number; file?: string }, index: number): Promise<FetchedItem> => {
    if (index >= opts.maxItems) return skip(item, `over the limit of ${opts.maxItems} items for one call`);
    const module = modules.get(item.cmid);
    if (module === undefined) return skip(item, "not in this course, or not visible to you");

    if (item.file === undefined && module.hasText) {
      return keepText(item, module.name, htmlToText(await moduleHtml(client, courseId, module)), module.url);
    }
    let file: CourseFile | undefined;
    if (item.file !== undefined) {
      const wanted = item.file;
      file = module.files.find((f) => f.path === wanted || f.path === `/${wanted}`);
      if (file === undefined) return skip(item, "this module has no file of that name");
    } else if (module.files.length === 1) {
      file = module.files[0];
    } else if (module.files.length > 1) {
      return skip(item, `this module holds ${module.files.length} files: name the file to take`);
    }
    if (file === undefined) return skip(item, "this module has no text or file Studium reads");

    const base = { cmid: item.cmid, file: file.path };
    const take = classify(file);
    if (take === null) return skip(base, `Studium does not read this kind of file (${file.mimetype ?? (extname(file.path) || "no extension")})`);
    const title = module.files.length === 1 ? module.name : `${module.name}: ${baseName(file.path)}`;
    const fileCap = () => `the file is larger than ${opts.maxFileBytes} bytes`;
    const callCap = () => `the files of this call would go over ${opts.maxCallBytes} bytes for one call`;
    if (file.size > opts.maxFileBytes) return skip(base, fileCap());
    if (callBytes + file.size > opts.maxCallBytes) return skip(base, callCap());
    const limit = Math.min(opts.maxFileBytes, opts.maxCallBytes - callBytes);
    let got: { bytes: Uint8Array; mimetype: string | null };
    try {
      got = await client.download(file.fileUrl, limit);
    } catch (e) {
      if (e instanceof MoodleError && e.code === "too_large") return skip(base, limit < opts.maxFileBytes ? callCap() : fileCap());
      throw e;
    }
    callBytes += got.bytes.byteLength;

    if (take === "download") {
      const digest = sha256(got.bytes);
      const dir = join(opts.downloadsDir, siteKey(client.siteUrl), String(courseId));
      let path: string;
      try {
        path = placeFile(dir, safeFileName(baseName(file.path), item.cmid), got.bytes, digest);
      } catch (e) {
        return skip(base, localReason(e));
      }
      return { kind: "download", cmid: item.cmid, file: file.path, title, path, bytes: got.bytes.byteLength, sha256: digest, mimetype: got.mimetype ?? file.mimetype, url: module.url };
    }
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(got.bytes);
    } catch {
      return skip(base, "the file is not UTF-8 text");
    }
    if (take === "notebook") {
      const read = notebookText(text);
      if ("reason" in read) return skip(base, read.reason);
      if (read.text.trim() === "") return skip(base, "the notebook holds no text or code once its outputs are left out");
      return keepText(base, baseName(file.path), read.text, module.url, NOTEBOOK_NOTE);
    }
    return keepText(base, title, take === "html" ? htmlToText(text) : text, module.url);
  };

  for (const [index, item] of items.entries()) {
    try {
      const got = await one(item, index);
      out.push(got.kind !== "skipped" && hidden.has(got.cmid) ? { ...got, hidden: true } : got);
    } catch (e) {
      if (!(e instanceof MoodleError) || FATAL.has(e.code)) throw e;
      out.push(skip(item, e.message));
    }
  }
  return out;
}
