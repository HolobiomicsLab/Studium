// The calls of the plugin local_studium (lot 2), against the fake Moodle: the public probe, the rights of a course,
// the hidden File resource made from an uploaded draft, its replacement, the quiz and the revocation of the key.
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MoodleClient } from "./client.js";
import { MoodleError } from "./errors.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";
import { addLessonFile, addQuiz, getPluginInfo, getPluginPublicInfo, PLUGIN_SERVICE, replaceLessonFile, revokeToken } from "./plugin.js";

/** Moodle's JSON answers, read loosely by the tests. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const TOKEN = randomBytes(16).toString("hex");
const PLUGIN = randomBytes(16).toString("hex");
const PSTUDENT = randomBytes(16).toString("hex");
const NONEDITOR = randomBytes(16).toString("hex");
const SHA = "ab".repeat(32);
let fake: FakeMoodle;
const others: FakeMoodle[] = [];

beforeEach(async () => {
  fake = await startFakeMoodle({ token: TOKEN, plugin: {}, pluginToken: PLUGIN, pluginStudentToken: PSTUDENT, noneditingToken: NONEDITOR });
});
afterEach(async () => {
  await fake.close();
  for (const o of others.splice(0)) await o.close();
});

async function failure(p: Promise<unknown>): Promise<MoodleError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof MoodleError) return e;
    throw new Error("not a MoodleError");
  }
  throw new Error("expected a failure");
}

const client = (token: string) => new MoodleClient({ siteUrl: fake.url, token });
const zip = (n = 64) => new Uint8Array(randomBytes(n));

async function publish(c: MoodleClient, bytes: Uint8Array, bundleId = "photosynthesis") {
  const draft = await c.uploadDraft(bytes, `${bundleId}.studium.zip`);
  return addLessonFile(c, { courseId: 4, section: 1, name: "Photosynthesis", intro: "Import it in Studium.", draftItemId: draft.itemId, bundleId, lessonSha256: SHA });
}

describe("getPluginPublicInfo", () => {
  it("answers the plugin's public information", async () => {
    const info = await getPluginPublicInfo(fake.url);
    expect(info).toMatchObject({ connectEnabled: true, connectUrl: `${fake.url}/local/studium/connect.php`, service: PLUGIN_SERVICE });
    expect(typeof info?.release).toBe("string");
    expect(typeof info?.version).toBe("number");
  });

  it("answers null for a site without the plugin", async () => {
    const plain = await startFakeMoodle({ token: TOKEN });
    others.push(plain);
    expect(await getPluginPublicInfo(plain.url)).toBeNull();
  });

  it("refuses a connect address on another origin", async () => {
    const rewrite = (async (input: string | URL | Request, init?: RequestInit) => {
      const res = await fetch(input, init);
      const body = (await res.text()).split(fake.url).join("https://elsewhere.example");
      return new Response(body, { status: res.status, headers: { "Content-Type": "application/json" } });
    }) as typeof fetch;
    expect((await failure(getPluginPublicInfo(fake.url, rewrite))).code).toBe("other_origin");
  });

  it("calls a closed port unreachable", async () => {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    expect((await failure(getPluginPublicInfo(`http://127.0.0.1:${port}`))).code).toBe("unreachable");
  });
});

describe("getPluginInfo", () => {
  it("gives the teacher both rights on course 4", async () => {
    const info = await getPluginInfo(client(PLUGIN), 4);
    expect(info.writesEnabled).toBe(true);
    expect(info.course).toEqual({ courseId: 4, canPublishLesson: true, canPublishQuiz: true, missing: [], published: [] });
  });

  it("gives the student and the non-editing teacher no right, naming what they lack", async () => {
    for (const token of [PSTUDENT, NONEDITOR]) {
      const info = await getPluginInfo(client(token), 4);
      expect(info.course).toMatchObject({ courseId: 4, canPublishLesson: false, canPublishQuiz: false });
      expect(info.course!.missing.length).toBeGreaterThan(0);
      expect(info.course!.missing).toContain("local/studium:publish");
    }
  });

  it("calls a course the person is not in not_accessible", async () => {
    expect((await failure(getPluginInfo(client(PLUGIN), 5))).code).toBe("not_accessible");
  });

  it("without a course, gives no course", async () => {
    expect((await getPluginInfo(client(PLUGIN), 0)).course).toBeNull();
  });
});

describe("addLessonFile", () => {
  it("creates a hidden File resource whose bytes are the upload's", async () => {
    const bytes = zip(2048);
    const done = await publish(client(PLUGIN), bytes);
    expect(done).toMatchObject({ courseId: 4, section: 1, visible: false });
    expect(done.url).toBe(`${fake.url}/mod/resource/view.php?id=${done.cmid}`);
    expect(fake.published).toHaveLength(1);
    const item = fake.published[0]!;
    expect(item).toMatchObject({ cmid: done.cmid, kind: "lesson", courseId: 4, section: 1, visible: false, bundleId: "photosynthesis", lessonSha256: SHA });
    expect(Buffer.from(item.file!.bytes).equals(Buffer.from(bytes))).toBe(true);
    const listed = await getPluginInfo(client(PLUGIN), 4);
    expect(listed.course!.published).toEqual([{ cmid: done.cmid, kind: "lesson", bundleId: "photosynthesis", lessonSha256: SHA, visible: false }]);
  });

  it("shows the item hidden to the teacher and not to the student", async () => {
    const done = await publish(client(PLUGIN), zip());
    const teacher = (await client(PLUGIN).call<Json[]>("core_course_get_contents", { courseid: 4 })).flatMap((s) => s.modules);
    expect(teacher.find((m) => m.id === done.cmid)).toMatchObject({ visible: 0, modname: "resource" });
    const student = (await client(PSTUDENT).call<Json[]>("core_course_get_contents", { courseid: 4 })).flatMap((s) => s.modules);
    expect(student.find((m) => m.id === done.cmid)).toBeUndefined();
  });

  it("refuses the student: nopermissions", async () => {
    const c = client(PSTUDENT);
    const e = await failure(publish(c, zip()));
    expect(e.code).toBe("moodle_error");
    expect(e.moodleErrorcode).toBe("nopermissions");
    expect(fake.published).toEqual([]);
  });

  it("refuses everything once writes are off: writesdisabled", async () => {
    fake.setPlugin({ writes: false });
    expect((await failure(publish(client(PLUGIN), zip()))).moodleErrorcode).toBe("writesdisabled");
  });

  it("refuses the same lesson twice in a course: alreadypublished", async () => {
    await publish(client(PLUGIN), zip());
    expect((await failure(publish(client(PLUGIN), zip()))).moodleErrorcode).toBe("alreadypublished");
    expect(fake.published).toHaveLength(1);
  });

  it("refuses a section that does not exist and a draft that is not the caller's", async () => {
    const c = client(PLUGIN);
    const draft = await c.uploadDraft(zip(), "photosynthesis.studium.zip");
    const base = { courseId: 4, name: "P", intro: "", bundleId: "photosynthesis", lessonSha256: SHA };
    expect((await failure(addLessonFile(c, { ...base, section: 9, draftItemId: draft.itemId }))).moodleErrorcode).toBe("sectionnotfound");
    const otherDraft = await client(NONEDITOR).uploadDraft(zip(), "photosynthesis.studium.zip");
    expect((await failure(addLessonFile(c, { ...base, section: 1, draftItemId: otherDraft.itemId }))).moodleErrorcode).toBe("invaliddraft");
    const notZip = await c.uploadDraft(zip(), "photosynthesis.txt");
    expect((await failure(addLessonFile(c, { ...base, section: 1, draftItemId: notZip.itemId }))).moodleErrorcode).toBe("invaliddraft");
  });
});

describe("replaceLessonFile", () => {
  it("replaces the file of a shown item and hides it again", async () => {
    const c = client(PLUGIN);
    const done = await publish(c, zip());
    fake.published[0]!.visible = true;
    const next = zip(512);
    const draft = await c.uploadDraft(next, "photosynthesis.studium.zip");
    const replaced = await replaceLessonFile(c, { cmid: done.cmid, draftItemId: draft.itemId, lessonSha256: "cd".repeat(32) });
    expect(replaced).toMatchObject({ cmid: done.cmid, courseId: 4, section: 1, visible: false });
    expect(fake.published[0]).toMatchObject({ visible: false, lessonSha256: "cd".repeat(32) });
    expect(Buffer.from(fake.published[0]!.file!.bytes).equals(Buffer.from(next))).toBe(true);
  });

  it("refuses a module the plugin did not create: notstudiumitem", async () => {
    const c = client(PLUGIN);
    const draft = await c.uploadDraft(zip(), "photosynthesis.studium.zip");
    expect((await failure(replaceLessonFile(c, { cmid: 101, draftItemId: draft.itemId, lessonSha256: SHA }))).moodleErrorcode).toBe("notstudiumitem");
  });
});

describe("addQuiz", () => {
  const question = (n: number) => ({
    name: `Q${n}`, text: "Which pigment absorbs **red** light?", feedbackCorrect: "Yes.", feedbackIncorrect: "No: chlorophyll.",
    choices: [{ text: "Chlorophyll", correct: true }, { text: "Carotene", correct: false }],
  });

  it("creates a hidden quiz holding the questions", async () => {
    const done = await addQuiz(client(PLUGIN), { courseId: 4, section: 1, name: "Photosynthesis — quiz", intro: "", bundleId: "photosynthesis", lessonSha256: SHA, questions: [question(1), question(2)] });
    expect(done).toMatchObject({ courseId: 4, section: 1, visible: false, questionCount: 2, sumgrades: 2, grade: 10 });
    expect(fake.published[0]).toMatchObject({ kind: "quiz", visible: false });
    expect(fake.published[0]!.questions).toEqual([question(1), question(2)]);
  });

  it("refuses a question with two correct choices: invalidquestion", async () => {
    const bad = { ...question(1), choices: [{ text: "A", correct: true }, { text: "B", correct: true }] };
    const e = await failure(addQuiz(client(PLUGIN), { courseId: 4, section: 1, name: "Q", intro: "", bundleId: "photosynthesis", lessonSha256: SHA, questions: [bad] }));
    expect(e.moodleErrorcode).toBe("invalidquestion");
    expect(fake.published).toEqual([]);
  });
});

describe("revokeToken", () => {
  it("revokes the calling key: Json call after it is token_invalid", async () => {
    const c = client(PLUGIN);
    expect(await revokeToken(c)).toBe(1);
    expect((await failure(getPluginInfo(c, 4))).code).toBe("token_invalid");
    // The other keys of the site are untouched (A2).
    expect((await getPluginInfo(client(NONEDITOR), 4)).writesEnabled).toBe(true);
  });
});
