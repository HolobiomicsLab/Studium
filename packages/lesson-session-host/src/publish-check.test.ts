// packages/lesson-session-host/src/publish-check.test.ts
//
// Moodle connector, lot 2 (plan 2026-11-28-connecteur-moodle-lots2-3, task S3): « approved, fingerprint re-verified »
// before a lesson file is put into a course. The zips are built here the way `pack` writes them (lesson.json then
// approval.json), in a temporary folder.
import { describe, it, expect, afterEach } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { deflateRawSync } from "node:zlib";
import { readPublishableLesson, PublishCheckError } from "./publish-check.js";

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/** A deflated zip with the members in the given order (as pack writes them). */
function zip(entries: { name: string; content: Buffer }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const data = deflateRawSync(e.content);
    const name = Buffer.from(e.name, "utf8");
    const crc = crc32(e.content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(8, 8); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(e.content.length, 22); local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x800, 8); central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(e.content.length, 24);
    central.writeUInt16LE(name.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    centrals.push(central, name);
    offset += 30 + name.length + data.length;
  }
  const centralBytes = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBytes.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBytes, end]);
}

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
function tempDir(): string { const d = mkdtempSync(join(tmpdir(), "publish-check-")); dirs.push(d); return d; }

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
function lesson(extraMetadata: Record<string, unknown> = {}) {
  return {
    schema_version: "1.4", bundle_id: "chem-l1", source_plan_id: "p",
    metadata: { title: "Les orbitales", target: "L1", duration_minutes: 5, language: "fr", discipline: "chimie", ...extraMetadata },
    concepts: [{ id: "c1", title: "Concept", description: "d", bloom_level_target: "understand" }],
    scenes: [
      { id: "s0", type: "intro", title: "I", objective_refs: [], concept_refs: ["c1"], estimated_seconds: 0, adaptation_hooks: [], markdown: "hi" },
      { id: "s1", type: "intro", title: "II", objective_refs: [], concept_refs: ["c1"], estimated_seconds: 0, adaptation_hooks: [], markdown: "ho" },
    ],
    rules: [], validated_by: "teacher", validated_at: "2026-06-10T08:00:00Z",
  };
}
const approval = (lessonBytes: Buffer, over: Record<string, unknown> = {}) => JSON.stringify({
  schema: "studium-approval/1", bundle_sha256: sha(lessonBytes), reviewer: "Élise Dumont", reviewed_at: "2026-11-27T09:00:00Z", ...over,
});

interface Made { path: string; bytes: Buffer }
function packed(opts: { data?: unknown; approval?: false | ((lessonBytes: Buffer) => string); file?: string; members?: { name: string; content: Buffer }[] } = {}): Made {
  const lessonBytes = Buffer.from(JSON.stringify(opts.data ?? lesson()), "utf8");
  const members: { name: string; content: Buffer }[] = [{ name: "lesson.json", content: lessonBytes }];
  if (opts.approval !== false) members.push({ name: "approval.json", content: Buffer.from((opts.approval ?? approval)(lessonBytes), "utf8") });
  members.push(...(opts.members ?? []));
  const bytes = zip(members);
  const path = join(tempDir(), opts.file ?? "chem-l1.studium.zip");
  writeFileSync(path, bytes);
  return { path, bytes };
}
async function refusal(path: string): Promise<string> {
  try { await readPublishableLesson(path); } catch (error) {
    expect(error).toBeInstanceOf(PublishCheckError);
    return (error as PublishCheckError).code;
  }
  throw new Error("expected a refusal");
}
async function refusalMessage(path: string): Promise<string> {
  try { await readPublishableLesson(path); } catch (error) {
    expect(error).toBeInstanceOf(PublishCheckError);
    return (error as PublishCheckError).message;
  }
  throw new Error("expected a refusal");
}

describe("readPublishableLesson", () => {
  it("returns the file's own bytes, the file name pack gives it, and the checked summary and lesson", async () => {
    const made = packed({ members: [{ name: "assets/fig.txt", content: Buffer.from("figure") }] });
    const lessonFile = await readPublishableLesson(made.path);
    expect(lessonFile.bytes.equals(made.bytes)).toBe(true);
    expect(sha(lessonFile.bytes)).toBe(lessonFile.summary.archiveSha256);
    expect(lessonFile.fileName).toBe("chem-l1.studium.zip");
    expect(lessonFile.summary.approval).toMatchObject({ recorded: true, matches: true, reviewer: "Élise Dumont", reviewed_at: "2026-11-27T09:00:00Z" });
    expect(lessonFile.lesson.bundle_id).toBe("chem-l1");
    expect(lessonFile.lesson.metadata.title).toBe("Les orbitales");
  });

  it("names the file after the bundle_id, not after the path it was read from", async () => {
    const made = packed({ file: "renamed.studium.zip" });
    expect((await readPublishableLesson(made.path)).fileName).toBe("chem-l1.studium.zip");
  });

  it("accepts a lesson whose authoring mode is not self-study", async () => {
    const made = packed({ data: lesson({ authoring: { mode: "teacher" } }) });
    await expect(readPublishableLesson(made.path)).resolves.toBeTruthy();
  });

  it("reads the authoring mode, not the bundle id: a teacher-mode lesson whose id starts with self-study- is accepted", async () => {
    // The shipped Discover Studium lesson is such a lesson (bundle_id self-study-discover-studium-en, mode teacher, approved).
    // The file here carries the name an earlier version gave it; the name returned is the one lessonFileName gives now.
    const data = { ...lesson({ authoring: { mode: "teacher", author_is_learner: false } }), bundle_id: "self-study-discover-studium-en" };
    const lessonFile = await readPublishableLesson(packed({ data, file: "self-study-discover-studium-en.studium.zip" }).path);
    expect(lessonFile.fileName).toBe("discover-studium-en.studium.zip");
  });

  it("refuses a folder, a lesson.json and a zip not named .studium.zip: not_a_lesson_file", async () => {
    const folder = join(tempDir(), "chem-l1.studium.zip");
    mkdirSync(folder);
    expect(await refusal(folder)).toBe("not_a_lesson_file");
    const json = join(tempDir(), "lesson.json");
    writeFileSync(json, JSON.stringify(lesson()));
    expect(await refusal(json)).toBe("not_a_lesson_file");
    expect(await refusal(packed({ file: "chem-l1.zip" }).path)).toBe("not_a_lesson_file");
    expect(await refusal(join(tempDir(), "absent.studium.zip"))).toBe("not_a_lesson_file");
  });

  it("refuses an archive without approval.json: no_approval", async () => {
    expect(await refusal(packed({ approval: false }).path)).toBe("no_approval");
  });

  it("refuses an approval written for other bytes: stale_approval", async () => {
    const stale = packed({ approval: () => approval(Buffer.from("something else")) });
    expect(await refusal(stale.path)).toBe("stale_approval");
  });

  it("refuses an approval without reviewed_at: incomplete_approval", async () => {
    const made = packed({ approval: (b) => JSON.stringify({ schema: "studium-approval/1", bundle_sha256: sha(b), reviewer: "Élise Dumont" }) });
    expect(await refusal(made.path)).toBe("incomplete_approval");
    const blank = packed({ approval: (b) => approval(b, { reviewed_at: "   " }) });
    expect(await refusal(blank.path)).toBe("incomplete_approval");
  });

  it("refuses a self-study lesson even with a matching hand-made approval: self_study", async () => {
    const made = packed({ data: lesson({ authoring: { mode: "self_study" } }) });
    expect(await refusal(made.path)).toBe("self_study");
  });

  it("points an assistant draft to VS Code but keeps learner-authored self-study non-approvable", async () => {
    const assistant = packed({ data: lesson({ authoring: { mode: "self_study", drafted_by: "agent" } }) });
    expect(await refusalMessage(assistant.path)).toContain("Studium: Approve a Lesson for My Students…");
    const learner = packed({ data: lesson({ authoring: { mode: "self_study", drafted_by: "learner", author_is_learner: true } }) });
    expect(await refusalMessage(learner.path)).toContain("cannot be approved or put into a course");
    expect(await refusalMessage(learner.path)).not.toContain("Studium: Approve a Lesson for My Students…");
  });

  it("lets a route A failure through with its own code", async () => {
    const unsafe = packed({ members: [{ name: "assets/../../evil.txt", content: Buffer.from("x") }] });
    expect(await refusal(unsafe.path)).toBe("unsafe_member");
  });
});

describe("readPublishableLesson, an archive pack did not write (review M1)", () => {
  // A lesson folder zipped by hand (Finder's « Compress », renamed): lesson.json, approval.json and assets/ as pack
  // writes them, and also what pack never puts in a lesson file, such as the class telemetry, the contributions and
  // Finder's own file. Route A's import drops those members; a course would hand them to every student.
  const handZipped = () => packed({
    members: [
      { name: "assets/fig.txt", content: Buffer.from("figure") },
      { name: "reviews/telemetry.jsonl", content: Buffer.from('{"learner":"x"}\n') },
      { name: "community/contribution.json", content: Buffer.from("{}") },
      { name: ".DS_Store", content: Buffer.from("finder") },
    ],
  });

  it("refuses an approved archive holding any member pack does not write: not_a_pack_file", async () => {
    expect(await refusal(handZipped().path)).toBe("not_a_pack_file");
  });

  it("says the file was not made by pack and may hold other data", async () => {
    try { await readPublishableLesson(handZipped().path); throw new Error("expected a refusal"); }
    catch (error) {
      expect(error).toBeInstanceOf(PublishCheckError);
      const message = (error as PublishCheckError).message;
      expect(message).toContain("not made by pack");
      expect(message).toContain("other data");
    }
  });

  it("refuses one stray member as well", async () => {
    const made = packed({ members: [{ name: "notes.txt", content: Buffer.from("x") }] });
    expect(await refusal(made.path)).toBe("not_a_pack_file");
  });
});
