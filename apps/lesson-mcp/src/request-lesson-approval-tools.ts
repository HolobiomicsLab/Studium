import { randomBytes } from "node:crypto";
import { lstat, mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  LessonApprovalError,
  approvalRequest,
  approvalRequestPath,
  approvalResultPath,
  checkApprovable,
  draftedByOf,
  lessonFileName,
  packInstruction,
  parseApprovalRequest,
  parseApprovalResult,
  readApproval,
} from "@studium/lesson-session-host";

export const LESSON_APPROVAL_TOOL_NAMES = ["request_lesson_approval"] as const;

export interface LessonApprovalToolsContext {
  /** The person's lesson library; null when this server has no writable library. */
  libraryRoot: () => string | null;
  now?: () => Date;
}

type ToolReply = {
  content: Array<{ type: "text"; text: string }>;
  isError?: true;
};

type RequestToolErrorCode =
  | "invalid_course_id"
  | "library_unavailable"
  | "lesson_not_found"
  | "lesson_not_direct"
  | "lesson_outside_library"
  | "lesson_changed"
  | "request_write_failed";

class RequestToolError extends Error {
  readonly code: RequestToolErrorCode;

  constructor(code: RequestToolErrorCode, message: string) {
    super(message);
    this.name = "RequestToolError";
    this.code = code;
  }
}

function text(data: unknown): ToolReply {
  return { content: [{ type: "text", text: JSON.stringify(data) }] };
}

function failure(error: unknown): ToolReply {
  const known = error instanceof RequestToolError || error instanceof LessonApprovalError;
  const message = known ? error.message : "the approval request could not be prepared";
  return {
    content: [{ type: "text", text: JSON.stringify({
      code: known ? error.code : "request_lesson_approval_failed",
      error: message,
      message,
    }) }],
    isError: true,
  };
}

function staysInside(root: string, target: string): boolean {
  const path = relative(root, target);
  return path !== "" && !path.startsWith(`..${sep}`) && path !== ".." && !isAbsolute(path);
}

async function directLessonDir(libraryRoot: string | null, courseId: string): Promise<{ library: string; lessonDir: string }> {
  if (!libraryRoot) throw new RequestToolError("library_unavailable", "this server has no personal lesson library");
  let library: string;
  try { library = await realpath(libraryRoot); }
  catch { throw new RequestToolError("library_unavailable", "the personal lesson library cannot be read"); }
  const entry = join(library, courseId);
  let target: string;
  try { target = await realpath(entry); }
  catch { throw new RequestToolError("lesson_not_found", `no lesson named ${courseId} is in the personal library`); }
  if (!staysInside(library, target)) {
    throw new RequestToolError("lesson_outside_library", `the lesson ${courseId} resolves outside the personal library`);
  }
  if (dirname(target) !== library) {
    throw new RequestToolError("lesson_not_direct", `the lesson ${courseId} is not a direct folder of the personal library`);
  }
  const entryInfo = await lstat(entry);
  const targetInfo = await lstat(target);
  if (entryInfo.isSymbolicLink() || !targetInfo.isDirectory()) {
    throw new RequestToolError("lesson_not_direct", `the lesson ${courseId} is not a direct lesson folder`);
  }
  return { library, lessonDir: target };
}

async function readFileOrNull(path: string): Promise<Buffer | null> {
  try { return await readFile(path); }
  catch { return null; }
}

async function existingDecline(library: string, courseId: string, nowMs: number): Promise<string | null> {
  const requestBytes = await readFileOrNull(approvalRequestPath(library, courseId));
  const resultBytes = await readFileOrNull(approvalResultPath(library, courseId));
  if (!requestBytes || !resultBytes) return null;
  const request = parseApprovalRequest(requestBytes, courseId, nowMs);
  const result = parseApprovalResult(resultBytes, courseId);
  if (!request || !result || result.outcome !== "declined") return null;
  return Date.parse(result.decided_at) > Date.parse(request.requested_at) ? result.decided_at : null;
}

async function waitingRequest(library: string, courseId: string, nowMs: number): Promise<boolean> {
  const requestBytes = await readFileOrNull(approvalRequestPath(library, courseId));
  return requestBytes !== null && parseApprovalRequest(requestBytes, courseId, nowMs) !== null;
}

async function packedLessonPath(library: string, fileName: string): Promise<string | null> {
  const path = resolve(dirname(library), "outbox", fileName);
  try { return (await lstat(path)).isFile() ? path : null; }
  catch { return null; }
}

function lessonLanguage(language: string): "fr" | "en" {
  return language.trim().slice(0, 2).toLowerCase() === "fr" ? "fr" : "en";
}

async function approvedReply(library: string, lessonDir: string, courseId: string) {
  const checked = await checkApprovable(lessonDir);
  const approval = await readApproval(lessonDir, checked.lessonSha256);
  const currentBytes = await readFile(join(lessonDir, "lesson.json"));
  if (!currentBytes.equals(checked.lessonBytes)) {
    throw new RequestToolError("lesson_changed", "lesson.json changed while its approval state was being read; try again");
  }
  if (checked.bundle.metadata.authoring?.mode === "self_study" || !approval.recorded || !approval.matches
    || !approval.reviewer || !approval.reviewed_at) return null;
  const fileName = lessonFileName(checked.bundle.bundle_id, checked.bundle.metadata.authoring?.mode);
  const fingerprint = checked.lessonSha256.slice(0, 12);
  return {
    status: "approved",
    course_id: courseId,
    message_for_person: `The lesson is approved for its current contents by ${approval.reviewer}.`,
    reviewer: approval.reviewer,
    reviewed_at: approval.reviewed_at,
    fingerprint,
    lesson_file: await packedLessonPath(library, fileName),
    instruction: packInstruction({
      title: checked.bundle.metadata.title,
      reviewer: approval.reviewer,
      date: approval.reviewed_at.slice(0, 10),
      fingerprint,
      file: fileName,
      language: lessonLanguage(checked.bundle.metadata.language),
      draftedWithAi: draftedByOf(checked.bundle.metadata) === "agent",
    }),
  };
}

async function writeRequest(library: string, courseId: string, now: Date): Promise<void> {
  const path = approvalRequestPath(library, courseId);
  const temp = `${path}.${randomBytes(8).toString("hex")}.tmp`;
  try {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(temp, JSON.stringify(approvalRequest(courseId, now)) + "\n", { flag: "wx" });
    await rename(temp, path);
  } catch {
    throw new RequestToolError("request_write_failed", "the approval request could not be written to the personal library");
  } finally {
    await rm(temp, { force: true }).catch(() => undefined);
  }
}

async function requestApproval(ctx: LessonApprovalToolsContext, courseId: string) {
  const now = (ctx.now ?? (() => new Date()))();
  try { approvalRequest(courseId, now); }
  catch { throw new RequestToolError("invalid_course_id", "course_id must name one direct lesson folder in the personal library"); }
  const { library, lessonDir } = await directLessonDir(ctx.libraryRoot(), courseId);
  const approved = await approvedReply(library, lessonDir, courseId);
  if (approved) return approved;
  const declinedAt = await existingDecline(library, courseId, now.getTime());
  if (declinedAt) {
    // Reported once: with the pair removed, a later call (the person asked again) writes a new request.
    await rm(approvalResultPath(library, courseId), { force: true });
    await rm(approvalRequestPath(library, courseId), { force: true });
    return {
      status: "declined",
      course_id: courseId,
      decided_at: declinedAt,
      message_for_person: "The person declined this approval request in the Studium VS Code extension.",
    };
  }
  // One window per request, not one per call: a request still waiting is left as it is.
  if (!(await waitingRequest(library, courseId, now.getTime()))) await writeRequest(library, courseId, now);
  return {
    status: "pending",
    course_id: courseId,
    message_for_person: "The person must confirm in the Studium VS Code extension; this tool does not approve the lesson. "
      + "If the window is no longer on screen, the command « Studium: Approve a Lesson for My Students… » opens it again. "
      + "Without that extension the lesson cannot be approved by this route, and automatic assistant approval does not change that.",
  };
}

const DESCRIPTION = "Ask the Studium VS Code extension to show the person an approval window for one lesson in their "
  + "personal library. This tool does not approve a lesson and never writes lesson.json or approval.json. The person "
  + "must confirm in VS Code. Without VS Code open with the Studium extension, nothing will happen. An automatic "
  + "assistant approval setting does not change that. Call again to read the outcome, and never tell the person the "
  + "lesson is approved before the returned status is approved. After declined, call again only if the person asks. It returns pending, "
  + "declined, or approved only when an on-disk approval.json matches the current lesson.json.";

/** Register the human-gated approval-request tool; the server supplies the personal library root. */
export function registerLessonApprovalTools(server: McpServer, ctx: LessonApprovalToolsContext): string[] {
  server.registerTool("request_lesson_approval", {
    description: DESCRIPTION,
    inputSchema: { course_id: z.string().min(1).max(64) },
  }, async ({ course_id }) => {
    try { return text(await requestApproval(ctx, course_id)); }
    catch (error) { return failure(error); }
  });
  return [...LESSON_APPROVAL_TOOL_NAMES];
}
