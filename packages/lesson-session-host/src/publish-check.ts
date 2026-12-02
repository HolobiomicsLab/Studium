// packages/lesson-session-host/src/publish-check.ts
//
// Moodle connector, lot 2 (plan 2026-11-28-connecteur-moodle-lots2-3, « Approved, fingerprint re-verified »): the check a
// lesson file passes before it is put into a person's course. The file is read once; route A's archive check runs on
// those bytes and the caller uploads those same bytes, so nothing can change between the check and the upload.
// An approval is a record, not a signature: anyone able to write the lesson folder can write a matching approval.json.
import { lstat, readFile } from "node:fs/promises";
import type { LessonBundle } from "@studium/lesson-bundle-schema";
import { lessonFileName } from "./lesson-pack.js";
import {
  inspectLessonArchiveBytes, LessonArchiveError, MAX_ARCHIVE_FILE_BYTES, type LessonArchiveErrorCode, type LessonArchiveSummary,
} from "./lesson-archive.js";

export type PublishRefusal = "not_a_lesson_file" | "not_a_pack_file" | "no_approval" | "stale_approval" | "incomplete_approval" | "self_study";

export class PublishCheckError extends Error {
  readonly code: PublishRefusal | LessonArchiveErrorCode;
  constructor(code: PublishRefusal | LessonArchiveErrorCode, message: string) {
    super(message);
    this.name = "PublishCheckError";
    this.code = code;
  }
}

export interface PublishableLesson {
  /** The file as read, once: these are the bytes that were checked and the bytes to upload. */
  bytes: Buffer;
  /** The name pack gives the file (lessonFileName): <bundle_id>.studium.zip, without self-study- once a teacher approved it. */
  fileName: string;
  summary: LessonArchiveSummary;
  lesson: LessonBundle;
}

const LESSON_FILE_SUFFIX = ".studium.zip";

/**
 * A regular file named *.studium.zip, passing route A's archive check, whose approval.json is recorded, matches the
 * lesson.json bytes it holds (the digest is recomputed from the archive, never taken from the record), carries a
 * reviewed_at, and whose lesson is not a self-study one. An archive holding any member pack does not write (anything but
 * lesson.json, approval.json and files under assets/) is not_a_pack_file: route A's import drops such members, but the
 * course would hand the whole file to its students, class telemetry or contributions included (review M1). Throws PublishCheckError; a route A failure keeps its
 * LessonArchiveError code under PublishCheckError.
 */
export async function readPublishableLesson(path: string): Promise<PublishableLesson> {
  if (!path.toLowerCase().endsWith(LESSON_FILE_SUFFIX)) {
    throw new PublishCheckError("not_a_lesson_file", "a lesson file is the " + LESSON_FILE_SUFFIX + " that pack writes, not a folder or a lesson.json");
  }
  let size: number;
  try {
    const entry = await lstat(path);
    if (!entry.isFile()) throw new Error("not a regular file");
    size = entry.size;
  } catch {
    throw new PublishCheckError("not_a_lesson_file", "a lesson file is a regular " + LESSON_FILE_SUFFIX + " file that can be read");
  }
  if (size > MAX_ARCHIVE_FILE_BYTES) throw new PublishCheckError("too_large", "the lesson file is larger than " + MAX_ARCHIVE_FILE_BYTES + " bytes");
  let bytes: Buffer;
  try { bytes = await readFile(path); }
  catch { throw new PublishCheckError("not_a_lesson_file", "the lesson file cannot be read"); }
  let checked;
  try { checked = inspectLessonArchiveBytes(bytes); }
  catch (error) {
    if (error instanceof LessonArchiveError) throw new PublishCheckError(error.code, error.message);
    throw error;
  }
  const { summary, lesson } = checked;
  if (summary.ignoredMembers !== 0) {
    throw new PublishCheckError("not_a_pack_file",
      "this file was not made by pack: it holds " + summary.ignoredMembers + " member" + (summary.ignoredMembers === 1 ? "" : "s") +
      " pack never writes (beside lesson.json, approval.json and assets/), and may hold other data, such as a class's telemetry: pack the lesson with Studium and publish the file pack writes");
  }
  if (!summary.approval.recorded) throw new PublishCheckError("no_approval", "the lesson file has no approval record: approve the lesson, then pack it again");
  if (!summary.approval.matches) throw new PublishCheckError("stale_approval", "the approval record is not for this lesson (edited since approval, or not its approval): approve again, then pack again");
  if (!summary.approval.reviewed_at?.trim()) throw new PublishCheckError("incomplete_approval", "the approval record has no review date: approve again, then pack again");
  if (lesson.metadata.authoring?.mode === "self_study") {
    const message = lesson.metadata.authoring.drafted_by === "agent"
      ? "this assistant-drafted lesson is still self-study and cannot be put into a course: approve it in VS Code with command `Studium: Approve a Lesson for My Students…`, then create the lesson file again"
      : "a learner-authored self-study lesson cannot be approved or put into a course";
    throw new PublishCheckError("self_study", message);
  }
  return { bytes, fileName: lessonFileName(lesson.bundle_id, lesson.metadata.authoring?.mode), summary, lesson };
}
