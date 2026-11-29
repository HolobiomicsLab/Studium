// The plugin's write and read functions as local_studium really behaves (its classes/external/*.php and
// classes/local/checks.php), against the fake Moodle: the order of the checks (parameters, writes on, the course, the
// capabilities, the section, then the plugin's own shape checks with invalidinput naming the field), PARAM_TEXT
// refusing what strip_tags would change, the replacement's lookup of a resource module, and get_info listing only the
// published items the caller can see.
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MoodleClient } from "./client.js";
import { MoodleError } from "./errors.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";
import { addLessonFile, addQuiz, getPluginInfo, type QuizQuestion, replaceLessonFile } from "./plugin.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const TOKEN = randomBytes(16).toString("hex");
const PLUGIN = randomBytes(16).toString("hex");
const PSTUDENT = randomBytes(16).toString("hex");
const NONEDITOR = randomBytes(16).toString("hex");
const SHA = "ab".repeat(32);
let fake: FakeMoodle;

beforeEach(async () => {
  fake = await startFakeMoodle({ token: TOKEN, plugin: {}, pluginToken: PLUGIN, pluginStudentToken: PSTUDENT, noneditingToken: NONEDITOR });
});
afterEach(async () => {
  await fake.close();
});

async function failure(p: Promise<unknown>): Promise<MoodleError> {
  return p.then(() => { throw new Error("expected a failure"); }, (e: unknown) => {
    if (e instanceof MoodleError) return e;
    throw e;
  });
}
const client = (token: string) => new MoodleClient({ siteUrl: fake.url, token });
const zip = () => new Uint8Array(randomBytes(64));
const lesson = (c: MoodleClient, draftItemId: number, over: Partial<Parameters<typeof addLessonFile>[1]> = {}) =>
  addLessonFile(c, { courseId: 4, section: 1, name: "Photosynthesis", intro: "Import it.", draftItemId, bundleId: "photosynthesis", lessonSha256: SHA, ...over });
async function rest(token: string, wsfunction: string, params: Record<string, string>): Promise<Json> {
  const body = new URLSearchParams({ wstoken: token, wsfunction, moodlewsrestformat: "json", ...params });
  return (await fetch(`${fake.url}/webservice/rest/server.php`, { method: "POST", body })).json();
}

describe("add_lesson_file: the plugin's shape checks", () => {
  it("refuses a name too long, a bad bundle id or digest with invalidinput, naming the field", async () => {
    const c = client(PLUGIN);
    const cases: [Partial<Parameters<typeof addLessonFile>[1]>, string][] = [
      [{ name: "n".repeat(256) }, "name"], [{ name: "   " }, "name"], [{ intro: "i".repeat(10_001) }, "intro"],
      [{ bundleId: "-bad" }, "bundleid"], [{ lessonSha256: "AB".repeat(32) }, "lessonsha256"],
    ];
    for (const [over, field] of cases) {
      const draft = await c.uploadDraft(zip(), "photosynthesis.studium.zip");
      const e = await failure(lesson(c, draft.itemId, over));
      expect(e.moodleErrorcode, field).toBe("invalidinput");
      expect(e.message, field).toContain(field);
    }
    expect(fake.published).toEqual([]);
  });

  it("checks writes, the course, the rights and the section before the inputs", async () => {
    const draft = await client(PLUGIN).uploadDraft(zip(), "photosynthesis.studium.zip");
    const long = { name: "n".repeat(256) };
    expect((await failure(lesson(client(PSTUDENT), 0, long))).moodleErrorcode).toBe("nopermissions");
    expect((await failure(lesson(client(PLUGIN), draft.itemId, { ...long, section: 9 }))).moodleErrorcode).toBe("sectionnotfound");
    expect((await failure(lesson(client(PLUGIN), draft.itemId, { ...long, courseId: 5 }))).moodleErrorcode).toBe("requireloginerror");
    fake.setPlugin({ writes: false });
    expect((await failure(lesson(client(PLUGIN), draft.itemId, long))).moodleErrorcode).toBe("writesdisabled");
  });

  it("PARAM_TEXT: Moodle refuses a name strip_tags would change; the client sends one it takes", async () => {
    const raw = await rest(PLUGIN, "local_studium_add_lesson_file", {
      courseid: "4", section: "1", name: "Light <b>and</b> energy", intro: "", draftitemid: "1", bundleid: "photosynthesis", lessonsha256: SHA,
    });
    expect(raw).toMatchObject({ errorcode: "invalidparameter" });
    const c = client(PLUGIN);
    const draft = await c.uploadDraft(zip(), "photosynthesis.studium.zip");
    await lesson(c, draft.itemId, { name: "Light <-> energy, a < b", intro: "Read <this> first." });
    const item = fake.published[0]!;
    expect(item.name).not.toMatch(/<\S/);
    expect(item.intro).not.toMatch(/<\S/);
    expect(item.name).toContain("a < b");
  });
});

describe("replace_lesson_file as the plugin runs it", () => {
  it("refuses writes off before looking the module up", async () => {
    fake.setPlugin({ writes: false });
    expect((await failure(replaceLessonFile(client(PLUGIN), { cmid: 999, draftItemId: 1, lessonSha256: SHA }))).moodleErrorcode).toBe("writesdisabled");
  });

  it("looks a resource module up: a page or an unknown cmid is not found (invalidrecordunknown)", async () => {
    const c = client(PLUGIN);
    for (const cmid of [102, 999]) {
      const e = await failure(replaceLessonFile(c, { cmid, draftItemId: 1, lessonSha256: SHA }));
      expect(e.code).toBe("not_found");
      expect(e.moodleErrorcode).toBe("invalidrecordunknown");
    }
  });

  it("refuses a student on the teacher's item with nopermissions, and keeps the name when it is empty", async () => {
    const c = client(PLUGIN);
    const first = await lesson(c, (await c.uploadDraft(zip(), "photosynthesis.studium.zip")).itemId);
    const s = client(PSTUDENT);
    const sdraft = await s.uploadDraft(zip(), "photosynthesis.studium.zip");
    expect((await failure(replaceLessonFile(s, { cmid: first.cmid, draftItemId: sdraft.itemId, lessonSha256: SHA }))).moodleErrorcode).toBe("nopermissions");
    const draft = await c.uploadDraft(zip(), "photosynthesis.studium.zip");
    await replaceLessonFile(c, { cmid: first.cmid, draftItemId: draft.itemId, lessonSha256: SHA, name: "" });
    expect(fake.published[0]!.name).toBe("Photosynthesis");
  });
});

describe("add_quiz as quiz_builder::validate checks it (plugin f325cc8)", () => {
  const q = (over: Partial<QuizQuestion> = {}): QuizQuestion => ({
    name: "Q", text: "Which?", feedbackCorrect: "", feedbackIncorrect: "",
    choices: [{ text: "right", correct: true }, { text: "wrong", correct: false }], ...over,
  });
  const quiz = (questions: QuizQuestion[]) =>
    addQuiz(client(PLUGIN), { courseId: 4, section: 1, name: "Quiz", intro: "", bundleId: "photosynthesis", lessonSha256: SHA, questions });

  it("refuses a blank text, a blank choice or a blank name with invalidquestion naming its 1-based position", async () => {
    for (const bad of [q({ text: "" }), q({ text: "   " }), q({ choices: [{ text: "right", correct: true }, { text: " ", correct: false }] }), q({ name: "  " })]) {
      const e = await failure(quiz([q(), bad]));
      expect(e.moodleErrorcode).toBe("invalidquestion");
      expect(e.message).toContain("question 2");
    }
    expect(fake.published).toEqual([]);
  });

  it("names position 101 for too many questions", async () => {
    const e = await failure(quiz(Array.from({ length: 101 }, () => q())));
    expect(e.moodleErrorcode).toBe("invalidquestion");
    expect(e.message).toContain("question 101");
  });

  it("a REST call without questions is core's invalidparameter, before any other check", async () => {
    fake.setPlugin({ writes: false });
    const raw = await rest(PLUGIN, "local_studium_add_quiz", { courseid: "4", section: "1", name: "Quiz", intro: "", bundleid: "photosynthesis", lessonsha256: SHA });
    expect(raw).toMatchObject({ errorcode: "invalidparameter" });
  });
});

describe("get_info lists only the published items the caller can see", () => {
  it("the student sees a shown item, not a hidden one; the teachers see both", async () => {
    const c = client(PLUGIN);
    const a = await lesson(c, (await c.uploadDraft(zip(), "a.studium.zip")).itemId, { bundleId: "a" });
    const b = await lesson(c, (await c.uploadDraft(zip(), "b.studium.zip")).itemId, { bundleId: "b" });
    fake.published.find((i) => i.cmid === b.cmid)!.visible = true;
    const cmids = async (token: string) => (await getPluginInfo(client(token), 4)).course!.published.map((p) => p.cmid);
    expect(await cmids(PSTUDENT)).toEqual([b.cmid]);
    expect(await cmids(PLUGIN)).toEqual([a.cmid, b.cmid]);
    expect(await cmids(NONEDITOR)).toEqual([a.cmid, b.cmid]);
  });
});
