// packages/lesson-session-host/src/lesson-pack.ts
//
// INT-STUDIUM-069 lot 1: write the same portable lesson archive as experience_packet.py pack —
// lesson.json, approval.json, then safe regular assets in lexical order, with fixed ZIP dates.
import { createHash, randomBytes } from "node:crypto";
import { lstat, mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { MAX_LESSON_JSON_BYTES } from "../../lesson-session/src/adapters/bundle-loader.js";
import { MAX_APPROVAL_BYTES } from "./authoring.js";
import {
  assetSegmentProblem, bundleIdProblem, MAX_ARCHIVE_MEMBERS, MAX_ASSET_BYTES, MAX_TOTAL_BYTES,
} from "./lesson-archive.js";
import { zipBytes, type ZipMember } from "./zip-writer.js";

export type LessonPackErrorCode =
  | "lesson_unreadable"
  | "lesson_too_large"
  | "invalid_lesson"
  | "approval_missing"
  | "approval_too_large"
  | "approval_stale"
  | "approval_incomplete"
  | "bad_bundle_id"
  | "asset_symlink"
  | "asset_unreadable"
  | "asset_name"
  | "asset_duplicate"
  | "asset_too_large"
  | "too_many_members"
  | "total_too_large"
  | "write_failed";

/** A stable packing refusal code for VS Code to translate. */
export class LessonPackError extends Error {
  readonly code: LessonPackErrorCode;
  readonly member?: string;
  readonly systemCode?: string;

  constructor(code: LessonPackErrorCode, message: string, member?: string, systemCode?: string) {
    super(message);
    this.name = "LessonPackError";
    this.code = code;
    if (member !== undefined) this.member = member;
    if (systemCode !== undefined) this.systemCode = systemCode;
  }
}

const SELF_STUDY_ID_PREFIX = "self-study-";

/**
 * The name of a lesson's file. A lesson the assistant created keeps the identifier self-study-<name> after a
 * teacher approves it (its folder and the recorded progress hang on that identifier), but nothing in the file
 * handed to students is self-study any more: it is named <name>.studium.zip. Every other lesson, and a name
 * that could not name a file, keeps <bundle_id>.studium.zip. Same rule as _pack_file_stem in
 * tools/experience_packet.py.
 */
export function lessonFileName(bundleId: string, authoringMode: unknown): string {
  const rest = bundleId.startsWith(SELF_STUDY_ID_PREFIX) ? bundleId.slice(SELF_STUDY_ID_PREFIX.length) : "";
  const stem = authoringMode === "teacher" && rest !== "" && bundleIdProblem(rest) === null ? rest : bundleId;
  return `${stem}.studium.zip`;
}

export interface WriteLessonFileOptions {
  lessonDir: string;
  outDir: string;
}

export interface WrittenLessonFile {
  path: string;
  fileName: string;
  bundleId: string;
  lessonSha256: string;
  assetCount: number;
}

interface Asset {
  member: string;
  path: string;
  size: number;
}

const MAX_MEMBER_NAME_BYTES = 1024;
const SKIPPED_FILES = new Set(["icon\r", "thumbs.db", "desktop.ini"]);

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function systemCode(error: unknown): string {
  return typeof (error as NodeJS.ErrnoException)?.code === "string"
    ? (error as NodeJS.ErrnoException).code!
    : "EUNKNOWN";
}

function folded(name: string): string {
  return name.normalize("NFC").toUpperCase().toLowerCase().normalize("NFC");
}

function byCodePoint(left: string, right: string): number {
  const leftPoints = Array.from(left);
  const rightPoints = Array.from(right);
  for (let index = 0; index < Math.min(leftPoints.length, rightPoints.length); index += 1) {
    const difference = leftPoints[index]!.codePointAt(0)! - rightPoints[index]!.codePointAt(0)!;
    if (difference !== 0) return difference;
  }
  return leftPoints.length - rightPoints.length;
}

/** The first names that collide on a case/normalisation-insensitive file system, or null. */
export function assetDuplicate(members: readonly string[]): [string, string] | null {
  const files = new Map<string, string>();
  const folders = new Map<string, string>();
  for (const member of members) {
    const key = folded(member);
    const sameFile = files.get(key);
    if (sameFile !== undefined) return [sameFile, member];
    const inFolder = folders.get(key);
    if (inFolder !== undefined) return [member, inFolder];
    const parts = key.split("/");
    for (let depth = 1; depth < parts.length; depth += 1) {
      const parent = parts.slice(0, depth).join("/");
      const folderIsFile = files.get(parent);
      if (folderIsFile !== undefined) return [folderIsFile, member];
      if (!folders.has(parent)) folders.set(parent, member);
    }
    files.set(key, member);
  }
  return null;
}

function skipped(name: string): boolean {
  return name.startsWith(".") || SKIPPED_FILES.has(name.toLowerCase());
}

function portableMemberProblem(member: string): string | null {
  if (Buffer.byteLength(`assets/${member}`, "utf8") > MAX_MEMBER_NAME_BYTES) return "path exceeds 1024 UTF-8 bytes";
  for (const segment of member.split("/")) {
    const problem = assetSegmentProblem(segment);
    if (problem !== null) return problem;
  }
  return null;
}

async function pathKind(path: string): Promise<"missing" | "symlink" | "directory" | "file" | "other"> {
  try {
    const entry = await lstat(path);
    if (entry.isSymbolicLink()) return "symlink";
    if (entry.isDirectory()) return "directory";
    if (entry.isFile()) return "file";
    return "other";
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return "missing";
    throw error;
  }
}

async function collectFrom(root: string, current: string, found: Asset[]): Promise<void> {
  const names = (await readdir(current)).sort(byCodePoint);
  for (const name of names) {
    if (skipped(name)) continue;
    const path = join(current, name);
    const member = relative(root, path).split(sep).join("/");
    const kind = await pathKind(path);
    if (kind === "symlink") throw new LessonPackError("asset_symlink", `assets/${member} is a symbolic link`, member);
    if (kind === "directory") {
      await collectFrom(root, path, found);
      continue;
    }
    if (kind !== "file") continue;
    const problem = portableMemberProblem(member);
    if (problem !== null) throw new LessonPackError("asset_name", `assets/${member} has a non-portable name (${problem})`, member);
    const size = (await stat(path)).size;
    if (size > MAX_ASSET_BYTES) throw new LessonPackError("asset_too_large", `assets/${member} exceeds ${MAX_ASSET_BYTES} bytes`, member);
    found.push({ member, path, size });
  }
}

async function collectAssets(lessonDir: string): Promise<Asset[]> {
  const root = join(lessonDir, "assets");
  const kind = await pathKind(root);
  if (kind === "missing") return [];
  if (kind === "symlink") throw new LessonPackError("asset_symlink", "assets/ is a symbolic link", "");
  if (kind !== "directory") return [];
  const found: Asset[] = [];
  await collectFrom(root, root, found);
  found.sort((left, right) => byCodePoint(left.member, right.member));
  const duplicate = assetDuplicate(found.map((asset) => asset.member));
  if (duplicate !== null) {
    throw new LessonPackError("asset_duplicate", `assets/${duplicate[0]} and assets/${duplicate[1]} collide on portable file systems`, duplicate[1]);
  }
  return found;
}

async function readRequired(path: string, code: "lesson_unreadable" | "approval_missing"): Promise<Buffer> {
  try {
    const entry = await lstat(path);
    if (!entry.isFile()) throw new Error("not a regular file");
    return await readFile(path);
  } catch (error) {
    throw new LessonPackError(code, code === "lesson_unreadable" ? "lesson.json cannot be read" : "approval.json is missing", undefined, systemCode(error));
  }
}

function checkedLesson(bytes: Buffer): { bundleId: string; authoringMode: unknown } {
  let raw: unknown;
  try { raw = JSON.parse(bytes.toString("utf8")); }
  catch { throw new LessonPackError("invalid_lesson", "lesson.json is not valid JSON"); }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new LessonPackError("invalid_lesson", "lesson.json is not a lesson bundle");
  }
  const metadata = (raw as Record<string, unknown>)["metadata"];
  if (typeof metadata !== "object" || metadata === null || typeof (metadata as Record<string, unknown>)["title"] !== "string") {
    throw new LessonPackError("invalid_lesson", "lesson.json has no metadata.title");
  }
  const bundleId = (raw as Record<string, unknown>)["bundle_id"];
  if (typeof bundleId !== "string") throw new LessonPackError("bad_bundle_id", "bundle_id cannot name a lesson file");
  const problem = bundleIdProblem(bundleId);
  if (problem !== null) throw new LessonPackError("bad_bundle_id", `bundle_id cannot name a lesson file (${problem})`);
  const authoring = (metadata as Record<string, unknown>)["authoring"];
  const authoringMode = typeof authoring === "object" && authoring !== null ? (authoring as Record<string, unknown>)["mode"] : undefined;
  return { bundleId, authoringMode };
}

async function archiveMembers(lessonDir: string): Promise<{ members: ZipMember[]; bundleId: string; authoringMode: unknown; lessonSha256: string; assetCount: number }> {
  const lessonBytes = await readRequired(join(lessonDir, "lesson.json"), "lesson_unreadable");
  if (lessonBytes.length > MAX_LESSON_JSON_BYTES) throw new LessonPackError("lesson_too_large", `lesson.json exceeds ${MAX_LESSON_JSON_BYTES} bytes`);
  const { bundleId, authoringMode } = checkedLesson(lessonBytes);
  const approvalBytes = await readRequired(join(lessonDir, "approval.json"), "approval_missing");
  if (approvalBytes.length > MAX_APPROVAL_BYTES) throw new LessonPackError("approval_too_large", `approval.json exceeds ${MAX_APPROVAL_BYTES} bytes`);
  const lessonSha256 = sha256(lessonBytes);
  let approval: Record<string, unknown>;
  try {
    const raw = JSON.parse(approvalBytes.toString("utf8"));
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error("not an object");
    approval = raw as Record<string, unknown>;
  } catch {
    throw new LessonPackError("approval_stale", "approval.json is not a valid approval for lesson.json");
  }
  if (approval["schema"] !== "studium-approval/1" || approval["bundle_sha256"] !== lessonSha256) {
    throw new LessonPackError("approval_stale", "approval.json does not match lesson.json");
  }
  const reviewer = approval["reviewer"];
  const reviewedAt = approval["reviewed_at"];
  if (typeof reviewer !== "string" || !reviewer.trim() || typeof reviewedAt !== "string" || !reviewedAt.trim()) {
    throw new LessonPackError("approval_incomplete", "approval.json has no reviewer or review date");
  }
  const assets = await collectAssets(lessonDir);
  if (assets.length + 2 > MAX_ARCHIVE_MEMBERS) {
    throw new LessonPackError("too_many_members", `lesson file would contain more than ${MAX_ARCHIVE_MEMBERS} members`);
  }
  const total = lessonBytes.length + approvalBytes.length + assets.reduce((sum, asset) => sum + asset.size, 0);
  if (total > MAX_TOTAL_BYTES) throw new LessonPackError("total_too_large", `lesson file exceeds ${MAX_TOTAL_BYTES} uncompressed bytes`);
  const members: ZipMember[] = [
    { name: "lesson.json", bytes: lessonBytes },
    { name: "approval.json", bytes: approvalBytes },
  ];
  for (const asset of assets) members.push({ name: `assets/${asset.member}`, bytes: await readFile(asset.path) });
  return { members, bundleId, authoringMode, lessonSha256, assetCount: assets.length };
}

/** Write the lesson file (named by lessonFileName) through a temporary sibling and atomically replace an old file. */
export async function writeLessonFile(options: WriteLessonFileOptions): Promise<WrittenLessonFile> {
  let archive: Awaited<ReturnType<typeof archiveMembers>>;
  try {
    archive = await archiveMembers(options.lessonDir);
  } catch (error) {
    if (error instanceof LessonPackError) throw error;
    throw new LessonPackError("asset_unreadable", "lesson assets could not be read; nothing was written", undefined, systemCode(error));
  }
  const fileName = lessonFileName(archive.bundleId, archive.authoringMode);
  const path = join(options.outDir, fileName);
  const temporary = join(options.outDir, `.${fileName}.${randomBytes(8).toString("hex")}.tmp`);
  try {
    await mkdir(options.outDir, { recursive: true });
    await writeFile(temporary, zipBytes(archive.members), { flag: "wx" });
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw new LessonPackError("write_failed", "the lesson file could not be written; the previous file was not changed", undefined, systemCode(error));
  }
  return { path, fileName, bundleId: archive.bundleId, lessonSha256: archive.lessonSha256, assetCount: archive.assetCount };
}
