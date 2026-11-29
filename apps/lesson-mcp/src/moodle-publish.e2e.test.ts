// The repairs of the end-to-end verification on real Moodle sites (INT-STUDIUM-066, lots 2 and 3; plan
// 2026-11-28-connecteur-moodle-lots2-3): plugin_missing in plain sentences (F10), the section checked before anything is
// uploaded (F5), a quiz of the same lesson already in the course said (F7). Fake Moodle only, temporary STUDIUM_HOME.
import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { MoodleSiteStore, beginConnect, finishConnect, finishPluginConnect, moodleStoreRoot } from "@studium/moodle-client";
import { type FakeMoodle, type FakeMoodleOptions, startFakeMoodle } from "@studium/moodle-client/fake-moodle";
import { hostFromEnvironment } from "./index.js";
import { buildMcpServer } from "./server.js";
import { moodleToolsContext } from "./moodle-tools.js";
import { type LessonFile, approvalBytes, lessonBytes, sha256, writeLessonFile, zipOf } from "./test-lesson-zip.js";

type Json = Record<string, any>;
const LESSON = "publish_lesson_to_moodle";
const QUIZ = "publish_quiz_to_moodle";
const WRITE_FUNCTIONS = ["local_studium_add_lesson_file", "local_studium_replace_lesson_file", "local_studium_add_quiz"];

const dirs: string[] = [];
const fakes: FakeMoodle[] = [];
const closers: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
  for (const fake of fakes.splice(0)) await fake.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function tempDir(prefix: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  dirs.push(dir);
  return dir;
}
async function fakeMoodle(extra: Partial<FakeMoodleOptions> = { plugin: {} }): Promise<FakeMoodle> {
  const fake = await startFakeMoodle({ token: "a".repeat(32), studentToken: "b".repeat(32), ...extra });
  fakes.push(fake);
  return fake;
}
async function connectPlugin(fake: FakeMoodle, home: string): Promise<void> {
  const start = await beginConnect(fake.url, undefined, { route: "auto" });
  if (start.route !== "plugin") throw new Error("expected the plugin route");
  await finishPluginConnect(start, new MoodleSiteStore(moodleStoreRoot(home)), { open: async (url) => { await fake.approveConnect(url, "teacher"); } });
}
async function connectMobile(fake: FakeMoodle, home: string): Promise<void> {
  const start = await beginConnect(fake.url);
  await finishConnect(start, fake.tokenAddress(start.passport, "teacher"), new MoodleSiteStore(moodleStoreRoot(home)));
}
async function serve(home: string) {
  const env = {
    STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("e2e-bundles-"), LITELLM_BASE_URL: "",
    STUDIUM_MOODLE_DOWNLOADS: tempDir("e2e-downloads-"),
  };
  const { host } = hostFromEnvironment(env, home);
  const server = buildMcpServer(host, { moodle: moodleToolsContext(env, home) });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: "moodle-e2e-test", version: "1" });
  await client.connect(clientT);
  closers.push(async () => { await client.close(); await server.close(); });
  return async (name: string, args: Json = {}): Promise<{ isError: boolean; body: Json }> => {
    const result = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: Array<{ type: string; text?: string }> };
    return { isError: result.isError === true, body: JSON.parse(result.content[0]!.text!) };
  };
}
const writesOf = (fake: FakeMoodle, from: number) =>
  fake.requests.slice(from).filter((r) => r.path === "/webservice/upload.php" || WRITE_FUNCTIONS.includes(r.wsfunction ?? ""));

const qBase = { objective_refs: [], concept_refs: ["c1"], estimated_seconds: 30, adaptation_hooks: [] };
const quizScene = (id: string) => ({
  ...qBase, id, type: "quiz", title: `Question ${id}`, question: `What is ${id}?`,
  choices: [{ id: "a", text: `right ${id}`, correct: true }, { id: "b", text: `wrong ${id}`, correct: false }],
  feedback_correct: "Yes.", feedback_incorrect: "No.", hints: [],
});
/** A lesson file as pack writes it, with two quiz scenes. */
function writeQuizFile(dir: string): LessonFile {
  const lesson = JSON.parse(lessonBytes().toString("utf8")) as Json;
  lesson["scenes"] = [quizScene("q1"), quizScene("q2")];
  const bytesOfLesson = Buffer.from(JSON.stringify(lesson), "utf8");
  const bytes = zipOf([{ name: "lesson.json", content: bytesOfLesson }, { name: "approval.json", content: approvalBytes(bytesOfLesson) }]);
  const path = join(dir, "chem-l1.studium.zip");
  writeFileSync(path, bytes);
  return { path, bytes, lessonSha256: sha256(bytesOfLesson) };
}

// F10: plugin_missing in plain sentences, without a parenthesis around a sentence of its own.
describe("plugin_missing reads as plain sentences", () => {
  it("on a site without the plugin", async () => {
    const fake = await fakeMoodle({});
    const home = tempDir("e2e-home-");
    await connectMobile(fake, home);
    const call = await serve(home);
    for (const tool of [LESSON, QUIZ]) {
      const result = await call(tool, { course_id: 4, section: 1, lesson_file: writeLessonFile(tempDir("e2e-file-")).path });
      expect(result.body["code"]).toBe("plugin_missing");
      const error = result.body["error"] as string;
      expect(error).not.toMatch(/[()]/);
      expect(error).toContain("connect again");
      expect(error).toContain("Nothing was sent.");
      expect(error).toMatch(/share-through-your-course-platform\.md explains\.$/);
    }
  });

  it("on a site whose plugin release lacks the function", async () => {
    const fake = await fakeMoodle({ plugin: { quiz: false } });
    const home = tempDir("e2e-home-");
    await connectPlugin(fake, home);
    const call = await serve(home);
    const result = await call(QUIZ, { course_id: 4, section: 1, lesson_file: writeQuizFile(tempDir("e2e-file-")).path });
    expect(result.body["code"]).toBe("plugin_missing");
    const error = result.body["error"] as string;
    expect(error).not.toMatch(/[()]/);
    expect(error).toContain("local_studium_add_quiz");
    expect(error).toContain("Nothing was sent.");
    expect(error).toMatch(/\.$/);
  });
});

// F5: the section is checked against the course (core_course_get_contents, lot 1's read) before anything is uploaded or
// written; a section that does not exist is section_not_found with no upload and no write.
describe("a section that is not in the course", () => {
  it("publish_lesson_to_moodle refuses it before the upload", async () => {
    const fake = await fakeMoodle();
    const home = tempDir("e2e-home-");
    await connectPlugin(fake, home);
    const call = await serve(home);
    const before = fake.requests.length;
    const result = await call(LESSON, { course_id: 4, section: 99, lesson_file: writeLessonFile(tempDir("e2e-file-")).path });
    expect(result).toMatchObject({ isError: true, body: { code: "section_not_found", site: fake.url } });
    expect(result.body["error"]).toContain("99");
    expect(writesOf(fake, before)).toEqual([]);
    expect(fake.published).toEqual([]);
    expect(fake.requests.slice(before).map((r) => r.wsfunction)).toContain("core_course_get_contents");
  });

  it("publish_quiz_to_moodle refuses it before the write", async () => {
    const fake = await fakeMoodle();
    const home = tempDir("e2e-home-");
    await connectPlugin(fake, home);
    const call = await serve(home);
    const before = fake.requests.length;
    const result = await call(QUIZ, { course_id: 4, section: 99, lesson_file: writeQuizFile(tempDir("e2e-file-")).path });
    expect(result).toMatchObject({ isError: true, body: { code: "section_not_found", site: fake.url } });
    expect(writesOf(fake, before)).toEqual([]);
    expect(fake.published).toEqual([]);
  });

  it("a section that is there still publishes, in both tools", async () => {
    const fake = await fakeMoodle();
    const home = tempDir("e2e-home-");
    await connectPlugin(fake, home);
    const call = await serve(home);
    expect((await call(LESSON, { course_id: 4, section: 2, lesson_file: writeLessonFile(tempDir("e2e-file-")).path })).isError).toBe(false);
    expect((await call(QUIZ, { course_id: 4, section: 0, lesson_file: writeQuizFile(tempDir("e2e-file-")).path })).isError).toBe(false);
    expect(fake.published.map((p) => [p.kind, p.section])).toEqual([["lesson", 2], ["quiz", 0]]);
  });
});

// F7: a quiz of the same lesson already in the course is said, in the preview and in the real call, which still publishes.
describe("a quiz of the same lesson already in the course", () => {
  it("is named with its cmid and warned of, and a second quiz is still published", async () => {
    const fake = await fakeMoodle();
    const home = tempDir("e2e-home-");
    await connectPlugin(fake, home);
    const call = await serve(home);
    const file = writeQuizFile(tempDir("e2e-file-")).path;
    const first = await call(QUIZ, { course_id: 4, section: 1, lesson_file: file });
    expect(first.isError).toBe(false);
    expect(first.body).not.toHaveProperty("quiz_warning");
    expect(first.body["already_published"]).toEqual([]);
    const cmid = first.body["cmid"] as number;

    for (const preview of [true, false]) {
      const again = await call(QUIZ, { course_id: 4, section: 1, lesson_file: file, preview });
      expect(again.isError).toBe(false);
      expect(again.body["already_published"]).toEqual([{ cmid, kind: "quiz", visible: false }]);
      expect(again.body["quiz_warning"]).toContain(`cmid ${cmid}`);
    }
    expect(fake.published.filter((p) => p.kind === "quiz")).toHaveLength(2);
  });

  it("is empty, with no warning, when no item of the lesson is in the course", async () => {
    const fake = await fakeMoodle();
    const home = tempDir("e2e-home-");
    await connectPlugin(fake, home);
    const call = await serve(home);
    const preview = await call(QUIZ, { course_id: 4, section: 1, lesson_file: writeQuizFile(tempDir("e2e-file-")).path, preview: true });
    expect(preview.body["already_published"]).toEqual([]);
    expect(preview.body).not.toHaveProperty("quiz_warning");
  });
});

describe("a section that is not in the course, in the preview", () => {
  it("both tools refuse it in the preview, with no upload and no write", async () => {
    const fake = await fakeMoodle();
    const home = tempDir("e2e-home-");
    await connectPlugin(fake, home);
    const call = await serve(home);
    const before = fake.requests.length;
    for (const [tool, file] of [[LESSON, writeLessonFile(tempDir("e2e-file-")).path], [QUIZ, writeQuizFile(tempDir("e2e-file-")).path]] as const) {
      const result = await call(tool, { course_id: 4, section: 99, lesson_file: file, preview: true });
      expect(result).toMatchObject({ isError: true, body: { code: "section_not_found" } });
    }
    expect(writesOf(fake, before)).toEqual([]);
  });
});
