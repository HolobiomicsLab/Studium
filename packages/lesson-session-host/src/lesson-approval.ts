// packages/lesson-session-host/src/lesson-approval.ts
//
// INT-STUDIUM-069 lot 1: the teacher-side operation that turns a complete conversational draft
// into the existing approved teacher-bundle state. It has no VS Code dependency; the extension is
// responsible for showing the warning and passes the hash of the bytes the teacher saw.
import { createHash, randomBytes } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { LessonBundleSchema, type LessonBundle } from "@studium/lesson-bundle-schema";
import { lintBundleData, placeholderPaths, type LintFinding } from "./authoring-draft/lint.js";
import { draftedByOf } from "./authoring.js";
import { bundleIdProblem } from "./lesson-archive.js";

export type LessonApprovalErrorCode =
  | "lesson_unreadable"
  | "invalid_json"
  | "invalid_lesson"
  | "placeholders"
  | "lint_errors"
  | "bad_bundle_id"
  | "learner_self_study"
  | "reviewer_empty"
  | "changed_since_check"
  | "write_failed"
  | "restore_failed";

/** A stable refusal code for the extension to translate; messages remain useful to other callers. */
export class LessonApprovalError extends Error {
  readonly code: LessonApprovalErrorCode;
  readonly systemCode?: string;

  constructor(code: LessonApprovalErrorCode, message: string, systemCode?: string) {
    super(message);
    this.name = "LessonApprovalError";
    this.code = code;
    if (systemCode !== undefined) this.systemCode = systemCode;
  }
}

export interface LessonLintSummary {
  errors: number;
  warnings: number;
}

export interface ApprovableLesson {
  bundle: LessonBundle;
  lessonBytes: Buffer;
  lessonSha256: string;
  lint: LessonLintSummary;
  findings: LintFinding[];
}

export interface ApproveLessonOptions {
  lessonDir: string;
  reviewer: string;
  expectedSha256: string;
  toolVersion: string;
  now?: () => Date;
}

export interface ApprovedLesson {
  lessonPath: string;
  approvalPath: string;
  lessonSha256: string;
  reviewer: string;
  reviewedAt: string;
  lint: LessonLintSummary;
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function systemCode(error: unknown): string {
  return typeof (error as NodeJS.ErrnoException)?.code === "string"
    ? (error as NodeJS.ErrnoException).code!
    : "EUNKNOWN";
}

function sortedJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortedJson);
  if (value === null || typeof value !== "object") return value;
  const record = value as Record<string, unknown>;
  return Object.fromEntries(Object.keys(record).sort(byCodePoint).map((key) => [key, sortedJson(record[key])]));
}

/** Code-point order, as Python's sort_keys; JS's default sort compares UTF-16 units. */
function byCodePoint(left: string, right: string): number {
  const leftPoints = Array.from(left);
  const rightPoints = Array.from(right);
  for (let index = 0; index < Math.min(leftPoints.length, rightPoints.length); index += 1) {
    const difference = leftPoints[index]!.codePointAt(0)! - rightPoints[index]!.codePointAt(0)!;
    if (difference !== 0) return difference;
  }
  return leftPoints.length - rightPoints.length;
}

/** The UTF-8 JSON form used by experience_packet.py `_json_bytes`, modulo JS/Python number spelling. */
export function lessonJsonBytes(value: unknown): Buffer {
  return Buffer.from(JSON.stringify(sortedJson(value), null, 2) + "\n", "utf8");
}

function lintSummary(findings: readonly LintFinding[]): LessonLintSummary {
  return {
    errors: findings.filter((finding) => finding.level === "ERROR").length,
    warnings: findings.filter((finding) => finding.level === "WARN").length,
  };
}

/** Validate every precondition shared by approval and its warning dialog without writing anything. */
export async function checkApprovable(lessonDir: string): Promise<ApprovableLesson> {
  const lessonPath = join(lessonDir, "lesson.json");
  let lessonBytes: Buffer;
  try {
    lessonBytes = await readFile(lessonPath);
  } catch (error) {
    throw new LessonApprovalError("lesson_unreadable", "lesson.json cannot be read", systemCode(error));
  }
  let raw: unknown;
  try {
    raw = JSON.parse(lessonBytes.toString("utf8"));
  } catch {
    throw new LessonApprovalError("invalid_json", "lesson.json is not valid JSON");
  }
  const parsed = LessonBundleSchema.safeParse(raw);
  if (!parsed.success) {
    throw new LessonApprovalError("invalid_lesson", "lesson.json does not match the lesson bundle schema");
  }
  // Only an assistant's draft becomes a lesson for students here: a lesson a learner wrote for themself stays theirs.
  if (parsed.data.metadata.authoring?.mode === "self_study" && draftedByOf(parsed.data.metadata) !== "agent") {
    throw new LessonApprovalError("learner_self_study", "a self-study lesson its learner wrote is not approved for students");
  }
  const remaining = placeholderPaths(raw);
  if (remaining.length > 0) {
    throw new LessonApprovalError("placeholders", `lesson.json has ${remaining.length} unfilled placeholder(s); first: ${remaining[0]}`);
  }
  const findings = lintBundleData(raw, { bundleDir: lessonDir }).findings;
  const lint = lintSummary(findings);
  if (lint.errors > 0) {
    throw new LessonApprovalError("lint_errors", `lesson.json has ${lint.errors} bundle lint error(s)`);
  }
  const problem = bundleIdProblem(parsed.data.bundle_id);
  if (problem !== null) {
    throw new LessonApprovalError("bad_bundle_id", `bundle_id cannot name a lesson file (${problem})`);
  }
  return { bundle: raw as LessonBundle, lessonBytes, lessonSha256: sha256(lessonBytes), lint, findings };
}

function reviewedAt(now: Date): string {
  return now.toISOString().slice(0, 19) + "Z";
}

function siblingTemp(path: string): string {
  return `${path}.${randomBytes(8).toString("hex")}.tmp`;
}

async function writeTemp(path: string, bytes: Buffer): Promise<void> {
  try {
    await writeFile(path, bytes, { flag: "wx" });
  } catch (error) {
    throw new LessonApprovalError("write_failed", "approval files could not be prepared; nothing was changed", systemCode(error));
  }
}

async function restoreLesson(lessonPath: string, previous: Buffer): Promise<void> {
  const restorePath = siblingTemp(lessonPath);
  try {
    await writeFile(restorePath, previous, { flag: "wx" });
    await rename(restorePath, lessonPath);
  } catch (error) {
    await rm(restorePath, { force: true }).catch(() => undefined);
    throw new LessonApprovalError("restore_failed", "approval.json could not be installed and lesson.json could not be restored", systemCode(error));
  }
}

/** Approve the exact lesson bytes shown to the teacher, with rollback if the second replace fails. */
export async function approveLesson(options: ApproveLessonOptions): Promise<ApprovedLesson> {
  const reviewer = options.reviewer.trim();
  if (!reviewer) throw new LessonApprovalError("reviewer_empty", "reviewer must not be empty");
  const lessonPath = join(options.lessonDir, "lesson.json");
  let shownBytes: Buffer;
  try {
    shownBytes = await readFile(lessonPath);
  } catch (error) {
    throw new LessonApprovalError("lesson_unreadable", "lesson.json cannot be read", systemCode(error));
  }
  if (sha256(shownBytes) !== options.expectedSha256) {
    throw new LessonApprovalError("changed_since_check", "lesson.json changed since it was shown for approval");
  }
  const checked = await checkApprovable(options.lessonDir);
  if (checked.lessonSha256 !== options.expectedSha256) {
    throw new LessonApprovalError("changed_since_check", "lesson.json changed since it was shown for approval");
  }

  const timestamp = reviewedAt((options.now ?? (() => new Date()))());
  const mutable = structuredClone(checked.bundle) as unknown as Record<string, unknown>;
  mutable["validated_by"] = reviewer;
  mutable["validated_at"] = timestamp;
  const metadata = mutable["metadata"] as Record<string, unknown>;
  const authoring = metadata["authoring"] as Record<string, unknown> | undefined;
  metadata["authoring"] = { ...(authoring ?? {}), mode: "teacher" };
  const finalLessonBytes = lessonJsonBytes(mutable);
  const finalSha256 = sha256(finalLessonBytes);
  const checklist = authoring?.["drafted_by"] === "agent" ? { ai_drafted_notice: "shown" } : {};
  const approvalBytes = lessonJsonBytes({
    schema: "studium-approval/1",
    bundle_sha256: finalSha256,
    reviewer,
    reviewed_at: timestamp,
    checklist,
    lint: checked.lint,
    tool: `studium-vscode approve ${options.toolVersion}`,
  });
  const approvalPath = join(options.lessonDir, "approval.json");
  const lessonTemp = siblingTemp(lessonPath);
  const approvalTemp = siblingTemp(approvalPath);

  try {
    let current: Buffer;
    try {
      current = await readFile(lessonPath);
    } catch (error) {
      throw new LessonApprovalError("lesson_unreadable", "lesson.json cannot be read", systemCode(error));
    }
    if (sha256(current) !== options.expectedSha256) {
      throw new LessonApprovalError("changed_since_check", "lesson.json changed since it was shown for approval");
    }
    await writeTemp(lessonTemp, finalLessonBytes);
    await writeTemp(approvalTemp, approvalBytes);
    try {
      await rename(lessonTemp, lessonPath);
    } catch (error) {
      throw new LessonApprovalError("write_failed", "lesson.json could not be replaced; nothing was changed", systemCode(error));
    }
    try {
      await rename(approvalTemp, approvalPath);
    } catch (error) {
      await restoreLesson(lessonPath, checked.lessonBytes);
      throw new LessonApprovalError("write_failed", "approval.json could not be installed; lesson.json was restored", systemCode(error));
    }
  } finally {
    await Promise.all([
      rm(lessonTemp, { force: true }).catch(() => undefined),
      rm(approvalTemp, { force: true }).catch(() => undefined),
    ]);
  }
  return {
    lessonPath,
    approvalPath,
    lessonSha256: finalSha256,
    reviewer,
    reviewedAt: timestamp,
    lint: checked.lint,
  };
}
