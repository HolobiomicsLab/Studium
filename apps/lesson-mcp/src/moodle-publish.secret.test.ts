// Spec F2, anti-goal 1, for publish_lesson_to_moodle (plan 2026-11-28-connecteur-moodle-lots2-3, task S4), as
// moodle-tools.secret.test.ts does for the read tools: distinctive keys are connected (the plugin route's, and a lot 1
// mobile key for the site without the plugin), the tool runs on success and on every refusal, with stdout, stderr and
// console captured; every result, captured line, error text, the fake's own records and every file under the
// downloads root is then searched for the keys and for "token=". Keys are compared, never printed.
import { afterEach, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { inspect } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { MoodleSiteStore, beginConnect, finishConnect, finishPluginConnect, moodleStoreRoot } from "@studium/moodle-client";
import { type FakeMoodle, type FakeUser, startFakeMoodle } from "@studium/moodle-client/fake-moodle";
import { hostFromEnvironment } from "./index.js";
import { buildMcpServer } from "./server.js";
import { moodleToolsContext } from "./moodle-tools.js";
import { writeLessonFile } from "./test-lesson-zip.js";
import { type LessonOptions, approvalBytes, lessonBytes, zipOf } from "./test-lesson-zip.js";
import { writeFileSync } from "node:fs";

type Json = Record<string, any>;
const TEACHER = randomBytes(16).toString("hex");
const STUDENT = randomBytes(16).toString("hex");
const NONEDITOR = randomBytes(16).toString("hex");
const MOBILE = randomBytes(16).toString("hex");
const TOOL = "publish_lesson_to_moodle";

const dirs: string[] = [];
const fakes: FakeMoodle[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const fake of fakes.splice(0)) await fake.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const tempDir = (prefix: string) => { const d = realpathSync(mkdtempSync(join(tmpdir(), prefix))); dirs.push(d); return d; };

function filesUnder(root: string): string[] {
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const path = join(root, entry.name);
    return entry.isDirectory() ? filesUnder(path) : entry.isFile() ? [path] : [];
  });
}

it("no result, log line, error message or record of publish_lesson_to_moodle carries a key", async () => {
  const fake = await startFakeMoodle({ token: MOBILE, plugin: {}, pluginToken: TEACHER, pluginStudentToken: STUDENT, noneditingToken: NONEDITOR });
  const bare = await startFakeMoodle({ token: MOBILE });
  fakes.push(fake, bare);
  const downloads = tempDir("publish-secret-downloads-");

  const captured: string[] = [];
  const record = (chunk: unknown) => { captured.push(typeof chunk === "string" ? chunk : Buffer.from(chunk as Uint8Array).toString("utf8")); return true; };
  vi.spyOn(process.stdout, "write").mockImplementation(record as never);
  vi.spyOn(process.stderr, "write").mockImplementation(record as never);
  for (const level of ["log", "info", "warn", "error", "debug", "trace"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => { captured.push(args.map((a) => inspect(a)).join(" ")); });
  }

  const homes: Record<string, string> = {};
  for (const user of ["teacher", "student", "noneditor"] as FakeUser[]) {
    const home = tempDir("publish-secret-home-");
    const start = await beginConnect(fake.url, undefined, { route: "auto" });
    if (start.route !== "plugin") throw new Error("expected the plugin route");
    await finishPluginConnect(start, new MoodleSiteStore(moodleStoreRoot(home)), { open: async (url) => { await fake.approveConnect(url, user); } });
    homes[user] = home;
  }
  const mobileHome = tempDir("publish-secret-home-");
  const start = await beginConnect(bare.url);
  await finishConnect(start, bare.tokenAddress(start.passport, "teacher"), new MoodleSiteStore(moodleStoreRoot(mobileHome)));

  const clients: Array<() => Promise<void>> = [];
  const serve = async (home: string) => {
    const env = { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("publish-secret-bundles-"), STUDIUM_MOODLE_DOWNLOADS: downloads, LITELLM_BASE_URL: "" };
    const { host } = hostFromEnvironment(env, home);
    const server = buildMcpServer(host, { moodle: moodleToolsContext(env, home) });
    const [clientT, serverT] = InMemoryTransport.createLinkedPair();
    await server.connect(serverT);
    const client = new Client({ name: "publish-secret", version: "1" });
    await client.connect(clientT);
    clients.push(async () => { await client.close(); await server.close(); });
    return client;
  };
  const results: Array<{ step: string; text: string; isError: boolean; code?: string }> = [];
  const run = async (client: Client, step: string, args: Json) => {
    const result = await client.callTool({ name: TOOL, arguments: args }) as { isError?: boolean; content: Array<{ text?: string }> };
    const body = JSON.parse(result.content[0]!.text!) as Json;
    results.push({ step, text: JSON.stringify(result), isError: result.isError === true, ...(typeof body["code"] === "string" ? { code: body["code"] } : {}) });
    return body;
  };

  const file = writeLessonFile(tempDir("publish-secret-file-"));
  const other = writeLessonFile(tempDir("publish-secret-file-"), { bundleId: "other-l9" });
  try {
    const teacher = await serve(homes["teacher"]!);
    await run(teacher, "preview", { course_id: 4, section: 1, lesson_file: file.path, preview: true });
    const made = await run(teacher, "publish", { course_id: 4, section: 1, lesson_file: file.path });
    await run(teacher, "replace", { course_id: 4, section: 1, lesson_file: file.path, replace_cmid: made["cmid"] });
    await run(teacher, "twice", { course_id: 4, section: 2, lesson_file: file.path });
    await run(teacher, "not ours", { course_id: 4, section: 1, lesson_file: other.path, replace_cmid: 101 });
    await run(teacher, "no section", { course_id: 4, section: 9, lesson_file: other.path });
    await run(teacher, "course 5", { course_id: 5, section: 1, lesson_file: file.path });
    await run(teacher, "folder", { course_id: 4, section: 1, lesson_file: tempDir("publish-secret-folder-") });
    await run(teacher, "no approval", { course_id: 4, section: 1, lesson_file: writeLessonFile(tempDir("publish-secret-file-"), { approval: "none" }).path });
    await run(teacher, "stale", { course_id: 4, section: 1, lesson_file: writeLessonFile(tempDir("publish-secret-file-"), { approval: "stale" }).path });
    await run(teacher, "self study", { course_id: 4, section: 1, lesson_file: writeLessonFile(tempDir("publish-secret-file-"), { selfStudy: true }).path });
    await run(teacher, "not connected", { site: `https://moodle.example.edu/?wstoken=${TEACHER}`, course_id: 4, section: 1, lesson_file: file.path });
    fake.setPlugin({ writes: false });
    await run(teacher, "writes off", { course_id: 4, section: 1, lesson_file: other.path });
    fake.setPlugin({ writes: true });
    fake.setToken("expired");
    await run(teacher, "expired", { course_id: 4, section: 1, lesson_file: other.path });
    fake.setToken("valid");
    await run(await serve(homes["student"]!), "student", { course_id: 4, section: 1, lesson_file: other.path });
    await run(await serve(homes["noneditor"]!), "non-editing teacher", { course_id: 4, section: 1, lesson_file: other.path });
    await run(await serve(mobileHome), "no plugin", { course_id: 4, section: 1, lesson_file: file.path });
  } finally {
    for (const close of clients) await close();
  }

  const codes = Object.fromEntries(results.filter((r) => r.isError).map((r) => [r.step, r.code]));
  expect(codes).toEqual({
    twice: "already_published", "not ours": "not_studium_item", "no section": "section_not_found", "course 5": "not_accessible",
    folder: "not_a_lesson_file", "no approval": "no_approval", stale: "stale_approval", "self study": "self_study", "not connected": "no_site",
    "writes off": "writes_disabled", expired: "token_expired", student: "permission_denied", "non-editing teacher": "permission_denied",
    "no plugin": "plugin_missing",
  });
  expect(results.length).toBe(17);

  const needles = [TEACHER, STUDENT, NONEDITOR, MOBILE, TEACHER.toUpperCase(), Buffer.from(TEACHER).toString("base64"), "token="];
  const leaks = (where: string, text: string) => needles.filter((n) => text.includes(n)).map((n) => `${where} holds needle #${needles.indexOf(n)}`);
  const found = [
    ...results.flatMap((r) => leaks(`the result of "${r.step}"`, r.text)),
    ...captured.flatMap((line, i) => leaks(`captured line ${i}`, line)),
    ...leaks("the fake's requests", JSON.stringify(fake.requests) + JSON.stringify(bare.requests)),
    ...leaks("the fake's callbacks", JSON.stringify(fake.callbacks)),
    ...leaks("the fake's items", inspect(fake.published, { depth: 5 }).replace(/<Buffer[^>]*>|Uint8Array\([^)]*\) \[[^\]]*\]/g, "")),
    ...filesUnder(downloads).flatMap((f) => leaks(`downloaded ${relative(downloads, f)}`, readFileSync(f).toString("latin1"))),
  ];
  expect(found).toEqual([]);

  // Under each STUDIUM_HOME, the key is in the site file and nowhere else.
  for (const [user, key] of [["teacher", TEACHER], ["student", STUDENT], ["noneditor", NONEDITOR]] as const) {
    const home = homes[user]!;
    const holding = filesUnder(home).filter((f) => readFileSync(f).toString("latin1").includes(key)).map((f) => relative(home, f));
    expect(holding, user).toEqual([`moodle${sep}127.0.0.1_${new URL(fake.url).port}.json`]);
  }
});

// The same for publish_quiz_to_moodle (lot 3, task S7): its success, its warning and its refusals carry no key either.
const qBase = { objective_refs: [], concept_refs: ["c1"], estimated_seconds: 30, adaptation_hooks: [] };
function writeQuizLessonFile(dir: string, o: LessonOptions & { approval?: "match" | "none" } = {}): string {
  const lesson = JSON.parse(lessonBytes(o).toString("utf8")) as Json;
  lesson["scenes"] = ["q1", "q2"].map((id) => ({
    ...qBase, id, type: "quiz", title: id, question: `What is ${id}?`,
    choices: [{ id: "a", text: "right", correct: true }, { id: "b", text: "wrong", correct: false }],
    feedback_correct: "Yes.", feedback_incorrect: "No.", hints: ["a hint"],
  }));
  const content = Buffer.from(JSON.stringify(lesson), "utf8");
  const members: { name: string; content: Buffer }[] = [{ name: "lesson.json", content }];
  if ((o.approval ?? "match") === "match") members.push({ name: "approval.json", content: approvalBytes(content) });
  const path = join(dir, `${o.bundleId ?? "chem-l1"}.studium.zip`);
  writeFileSync(path, zipOf(members));
  return path;
}

it("no result, log line, error message or record of publish_quiz_to_moodle carries a key", async () => {
  const fake = await startFakeMoodle({ token: MOBILE, plugin: {}, pluginToken: TEACHER, pluginStudentToken: STUDENT, noneditingToken: NONEDITOR });
  const bare = await startFakeMoodle({ token: MOBILE });
  fakes.push(fake, bare);

  const captured: string[] = [];
  const record = (chunk: unknown) => { captured.push(typeof chunk === "string" ? chunk : Buffer.from(chunk as Uint8Array).toString("utf8")); return true; };
  vi.spyOn(process.stdout, "write").mockImplementation(record as never);
  vi.spyOn(process.stderr, "write").mockImplementation(record as never);
  for (const level of ["log", "info", "warn", "error", "debug", "trace"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => { captured.push(args.map((a) => inspect(a)).join(" ")); });
  }

  const homes: Record<string, string> = {};
  for (const user of ["teacher", "student", "noneditor"] as FakeUser[]) {
    const home = tempDir("quiz-secret-home-");
    const start = await beginConnect(fake.url, undefined, { route: "auto" });
    if (start.route !== "plugin") throw new Error("expected the plugin route");
    await finishPluginConnect(start, new MoodleSiteStore(moodleStoreRoot(home)), { open: async (url) => { await fake.approveConnect(url, user); } });
    homes[user] = home;
  }
  const mobileHome = tempDir("quiz-secret-home-");
  const start = await beginConnect(bare.url);
  await finishConnect(start, bare.tokenAddress(start.passport, "teacher"), new MoodleSiteStore(moodleStoreRoot(mobileHome)));

  const clients: Array<() => Promise<void>> = [];
  const serve = async (home: string) => {
    const env = { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("quiz-secret-bundles-"), STUDIUM_MOODLE_DOWNLOADS: tempDir("quiz-secret-downloads-"), LITELLM_BASE_URL: "" };
    const { host } = hostFromEnvironment(env, home);
    const server = buildMcpServer(host, { moodle: moodleToolsContext(env, home) });
    const [clientT, serverT] = InMemoryTransport.createLinkedPair();
    await server.connect(serverT);
    const client = new Client({ name: "quiz-secret", version: "1" });
    await client.connect(clientT);
    clients.push(async () => { await client.close(); await server.close(); });
    return client;
  };
  const results: Array<{ step: string; text: string; isError: boolean; code?: string }> = [];
  const run = async (client: Client, step: string, name: string, args: Json) => {
    const result = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: Array<{ text?: string }> };
    const body = JSON.parse(result.content[0]!.text!) as Json;
    results.push({ step, text: JSON.stringify(result), isError: result.isError === true, ...(typeof body["code"] === "string" ? { code: body["code"] } : {}) });
    return body;
  };

  const quiz = writeQuizLessonFile(tempDir("quiz-secret-file-"));
  const QUIZ = "publish_quiz_to_moodle";
  try {
    const teacher = await serve(homes["teacher"]!);
    await run(teacher, "preview", QUIZ, { course_id: 4, section: 1, lesson_file: quiz, preview: true });
    await run(teacher, "publish", QUIZ, { course_id: 4, section: 1, lesson_file: quiz });
    await run(teacher, "lesson file", TOOL, { course_id: 4, section: 1, lesson_file: quiz });
    const warned = await run(teacher, "warned", QUIZ, { course_id: 4, section: 2, lesson_file: quiz });
    expect(warned["key_warning"]).toEqual(expect.any(String));
    await run(teacher, "no quiz", QUIZ, { course_id: 4, section: 1, lesson_file: writeLessonFile(tempDir("quiz-secret-file-")).path });
    await run(teacher, "no section", QUIZ, { course_id: 4, section: 9, lesson_file: quiz });
    await run(teacher, "course 5", QUIZ, { course_id: 5, section: 1, lesson_file: quiz });
    await run(teacher, "no approval", QUIZ, { course_id: 4, section: 1, lesson_file: writeQuizLessonFile(tempDir("quiz-secret-file-"), { approval: "none" }) });
    await run(teacher, "self study", QUIZ, { course_id: 4, section: 1, lesson_file: writeQuizLessonFile(tempDir("quiz-secret-file-"), { selfStudy: true }) });
    await run(teacher, "not connected", QUIZ, { site: `https://moodle.example.edu/?wstoken=${TEACHER}`, course_id: 4, section: 1, lesson_file: quiz });
    fake.setPlugin({ writes: false });
    await run(teacher, "writes off", QUIZ, { course_id: 4, section: 1, lesson_file: quiz });
    fake.setPlugin({ writes: true });
    fake.setToken("expired");
    await run(teacher, "expired", QUIZ, { course_id: 4, section: 1, lesson_file: quiz });
    fake.setToken("valid");
    await run(await serve(homes["student"]!), "student", QUIZ, { course_id: 4, section: 1, lesson_file: quiz });
    await run(await serve(homes["noneditor"]!), "non-editing teacher", QUIZ, { course_id: 4, section: 1, lesson_file: quiz });
    await run(await serve(mobileHome), "no plugin", QUIZ, { course_id: 4, section: 1, lesson_file: quiz });
  } finally {
    for (const close of clients) await close();
  }

  const codes = Object.fromEntries(results.filter((r) => r.isError).map((r) => [r.step, r.code]));
  expect(codes).toEqual({
    "no quiz": "no_quiz_scenes", "no section": "section_not_found", "course 5": "not_accessible", "no approval": "no_approval",
    "self study": "self_study", "not connected": "no_site", "writes off": "writes_disabled", expired: "token_expired",
    student: "permission_denied", "non-editing teacher": "permission_denied", "no plugin": "plugin_missing",
  });
  expect(results.length).toBe(15);

  const needles = [TEACHER, STUDENT, NONEDITOR, MOBILE, TEACHER.toUpperCase(), Buffer.from(TEACHER).toString("base64"), "token="];
  const leaks = (where: string, text: string) => needles.filter((n) => text.includes(n)).map((n) => `${where} holds needle #${needles.indexOf(n)}`);
  const found = [
    ...results.flatMap((r) => leaks(`the result of "${r.step}"`, r.text)),
    ...captured.flatMap((line, i) => leaks(`captured line ${i}`, line)),
    ...leaks("the fake's requests", JSON.stringify(fake.requests) + JSON.stringify(bare.requests)),
    ...leaks("the fake's callbacks", JSON.stringify(fake.callbacks)),
    ...leaks("the fake's items", inspect(fake.published, { depth: 6 }).replace(/<Buffer[^>]*>|Uint8Array\([^)]*\) \[[^\]]*\]/g, "")),
  ];
  expect(found).toEqual([]);
});
