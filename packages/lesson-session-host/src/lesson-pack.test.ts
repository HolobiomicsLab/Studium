// packages/lesson-session-host/src/lesson-pack.test.ts
//
// INT-STUDIUM-069 lot 1: a lesson file contains only the approved lesson, its approval and safe
// assets, in Python pack order, and every refusal happens before the destination is replaced.
import { createHash } from "node:crypto";
import {
  mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, truncateSync, unlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { inspectLessonArchiveBytes } from "./lesson-archive.js";
import { approveLesson } from "./lesson-approval.js";
import { assetDuplicate, lessonFileName, LessonPackError, writeLessonFile } from "./lesson-pack.js";
import { readPublishableLesson } from "./publish-check.js";

const roots: string[] = [];
const NOW = new Date("2026-12-01T10:15:30.000Z");

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function lesson(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema_version: "1.4", bundle_id: "self-study-chimie", source_plan_id: "source-set-1",
    metadata: {
      title: "Équilibres chimiques", target: "L1", duration_minutes: 5, language: "fr", discipline: "chimie",
      authoring: { mode: "self_study", author_is_learner: false, drafted_by: "agent" },
    },
    concepts: [{ id: "c1", title: "Équilibre", description: "Un équilibre", bloom_level_target: "understand" }],
    scenes: [{ id: "s1", type: "intro", title: "Introduction", objective_refs: [], concept_refs: ["c1"],
      estimated_seconds: 30, adaptation_hooks: [], markdown: "Deux sens." }],
    rules: [], validated_by: "SELF-STUDY — not teacher-validated", validated_at: "2026-12-01T09:00:00.000Z",
    ...overrides,
  };
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

async function approvedCourse(): Promise<{ root: string; dir: string; out: string }> {
  const root = mkdtempSync(join(tmpdir(), "studium-pack-"));
  roots.push(root);
  const dir = join(root, "course");
  const out = join(root, "outbox");
  mkdirSync(dir);
  const bytes = Buffer.from(JSON.stringify(lesson()));
  writeFileSync(join(dir, "lesson.json"), bytes);
  await approveLesson({ lessonDir: dir, reviewer: "Élise", expectedSha256: sha256(bytes), toolVersion: "0.10.0", now: () => NOW });
  return { root, dir, out };
}

function zipNames(bytes: Buffer): string[] {
  const names: string[] = [];
  for (let at = 0; at + 46 <= bytes.length; at++) {
    if (bytes.readUInt32LE(at) !== 0x02014b50) continue;
    const length = bytes.readUInt16LE(at + 28);
    names.push(bytes.subarray(at + 46, at + 46 + length).toString("utf8"));
    at += 45 + length + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
  }
  return names;
}

async function refuse(dir: string, out: string, code: string): Promise<void> {
  await expect(writeLessonFile({ lessonDir: dir, outDir: out })).rejects.toMatchObject({ name: "LessonPackError", code });
}

describe("lessonFileName", () => {
  it("drops self-study- from the file of an assistant-created lesson a teacher approved", () => {
    expect(lessonFileName("self-study-chimie", "teacher")).toBe("chimie.studium.zip");
  });

  it("keeps the identifier for every other lesson", () => {
    expect(lessonFileName("chimie-l1", "teacher")).toBe("chimie-l1.studium.zip");
    expect(lessonFileName("chimie-l1", undefined)).toBe("chimie-l1.studium.zip");
    expect(lessonFileName("self-study-chimie", "self_study")).toBe("self-study-chimie.studium.zip");
    expect(lessonFileName("self-study-chimie", undefined)).toBe("self-study-chimie.studium.zip");
  });

  it("keeps the identifier when what follows the prefix cannot name a file", () => {
    expect(lessonFileName("self-study-", "teacher")).toBe("self-study-.studium.zip");
    expect(lessonFileName("self-study-con", "teacher")).toBe("self-study-con.studium.zip");
  });
});

describe("writeLessonFile", () => {
  it("writes Python pack's member order and fixed date, accepted unchanged by both readers", async () => {
    const { dir, out } = await approvedCourse();
    mkdirSync(join(dir, "assets", "figures"), { recursive: true });
    writeFileSync(join(dir, "assets", "z.txt"), "z");
    writeFileSync(join(dir, "assets", "figures", "é.png"), "png");
    writeFileSync(join(dir, "assets", ".ignored"), "hidden");
    const written = await writeLessonFile({ lessonDir: dir, outDir: out });
    const bytes = readFileSync(written.path);

    expect(zipNames(bytes)).toEqual(["lesson.json", "approval.json", "assets/figures/é.png", "assets/z.txt"]);
    expect(bytes.readUInt16LE(10)).toBe(0); // DOS time 00:00:00
    expect(bytes.readUInt16LE(12)).toBe(0x5021); // 2020-01-01
    expect(inspectLessonArchiveBytes(bytes).summary).toMatchObject({
      bundleId: "self-study-chimie", assetCount: 2, ignoredMembers: 0,
      approval: { recorded: true, matches: true, reviewer: "Élise" },
    });
    expect(written).toMatchObject({ fileName: "chimie.studium.zip", bundleId: "self-study-chimie" });
    await expect(readPublishableLesson(written.path)).resolves.toMatchObject({ fileName: "chimie.studium.zip" });
  });

  it("atomically replaces an existing lesson file", async () => {
    const { dir, out } = await approvedCourse();
    mkdirSync(out);
    const path = join(out, "chimie.studium.zip");
    writeFileSync(path, "old");
    await writeLessonFile({ lessonDir: dir, outDir: out });
    expect(readFileSync(path).subarray(0, 4).toString("hex")).toBe("504b0304");
  });

  it("refuses missing, stale and incomplete approval records", async () => {
    const { dir, out } = await approvedCourse();
    const approvalPath = join(dir, "approval.json");
    const approval = JSON.parse(readFileSync(approvalPath, "utf8"));
    unlinkSync(approvalPath);
    await refuse(dir, out, "approval_missing");
    writeFileSync(approvalPath, JSON.stringify({ ...approval, bundle_sha256: "0".repeat(64) }));
    await refuse(dir, out, "approval_stale");
    writeFileSync(approvalPath, JSON.stringify({ ...approval, reviewer: "" }));
    await refuse(dir, out, "approval_incomplete");
    writeFileSync(approvalPath, "not json");
    await refuse(dir, out, "approval_stale");
  });

  it("refuses an unreadable or oversized lesson before creating the outbox", async () => {
    const { dir, out } = await approvedCourse();
    writeFileSync(join(dir, "lesson.json"), "{}");
    await refuse(dir, out, "invalid_lesson");
    writeFileSync(join(dir, "lesson.json"), Buffer.alloc(8 * 1024 * 1024 + 1, 0x20));
    await refuse(dir, out, "lesson_too_large");
  });

  it("refuses an unsafe bundle id and an oversized approval", async () => {
    const { dir, out } = await approvedCourse();
    const lessonPath = join(dir, "lesson.json");
    const raw = JSON.parse(readFileSync(lessonPath, "utf8"));
    raw.bundle_id = "../outside";
    const bytes = Buffer.from(JSON.stringify(raw));
    writeFileSync(lessonPath, bytes);
    writeFileSync(join(dir, "approval.json"), JSON.stringify({
      schema: "studium-approval/1", bundle_sha256: sha256(bytes), reviewer: "Élise", reviewed_at: NOW.toISOString(),
    }));
    await refuse(dir, out, "bad_bundle_id");
    raw.bundle_id = "safe";
    const safeBytes = Buffer.from(JSON.stringify(raw));
    writeFileSync(lessonPath, safeBytes);
    writeFileSync(join(dir, "approval.json"), JSON.stringify({
      schema: "studium-approval/1", bundle_sha256: sha256(safeBytes), reviewer: "Élise", reviewed_at: NOW.toISOString(),
      padding: "x".repeat(64 * 1024),
    }));
    await refuse(dir, out, "approval_too_large");
  });

  it("refuses an assets symlink and a non-portable member name", async () => {
    const { root, dir, out } = await approvedCourse();
    mkdirSync(join(root, "real-assets"));
    symlinkSync(join(root, "real-assets"), join(dir, "assets"));
    await refuse(dir, out, "asset_symlink");
    unlinkSync(join(dir, "assets"));
    mkdirSync(join(dir, "assets"));
    writeFileSync(join(dir, "assets", "bad:name.txt"), "bad");
    await refuse(dir, out, "asset_name");
  });

  it("detects portable-name duplicates including file/folder collisions", () => {
    expect(assetDuplicate(["Figure.png", "figure.PNG"])).toEqual(["Figure.png", "figure.PNG"]);
    expect(assetDuplicate(["résumé/x.txt", "résumé"])).toEqual(["résumé", "résumé/x.txt"]);
  });

  it("refuses an oversized asset, too many members and an oversized total", async () => {
    const { dir, out } = await approvedCourse();
    mkdirSync(join(dir, "assets"));
    const huge = join(dir, "assets", "huge.bin");
    writeFileSync(huge, "");
    truncateSync(huge, 50 * 1024 * 1024 + 1);
    await refuse(dir, out, "asset_too_large");
    unlinkSync(huge);
    for (let index = 0; index < 1999; index++) writeFileSync(join(dir, "assets", `${index}.txt`), "");
    await refuse(dir, out, "too_many_members");
    rmSync(join(dir, "assets"), { recursive: true });
    mkdirSync(join(dir, "assets"));
    for (let index = 0; index < 4; index++) {
      const path = join(dir, "assets", `${index}.bin`);
      writeFileSync(path, "");
      truncateSync(path, 50 * 1024 * 1024);
    }
    await refuse(dir, out, "total_too_large");
  });

  it("exposes typed stable refusal codes", () => {
    expect(new LessonPackError("approval_missing", "missing")).toMatchObject({ name: "LessonPackError", code: "approval_missing" });
  });

  it("reports an output path that cannot be a directory as a typed write failure", async () => {
    const { root, dir } = await approvedCourse();
    const out = join(root, "not-a-directory");
    writeFileSync(out, "file");
    await refuse(dir, out, "write_failed");
  });
});
