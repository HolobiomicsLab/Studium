// apps/lesson-mcp/src/test-lesson-zip.ts
//
// A test helper (no test of its own): lesson files built the way `pack` writes them, lesson.json then approval.json,
// deflated, for the Moodle publish tools' tests (modelled on import.test.ts). Nothing here reads the network or a home.
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";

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

/** A deflated zip holding `members` in their order. */
export function zipOf(members: { name: string; content: Buffer }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const m of members) {
    const data = deflateRawSync(m.content);
    const name = Buffer.from(m.name, "utf8");
    const crc = crc32(m.content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(m.content.length, 22); local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x800, 8);
    central.writeUInt16LE(8, 10); central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(m.content.length, 24);
    central.writeUInt16LE(name.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    centrals.push(central, name);
    offset += 30 + name.length + data.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(members.length, 8); end.writeUInt16LE(members.length, 10);
  end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

export const sha256 = (b: Buffer | Uint8Array): string => createHash("sha256").update(b).digest("hex");

export interface LessonOptions { bundleId?: string; title?: string; language?: string; selfStudy?: boolean; note?: string }

/** A lesson.json of two intro scenes. `note` changes the bytes (another version of the same lesson). */
export function lessonBytes(o: LessonOptions = {}): Buffer {
  return Buffer.from(JSON.stringify({
    schema_version: "1.4", bundle_id: o.bundleId ?? "chem-l1", source_plan_id: "p",
    metadata: {
      title: o.title ?? "Les orbitales", target: "L1", duration_minutes: 5, language: o.language ?? "fr", discipline: "chimie",
      ...(o.selfStudy ? { authoring: { mode: "self_study" } } : {}),
    },
    concepts: [{ id: "c1", title: "Concept", description: "d", bloom_level_target: "understand" }],
    scenes: ["s0", "s1"].map((id) => ({
      id, type: "intro", title: id, objective_refs: [], concept_refs: ["c1"], estimated_seconds: 0, adaptation_hooks: [], markdown: o.note ?? "hi",
    })),
    rules: [], validated_by: "teacher", validated_at: "2026-06-10T08:00:00Z",
  }), "utf8");
}

export const REVIEWER = "Élise Dumont";
export const REVIEWED_AT = "2026-11-27T09:00:00Z";

export function approvalBytes(lesson: Buffer, over: Record<string, unknown> = {}): Buffer {
  return Buffer.from(JSON.stringify({
    schema: "studium-approval/1", bundle_sha256: sha256(lesson), reviewer: REVIEWER, reviewed_at: REVIEWED_AT, ...over,
  }), "utf8");
}

export interface LessonFile { path: string; bytes: Buffer; lessonSha256: string }

/**
 * Writes a lesson file into `dir` (named <bundle id>.studium.zip unless `fileName`). approval: "match" (default) as pack
 * writes it, "none", "stale" (an approval of other bytes) or "no_date" (without reviewed_at).
 */
export function writeLessonFile(dir: string, o: LessonOptions & { approval?: "match" | "none" | "stale" | "no_date"; fileName?: string } = {}): LessonFile {
  const lesson = lessonBytes(o);
  const members = [{ name: "lesson.json", content: lesson }];
  const kind = o.approval ?? "match";
  if (kind === "match") members.push({ name: "approval.json", content: approvalBytes(lesson) });
  if (kind === "stale") members.push({ name: "approval.json", content: approvalBytes(Buffer.from("other bytes")) });
  if (kind === "no_date") members.push({ name: "approval.json", content: approvalBytes(lesson, { reviewed_at: undefined }) });
  const bytes = zipOf(members);
  const path = join(dir, o.fileName ?? `${o.bundleId ?? "chem-l1"}.studium.zip`);
  writeFileSync(path, bytes);
  return { path, bytes, lessonSha256: sha256(lesson) };
}
