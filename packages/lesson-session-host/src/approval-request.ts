import { join } from "node:path";
import { COURSE_ID_PATTERN } from "./community-bundles.js";

export const APPROVALS_DIR = "_approvals";
export const APPROVAL_REQUEST_SCHEMA = "studium-approval-request/1" as const;
export const APPROVAL_RESULT_SCHEMA = "studium-approval-result/1" as const;
export const APPROVAL_REQUEST_MAX_AGE_MS = 60 * 60 * 1000;

export interface ApprovalRequest {
  schema: typeof APPROVAL_REQUEST_SCHEMA;
  course_id: string;
  requested_at: string;
}

export interface ApprovalResult {
  schema: typeof APPROVAL_RESULT_SCHEMA;
  course_id: string;
  outcome: "approved" | "declined";
  decided_at: string;
}

function checkedCourseId(courseId: string): string {
  if (!COURSE_ID_PATTERN.test(courseId)) {
    throw new Error(`invalid course_id ${JSON.stringify(courseId)}: expected ${COURSE_ID_PATTERN.source}`);
  }
  return courseId;
}

/** Path of the request that asks VS Code to show one lesson's approval window. */
export function approvalRequestPath(libraryRoot: string, courseId: string): string {
  return join(libraryRoot, APPROVALS_DIR, `${checkedCourseId(courseId)}.request.json`);
}

/** Path of the teacher's outcome, beside the request that caused the window. */
export function approvalResultPath(libraryRoot: string, courseId: string): string {
  return join(libraryRoot, APPROVALS_DIR, `${checkedCourseId(courseId)}.result.json`);
}

/** A request record with an explicit timestamp, suitable for JSON serialization. */
export function approvalRequest(courseId: string, requestedAt = new Date()): ApprovalRequest {
  return { schema: APPROVAL_REQUEST_SCHEMA, course_id: checkedCourseId(courseId), requested_at: requestedAt.toISOString() };
}

/** A result record with an explicit timestamp, suitable for JSON serialization. */
export function approvalResult(
  courseId: string,
  outcome: ApprovalResult["outcome"],
  decidedAt = new Date(),
): ApprovalResult {
  return { schema: APPROVAL_RESULT_SCHEMA, course_id: checkedCourseId(courseId), outcome, decided_at: decidedAt.toISOString() };
}

function parsedObject(serialized: string | Buffer | Uint8Array): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(serialized).toString("utf8"));
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? value as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

function timestamp(value: unknown): { text: string; milliseconds: number } | null {
  if (typeof value !== "string") return null;
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds) || new Date(milliseconds).toISOString() !== value) return null;
  return { text: value, milliseconds };
}

/** Parse a request fail-safe; malformed, mismatched, future or expired requests are absent. */
export function parseApprovalRequest(
  serialized: string | Buffer | Uint8Array,
  expectedCourseId: string,
  nowMs = Date.now(),
): ApprovalRequest | null {
  const record = parsedObject(serialized);
  const requestedAt = timestamp(record?.["requested_at"]);
  if (!record || record["schema"] !== APPROVAL_REQUEST_SCHEMA || record["course_id"] !== expectedCourseId || !requestedAt) return null;
  const age = nowMs - requestedAt.milliseconds;
  if (age < 0 || age > APPROVAL_REQUEST_MAX_AGE_MS) return null;
  return { schema: APPROVAL_REQUEST_SCHEMA, course_id: expectedCourseId, requested_at: requestedAt.text };
}

/** Parse an approval-window outcome fail-safe; a malformed or mismatched result is absent. */
export function parseApprovalResult(
  serialized: string | Buffer | Uint8Array,
  expectedCourseId: string,
): ApprovalResult | null {
  const record = parsedObject(serialized);
  const decidedAt = timestamp(record?.["decided_at"]);
  const outcome = record?.["outcome"];
  if (!record || record["schema"] !== APPROVAL_RESULT_SCHEMA || record["course_id"] !== expectedCourseId || !decidedAt
    || (outcome !== "approved" && outcome !== "declined")) return null;
  return { schema: APPROVAL_RESULT_SCHEMA, course_id: expectedCourseId, outcome, decided_at: decidedAt.text };
}
