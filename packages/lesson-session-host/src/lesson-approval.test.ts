// packages/lesson-session-host/src/lesson-approval.test.ts
//
// INT-STUDIUM-069 lot 1: the library approval changes an agent-written self-study lesson into the
// already-supported teacher state, binds approval.json to the exact normalised lesson bytes, and
// refuses every precondition before writing either file.
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { authoringOf } from "./authoring.js";
import { loadResolvedBundle } from "./bundle-resolver.js";
import { approveLesson, checkApprovable, LessonApprovalError } from "./lesson-approval.js";

const roots: string[] = [];
const NOW = new Date("2026-12-01T10:15:30.000Z");

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function lesson(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema_version: "1.4",
    bundle_id: "self-study-chimie",
    source_plan_id: "source-set-1",
    metadata: {
      title: "Équilibres chimiques",
      target: "L1",
      duration_minutes: 5,
      language: "fr",
      discipline: "chimie",
      authoring: { mode: "self_study", author_is_learner: false, drafted_by: "agent", note: "Réviser" },
    },
    concepts: [{ id: "c1", title: "Équilibre", description: "Un équilibre", bloom_level_target: "understand" }],
    scenes: [{
      id: "s1", type: "intro", title: "Introduction", objective_refs: [], concept_refs: ["c1"],
      estimated_seconds: 30, adaptation_hooks: [], markdown: "Un équilibre met en jeu deux sens.",
    }],
    rules: [],
    validated_by: "SELF-STUDY — not teacher-validated",
    validated_at: "2026-12-01T09:00:00.000Z",
    ...overrides,
  };
}

function course(raw: Record<string, unknown> = lesson()): { root: string; dir: string; bytes: Buffer } {
  const root = mkdtempSync(join(tmpdir(), "studium-approve-"));
  roots.push(root);
  const dir = join(root, "course");
  const bytes = Buffer.from(JSON.stringify(raw));
  mkdirSync(dir);
  writeFileSync(join(dir, "lesson.json"), bytes);
  return { root, dir, bytes };
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

async function refusal(work: () => Promise<unknown>, code: string): Promise<void> {
  await expect(work()).rejects.toMatchObject({ name: "LessonApprovalError", code });
}

describe("checkApprovable", () => {
  it("validates a complete agent draft in process and reports the bytes the teacher saw", async () => {
    const { dir, bytes } = course();
    const checked = await checkApprovable(dir);
    expect(checked.lessonSha256).toBe(sha256(bytes));
    expect(checked.bundle.bundle_id).toBe("self-study-chimie");
    expect(checked.lint.errors).toBe(0);
    expect(checked.lint.warnings).toBeGreaterThanOrEqual(0);
  });

  it.each([
    ["invalid_json", () => "{"],
    ["invalid_lesson", () => JSON.stringify({ nope: true })],
    ["placeholders", () => JSON.stringify(lesson({ validated_by: "TODO: teacher" }))],
    ["bad_bundle_id", () => JSON.stringify(lesson({ bundle_id: "../outside" }))],
  ])("refuses %s without writing approval.json", async (code, contents) => {
    const { dir } = course();
    writeFileSync(join(dir, "lesson.json"), contents());
    await refusal(() => checkApprovable(dir), code);
    expect(() => readFileSync(join(dir, "approval.json"))).toThrow();
  });

  it("refuses a schema-valid lesson with a linter error", async () => {
    const broken = lesson();
    (broken.scenes as Array<Record<string, unknown>>).push({
      ...(broken.scenes as Array<Record<string, unknown>>)[0]!,
    });
    const { dir } = course(broken);
    await refusal(() => checkApprovable(dir), "lint_errors");
  });
});

describe("approveLesson", () => {
  it("normalises both records, converts only the mode, and is accepted unchanged by existing readers", async () => {
    const { root, dir, bytes } = course();
    const result = await approveLesson({
      lessonDir: dir,
      reviewer: "  Élise Dumont  ",
      expectedSha256: sha256(bytes),
      toolVersion: "0.10.0",
      now: () => NOW,
    });

    const lessonBytes = readFileSync(join(dir, "lesson.json"));
    const approvalBytes = readFileSync(join(dir, "approval.json"));
    expect(lessonBytes.at(-1)).toBe(0x0a);
    expect(approvalBytes.at(-1)).toBe(0x0a);
    const written = JSON.parse(lessonBytes.toString("utf8"));
    expect(written.validated_by).toBe("Élise Dumont");
    expect(written.validated_at).toBe("2026-12-01T10:15:30Z");
    expect(written.metadata.authoring).toMatchObject({ mode: "teacher", drafted_by: "agent", note: "Réviser" });
    expect(Object.keys(written)).toEqual([...Object.keys(written)].sort());
    const approval = JSON.parse(approvalBytes.toString("utf8"));
    expect(approval).toEqual({
      bundle_sha256: sha256(lessonBytes),
      checklist: { ai_drafted_notice: "shown" },
      lint: result.lint,
      reviewed_at: "2026-12-01T10:15:30Z",
      reviewer: "Élise Dumont",
      schema: "studium-approval/1",
      tool: "studium-vscode approve 0.10.0",
    });

    const loaded = await loadResolvedBundle(root, "course/lesson.json");
    expect(loaded.approval).toMatchObject({ recorded: true, matches: true, reviewer: "Élise Dumont" });
    expect(authoringOf(loaded.bundle, { judge: false, approval: loaded.approval })).toMatchObject({
      mode: "teacher", drafted_by: "agent", validated: true, notice: null,
    });
  });

  it("refuses an empty reviewer and leaves the original lesson untouched", async () => {
    const { dir, bytes } = course();
    await refusal(() => approveLesson({
      lessonDir: dir, reviewer: "  ", expectedSha256: sha256(bytes), toolVersion: "0.10.0", now: () => NOW,
    }), "reviewer_empty");
    expect(readFileSync(join(dir, "lesson.json"))).toEqual(bytes);
  });

  it("refuses bytes changed since the teacher saw them and writes nothing", async () => {
    const { dir, bytes } = course();
    writeFileSync(join(dir, "lesson.json"), "{changed and now invalid");
    await refusal(() => approveLesson({
      lessonDir: dir, reviewer: "Élise", expectedSha256: sha256(bytes), toolVersion: "0.10.0", now: () => NOW,
    }), "changed_since_check");
    expect(() => readFileSync(join(dir, "approval.json"))).toThrow();
  });

  it("exposes typed stable refusal codes", () => {
    const error = new LessonApprovalError("reviewer_empty", "reviewer is empty");
    expect(error).toMatchObject({ name: "LessonApprovalError", code: "reviewer_empty" });
  });
});

describe("a self-study lesson a learner wrote for themself", () => {
  // Spec INT-STUDIUM-069, out of scope: only an assistant's draft becomes a lesson for students by this route.
  it("is refused, and nothing is written", async () => {
    const base = lesson();
    const metadata = base["metadata"] as Record<string, unknown>;
    for (const authoring of [
      { mode: "self_study", author_is_learner: true, drafted_by: "learner" },
      { mode: "self_study", author_is_learner: true },
    ]) {
      const { dir, bytes } = course({ ...base, metadata: { ...metadata, authoring } });
      await expect(checkApprovable(dir)).rejects.toMatchObject({ code: "learner_self_study" });
      await expect(approveLesson({ lessonDir: dir, reviewer: "Mme Durand", expectedSha256: sha256(bytes), toolVersion: "0.0.0", now: () => NOW }))
        .rejects.toBeInstanceOf(LessonApprovalError);
      expect(readFileSync(join(dir, "lesson.json")).equals(bytes)).toBe(true);
    }
  });
});
