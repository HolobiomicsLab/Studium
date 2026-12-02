import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { scanCatalog } from "./lesson-catalog.js";
import {
  APPROVAL_REQUEST_MAX_AGE_MS,
  APPROVAL_REQUEST_SCHEMA,
  APPROVAL_RESULT_SCHEMA,
  approvalRequestPath,
  approvalResultPath,
  parseApprovalRequest,
  parseApprovalResult,
} from "./approval-request.js";

const roots: string[] = [];

afterEach(async () => {
  const { rm } = await import("node:fs/promises");
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("approval request channel", () => {
  it("keeps request and result names together under the library's private channel", () => {
    expect(approvalRequestPath("/library", "photosynthese")).toBe("/library/_approvals/photosynthese.request.json");
    expect(approvalResultPath("/library", "photosynthese")).toBe("/library/_approvals/photosynthese.result.json");
    for (const id of ["../escape", "Mon cours", "_approvals"]) {
      expect(() => approvalRequestPath("/library", id)).toThrow(/course_id/);
    }
  });

  it("parses only a fresh request with the expected schema, course and timestamp", () => {
    const now = Date.parse("2026-12-01T10:00:00.000Z");
    const request = JSON.stringify({
      schema: APPROVAL_REQUEST_SCHEMA,
      course_id: "photosynthese",
      requested_at: "2026-12-01T09:00:00.001Z",
    });
    expect(parseApprovalRequest(request, "photosynthese", now)).toEqual({
      schema: APPROVAL_REQUEST_SCHEMA,
      course_id: "photosynthese",
      requested_at: "2026-12-01T09:00:00.001Z",
    });
    expect(parseApprovalRequest(request, "other", now)).toBeNull();
    expect(parseApprovalRequest(request, "photosynthese", now + APPROVAL_REQUEST_MAX_AGE_MS)).toBeNull();
    expect(parseApprovalRequest("{", "photosynthese", now)).toBeNull();
    expect(parseApprovalRequest(JSON.stringify({ schema: APPROVAL_REQUEST_SCHEMA, course_id: "photosynthese", requested_at: "later" }), "photosynthese", now)).toBeNull();
  });

  it("parses a matching approved or declined result and treats malformed data as absent", () => {
    const approved = JSON.stringify({
      schema: APPROVAL_RESULT_SCHEMA,
      course_id: "photosynthese",
      outcome: "approved",
      decided_at: "2026-12-01T10:05:00.000Z",
    });
    expect(parseApprovalResult(approved, "photosynthese")).toEqual({
      schema: APPROVAL_RESULT_SCHEMA,
      course_id: "photosynthese",
      outcome: "approved",
      decided_at: "2026-12-01T10:05:00.000Z",
    });
    expect(parseApprovalResult(approved, "other")).toBeNull();
    expect(parseApprovalResult(JSON.stringify({ schema: APPROVAL_RESULT_SCHEMA, course_id: "photosynthese", outcome: "maybe", decided_at: "2026-12-01T10:05:00.000Z" }), "photosynthese")).toBeNull();
  });

  it("does not expose approval-channel JSON as a lesson", async () => {
    const library = mkdtempSync(join(tmpdir(), "studium-approval-catalog-"));
    roots.push(library);
    mkdirSync(join(library, "_approvals"));
    writeFileSync(approvalRequestPath(library, "photosynthese"), JSON.stringify({
      schema: APPROVAL_REQUEST_SCHEMA,
      course_id: "photosynthese",
      requested_at: "2026-12-01T10:00:00.000Z",
    }));
    const catalog = await scanCatalog([{ kind: "library", dir: library }]);
    expect(catalog.lessons).toEqual([]);
    expect(catalog.courses).toEqual([]);
    expect(catalog.skipped).toBe(0);
  });
});
