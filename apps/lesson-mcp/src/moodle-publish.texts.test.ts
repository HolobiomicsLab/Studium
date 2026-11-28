// apps/lesson-mcp/src/moodle-publish.texts.test.ts
//
// Review m1: no silent change of a teacher's text. The publish tools send every name, intro and question name as
// Moodle's PARAM_TEXT takes it unchanged (moodleText), and the preview shows those texts exactly as they will be sent,
// with the list of the texts that had to be adjusted. Against the fake Moodle, whose PARAM_TEXT check is Moodle's rule
// (paramTextKeeps), with a temporary STUDIUM_HOME.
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
const C = (code: number) => String.fromCodePoint(code);
const NBSP = C(0xa0);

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
  const home = tempDir("texts-home-");
  const start = await beginConnect(fake.url, undefined, { route: "auto" });
  if (start.route !== "plugin") throw new Error("expected the plugin route");
  await finishPluginConnect(start, new MoodleSiteStore(moodleStoreRoot(home)), { open: async (url) => { await fake.approveConnect(url, "teacher"); } });
  const env = { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("texts-bundles-"), LITELLM_BASE_URL: "", STUDIUM_MOODLE_DOWNLOADS: tempDir("texts-downloads-") };
  const { host } = hostFromEnvironment(env, home);
  const server = buildMcpServer(host, { moodle: moodleToolsContext(env, home) });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: "moodle-texts-test", version: "1" });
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
  const path = join(tempDir("texts-file-"), (o.bundleId ?? "chem-l1") + ".studium.zip");
  writeFileSync(path, zipOf([{ name: "lesson.json", content: bytes }, { name: "approval.json", content: approvalBytes(bytes) }]));
  return path;
}

describe("publish_quiz_to_moodle: the texts sent are the texts shown", () => {
  // The review's cases: a French title typed with no-break spaces around « < », and a title whose cut at 255
  // characters ends on « < ». Both made Moodle refuse the whole quiz (invalidparameter) after the preview.
  const quizTitles = {
    nbsp: "a" + NBSP + "<" + NBSP + "b",
    cut: "x".repeat(254) + "<tail",
    plain: "Acids and bases",
  };

  it("the preview shows each name and the intro as sent, and names the adjusted ones", async () => {
    const { fake, call } = await connected();
    const path = lessonFile({ quizTitles, title: "Acides<bases" });
    const preview = await call("publish_quiz_to_moodle", { course_id: 4, section: 1, lesson_file: path, preview: true });
    expect(preview.isError, JSON.stringify(preview.body)).toBe(false);
    const texts = preview.body["texts"] as Json;
    expect(texts["name"]).toBe("Acides‹bases — test");
    expect(texts["intro"]).toContain("Acides‹bases");
    expect(texts["questions"]).toEqual([
      { scene_id: "nbsp", name: "a" + NBSP + "‹" + NBSP + "b" },
      { scene_id: "cut", name: "x".repeat(254) + "‹" },
      { scene_id: "plain", name: "Acids and bases" },
    ]);
    expect(preview.body["adjusted"]).toEqual(["name", "intro", "questions[nbsp].name", "questions[cut].name"]);
    expect(fake.published).toEqual([]);

    const done = await call("publish_quiz_to_moodle", { course_id: 4, section: 1, lesson_file: path });
    expect(done.isError, JSON.stringify(done.body)).toBe(false);
    const item = fake.published[0]!;
    expect(item.name).toBe(texts["name"]);
    expect(item.intro).toBe(texts["intro"]);
    expect(item.questions!.map((q) => q.name)).toEqual((texts["questions"] as Json[]).map((q) => q["name"]));
    expect(done.body["texts"]).toEqual(texts);
    expect(done.body["adjusted"]).toEqual(preview.body["adjusted"]);
  });

  it("a quiz whose texts Moodle takes as they are lists nothing adjusted", async () => {
    const { call } = await connected();
    const path = lessonFile({ quizTitles: { plain: "Acids and bases" }, title: "Acides et bases" });
    const preview = await call("publish_quiz_to_moodle", { course_id: 4, section: 1, lesson_file: path, preview: true });
    expect(preview.body["adjusted"]).toEqual([]);
    expect(preview.body["texts"]).toMatchObject({ name: "Acides et bases — test", questions: [{ scene_id: "plain", name: "Acids and bases" }] });
  });
});

describe("publish_lesson_to_moodle: the texts sent are the texts shown", () => {
  it("a title ending on « < » is shown and sent as Moodle keeps it", async () => {
    const { fake, call } = await connected();
    const path = lessonFile({ title: "Acides <" });
    const preview = await call("publish_lesson_to_moodle", { course_id: 4, section: 1, lesson_file: path, preview: true });
    expect(preview.isError).toBe(false);
    const texts = preview.body["texts"] as Json;
    expect(texts["name"]).toBe("Acides ‹");
    // In the intro the title ends its line: a « < » before a line feed is kept by Moodle, so it is sent as written.
    expect(texts["intro"]).toContain("Acides <\n");
    expect(preview.body["adjusted"]).toEqual(["name"]);

    const done = await call("publish_lesson_to_moodle", { course_id: 4, section: 1, lesson_file: path });
    expect(done.isError, JSON.stringify(done.body)).toBe(false);
    expect(fake.published[0]!.name).toBe(texts["name"]);
    expect(fake.published[0]!.intro).toBe(texts["intro"]);
    expect(done.body["texts"]).toEqual(texts);
  });

  it("a given name is shown as sent; a plain lesson lists nothing adjusted", async () => {
    const { call } = await connected();
    const path = lessonFile();
    const named = await call("publish_lesson_to_moodle", { course_id: 4, section: 1, lesson_file: path, preview: true, name: "Week 1 <lesson>" });
    expect(named.body["texts"]).toMatchObject({ name: "Week 1 ‹lesson>" });
    expect(named.body["adjusted"]).toEqual(["name"]);
    const plain = await call("publish_lesson_to_moodle", { course_id: 4, section: 1, lesson_file: path, preview: true });
    expect(plain.body["texts"]).toMatchObject({ name: "Les orbitales" });
    expect(plain.body["adjusted"]).toEqual([]);
  });
});
