// apps/lesson-mcp/src/moodle-publish.review.test.ts
//
// The repairs of the review of lots 2 and 3 that the publish tools carry: m5, the lesson tool warns of the answer keys
// when a quiz of the same lesson is already in the course; m8, preview and publish bound to the same file by its
// fingerprint. Against the fake Moodle with the plugin, with a temporary STUDIUM_HOME.
import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { MoodleSiteStore, beginConnect, finishPluginConnect, moodleStoreRoot } from "@studium/moodle-client";
import { type FakeMoodle, startFakeMoodle } from "@studium/moodle-client/fake-moodle";
import { hostFromEnvironment } from "./index.js";
import { buildMcpServer } from "./server.js";
import { moodleToolsContext } from "./moodle-tools.js";
import { approvalBytes, lessonBytes, zipOf, type LessonOptions } from "./test-lesson-zip.js";

type Json = Record<string, any>;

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

async function connected(): Promise<{ fake: FakeMoodle; call: (name: string, args: Json) => Promise<{ isError: boolean; body: Json }> }> {
  const fake = await startFakeMoodle({ token: "a".repeat(32), studentToken: "b".repeat(32), plugin: {} });
  fakes.push(fake);
  const home = tempDir("review-home-");
  const start = await beginConnect(fake.url, undefined, { route: "auto" });
  if (start.route !== "plugin") throw new Error("expected the plugin route");
  await finishPluginConnect(start, new MoodleSiteStore(moodleStoreRoot(home)), { open: async (url) => { await fake.approveConnect(url, "teacher"); } });
  const env = { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("review-bundles-"), LITELLM_BASE_URL: "", STUDIUM_MOODLE_DOWNLOADS: tempDir("review-downloads-") };
  const { host } = hostFromEnvironment(env, home);
  const server = buildMcpServer(host, { moodle: moodleToolsContext(env, home) });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: "moodle-review-test", version: "1" });
  await client.connect(clientT);
  closers.push(async () => { await client.close(); await server.close(); });
  const call = async (name: string, args: Json) => {
    const result = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: Array<{ text?: string }> };
    return { isError: result.isError === true, body: JSON.parse(result.content[0]!.text!) as Json };
  };
  return { fake, call };
}

const qBase = { objective_refs: [], concept_refs: ["c1"], estimated_seconds: 30, adaptation_hooks: [] };
const quizScene = (id: string, title: string) => ({
  ...qBase, id, type: "quiz", title, question: "Which one?",
  choices: [{ id: "a", text: "right", correct: true }, { id: "b", text: "wrong", correct: false }],
  feedback_correct: "Yes.", feedback_incorrect: "No.", hints: [],
});

/** A lesson file as pack writes it; with quiz titles, its scenes are those quiz scenes. */
function lessonFile(o: LessonOptions & { quizTitles?: Record<string, string> } = {}): string {
  const lesson = JSON.parse(lessonBytes(o).toString("utf8")) as Json;
  if (o.quizTitles !== undefined) lesson["scenes"] = Object.entries(o.quizTitles).map(([id, title]) => quizScene(id, title));
  const bytes = Buffer.from(JSON.stringify(lesson), "utf8");
  const path = join(tempDir("review-file-"), (o.bundleId ?? "chem-l1") + ".studium.zip");
  writeFileSync(path, zipOf([{ name: "lesson.json", content: bytes }, { name: "approval.json", content: approvalBytes(bytes) }]));
  return path;
}

describe("publish_lesson_to_moodle: the answer keys (review m5)", () => {
  it("warns when a quiz of the same lesson is already in the course, in the preview and after", async () => {
    const { fake, call } = await connected();
    const path = lessonFile({ quizTitles: { q1: "Question one" } });
    const quiz = await call("publish_quiz_to_moodle", { course_id: 4, section: 1, lesson_file: path });
    expect(quiz.isError, JSON.stringify(quiz.body)).toBe(false);
    expect(quiz.body).not.toHaveProperty("key_warning");
    const quizCmid = quiz.body["cmid"] as number;

    const preview = await call("publish_lesson_to_moodle", { course_id: 4, section: 1, lesson_file: path, preview: true });
    expect(preview.isError).toBe(false);
    expect(preview.body["key_warning"]).toEqual(expect.stringContaining("answer keys"));
    expect(preview.body["key_warning"]).toContain(`cmid ${quizCmid}`);
    const done = await call("publish_lesson_to_moodle", { course_id: 4, section: 1, lesson_file: path });
    expect(done.isError).toBe(false);
    expect(done.body["key_warning"]).toBe(preview.body["key_warning"]);
    expect(fake.published.map((i) => i.kind)).toEqual(["quiz", "lesson"]);
  });

  it("does not warn when no quiz of this lesson is in the course", async () => {
    const { call } = await connected();
    const other = lessonFile({ bundleId: "bio-l2", quizTitles: { q1: "Question one" } });
    expect((await call("publish_quiz_to_moodle", { course_id: 4, section: 1, lesson_file: other })).isError).toBe(false);
    const preview = await call("publish_lesson_to_moodle", { course_id: 4, section: 1, lesson_file: lessonFile(), preview: true });
    expect(preview.isError).toBe(false);
    expect(preview.body).not.toHaveProperty("key_warning");
  });
});

describe("preview and publish bound to the same file (review m8)", () => {
  const writesOf = (fake: FakeMoodle, from: number) => fake.requests.slice(from)
    .filter((r) => r.path === "/webservice/upload.php" || (r.wsfunction ?? "").startsWith("local_studium_add") || r.wsfunction === "local_studium_replace_lesson_file");

  for (const tool of ["publish_lesson_to_moodle", "publish_quiz_to_moodle"] as const) {
    it(`${tool} publishes when expected_sha256 is the preview's archive_sha256`, async () => {
      const { fake, call } = await connected();
      const path = lessonFile({ quizTitles: { q1: "Question one" } });
      const preview = await call(tool, { course_id: 4, section: 1, lesson_file: path, preview: true });
      const expected = (preview.body["lesson"] as Json)["archive_sha256"] as string;
      expect(expected).toMatch(/^[0-9a-f]{64}$/);
      const done = await call(tool, { course_id: 4, section: 1, lesson_file: path, expected_sha256: expected });
      expect(done.isError, JSON.stringify(done.body)).toBe(false);
      expect(fake.published).toHaveLength(1);
    });

    it(`${tool} refuses, with file_changed and nothing sent, a file packed again since the preview`, async () => {
      const { fake, call } = await connected();
      const path = lessonFile({ quizTitles: { q1: "Question one" } });
      const preview = await call(tool, { course_id: 4, section: 1, lesson_file: path, preview: true });
      const expected = (preview.body["lesson"] as Json)["archive_sha256"] as string;
      // Another approved version at the same path, as a second pack would write it.
      const lesson = JSON.parse(lessonBytes({ note: "edited" }).toString("utf8")) as Json;
      lesson["scenes"] = [{ ...quizScene("q1", "Question one"), question: "Which one, now?" }];
      const bytes = Buffer.from(JSON.stringify(lesson), "utf8");
      writeFileSync(path, zipOf([{ name: "lesson.json", content: bytes }, { name: "approval.json", content: approvalBytes(bytes) }]));
      const before = fake.requests.length;
      const refused = await call(tool, { course_id: 4, section: 1, lesson_file: path, expected_sha256: expected });
      expect(refused.isError).toBe(true);
      expect(refused.body["code"]).toBe("file_changed");
      expect(refused.body["error"]).toMatch(/preview/);
      expect(writesOf(fake, before)).toEqual([]);
      expect(fake.requests.slice(before)).toEqual([]);
      expect(fake.published).toEqual([]);
    });

    it(`${tool}'s description tells the assistant to pass the preview's fingerprint`, async () => {
      const { listed } = await toolsOf();
      const description = listed.find((t) => t.name === tool)!.description!;
      expect(description).toContain("expected_sha256");
      expect(description).toContain("archive_sha256");
    });
  }
});

async function toolsOf(): Promise<{ listed: { name: string; description?: string; inputSchema: Json }[] }> {
  const home = tempDir("review-home-");
  const env = { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("review-bundles-"), LITELLM_BASE_URL: "", STUDIUM_MOODLE_DOWNLOADS: tempDir("review-downloads-") };
  const { host } = hostFromEnvironment(env, home);
  const server = buildMcpServer(host, { moodle: moodleToolsContext(env, home) });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: "moodle-review-tools", version: "1" });
  await client.connect(clientT);
  closers.push(async () => { await client.close(); await server.close(); });
  return { listed: (await client.listTools()).tools as { name: string; description?: string; inputSchema: Json }[] };
}
