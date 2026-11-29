// A Studium plugin release without local_studium_add_quiz (the real local_studium has no quiz function yet: its
// db/services.php lists get_info, revoke_token, add_lesson_file and replace_lesson_file). Such a site still connects
// through the plugin and takes a lesson file; publish_quiz_to_moodle then refuses plainly, before any request, saying
// that this plugin release has no quiz function, not that the plugin is missing.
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
import { approvalBytes, lessonBytes, writeLessonFile, zipOf } from "./test-lesson-zip.js";

type Json = Record<string, any>;
const dirs: string[] = [];
const fakes: FakeMoodle[] = [];
const closers: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
  for (const fake of fakes.splice(0)) await fake.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const tempDir = (prefix: string) => { const d = realpathSync(mkdtempSync(join(tmpdir(), prefix))); dirs.push(d); return d; };

async function serve(home: string) {
  const env = {
    STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("release-bundles-"), LITELLM_BASE_URL: "",
    STUDIUM_MOODLE_DOWNLOADS: tempDir("release-downloads-"),
  };
  const { host } = hostFromEnvironment(env, home);
  const server = buildMcpServer(host, { moodle: moodleToolsContext(env, home) });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: "moodle-release-test", version: "1" });
  await client.connect(clientT);
  closers.push(async () => { await client.close(); await server.close(); });
  return async (name: string, args: Json): Promise<{ isError: boolean; body: Json }> => {
    const result = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: Array<{ text?: string }> };
    return { isError: result.isError === true, body: JSON.parse(result.content[0]!.text!) as Json };
  };
}

function quizLessonFile(dir: string): string {
  const lesson = JSON.parse(lessonBytes().toString("utf8")) as Json;
  lesson["scenes"] = [{
    objective_refs: [], concept_refs: ["c1"], estimated_seconds: 30, adaptation_hooks: [], id: "q1", type: "quiz", title: "Question 1",
    question: "What is q1?", choices: [{ id: "a", text: "right", correct: true }, { id: "b", text: "wrong", correct: false }],
    feedback_correct: "Yes.", feedback_incorrect: "No.", hints: [],
  }];
  const bytes = Buffer.from(JSON.stringify(lesson), "utf8");
  const path = join(dir, "chem-l1.studium.zip");
  writeFileSync(path, zipOf([{ name: "lesson.json", content: bytes }, { name: "approval.json", content: approvalBytes(bytes) }]));
  return path;
}

describe("a plugin release without the quiz function", () => {
  it("connects, publishes a lesson file, and publish_quiz_to_moodle refuses plainly without a request", async () => {
    const fake = await startFakeMoodle({ token: "a".repeat(32), plugin: { quiz: false } });
    fakes.push(fake);
    const home = tempDir("release-home-");
    const start = await beginConnect(fake.url, undefined, { route: "auto" });
    if (start.route !== "plugin") throw new Error("expected the plugin route");
    const { summary } = await finishPluginConnect(start, new MoodleSiteStore(moodleStoreRoot(home)), { open: async (url) => { await fake.approveConnect(url, "teacher"); } });
    expect(summary).toMatchObject({ route: "plugin", plugin: true });
    const call = await serve(home);

    const lesson = await call("publish_lesson_to_moodle", { course_id: 4, section: 1, lesson_file: writeLessonFile(tempDir("release-file-")).path });
    expect(lesson.isError).toBe(false);
    expect(fake.published).toHaveLength(1);

    const before = fake.requests.length;
    const quiz = await call("publish_quiz_to_moodle", { course_id: 4, section: 1, lesson_file: quizLessonFile(tempDir("release-quiz-")), preview: true });
    expect(quiz).toMatchObject({ isError: true, body: { code: "plugin_missing", site: fake.url } });
    expect(quiz.body["error"]).toContain("local_studium_add_quiz");
    expect(quiz.body["error"]).toContain("update");
    expect(quiz.body["error"]).not.toContain("has no Studium plugin");
    expect(fake.requests.length).toBe(before);
  });

  it("the fake answers add_quiz as Moodle answers a function it does not have", async () => {
    const fake = await startFakeMoodle({ token: "a".repeat(32), plugin: { quiz: false, mobileMember: true } });
    fakes.push(fake);
    const rest = async (wsfunction: string) => (await fetch(`${fake.url}/webservice/rest/server.php`, {
      method: "POST", body: new URLSearchParams({ wstoken: "a".repeat(32), wsfunction, moodlewsrestformat: "json" }),
    })).json() as Promise<Json>;
    const names = ((await rest("core_webservice_get_site_info"))["functions"] as { name: string }[]).map((f) => f.name);
    expect(names).toContain("local_studium_add_lesson_file");
    expect(names).not.toContain("local_studium_add_quiz");
    expect(await rest("local_studium_add_quiz")).toMatchObject({ errorcode: "invalidrecord" });
  });
});
