import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MoodleClient } from "./client.js";
import { READ_FUNCTIONS, courseContent, getSiteInfo, listCourses, moduleHtml } from "./course.js";
import { MoodleError } from "./errors.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";

const TOKEN = randomBytes(16).toString("hex");
const STUDENT = randomBytes(16).toString("hex");
let fake: FakeMoodle;
let teacher: MoodleClient;
let student: MoodleClient;
beforeAll(async () => {
  fake = await startFakeMoodle({ token: TOKEN, studentToken: STUDENT });
  teacher = new MoodleClient({ siteUrl: fake.url, token: TOKEN });
  student = new MoodleClient({ siteUrl: fake.url, token: STUDENT });
});
afterAll(async () => {
  await fake.close();
});

describe("getSiteInfo", () => {
  it("keeps the whitelist only and drops the private access key", async () => {
    const info = await getSiteInfo(teacher);
    expect(Object.keys(info).sort()).toEqual(
      ["downloadfiles", "fullname", "functions", "release", "siteName", "siteUrl", "userid", "username", "version"].sort(),
    );
    expect(info).toMatchObject({ siteUrl: fake.url, username: "wsteacher", fullname: "Tessa Teacher", userid: 7, release: "5.3.1 (Build: 20261112)", version: "2026100501", downloadfiles: true });
    for (const name of READ_FUNCTIONS) expect(info.functions).toContain(name);
    expect(JSON.stringify(info)).not.toMatch(/privateaccesskey/i);
  });
});

describe("listCourses", () => {
  it("lists the person's courses", async () => {
    expect(await listCourses(teacher, 7)).toEqual([{ id: 4, shortname: "WSCHK", fullname: "WS Check Course", visible: true }]);
  });
});

describe("courseContent", () => {
  it("gives the teacher the hidden Page and the hidden section, marked not visible", async () => {
    const sections = await courseContent(teacher, 4);
    expect(sections.map((s) => [s.number, s.visible])).toEqual([[0, true], [1, true], [2, false]]);
    const hiddenPage = sections[1]!.modules.find((m) => m.cmid === 110);
    expect(hiddenPage).toMatchObject({ modname: "page", visible: false, hasText: true });
    expect(sections[2]!.modules.map((m) => m.cmid)).toEqual([111]);
    expect(sections[0]!.summaryText).toBe("Welcome to the course.");
  });

  it("gives the student exactly what Moodle returns: Studium adds and removes nothing", async () => {
    const sections = await courseContent(student, 4);
    const raw = await student.call<{ section: number; modules: { id: number }[] }[]>("core_course_get_contents", { courseid: 4 });
    expect(sections.map((s) => s.number)).toEqual(raw.map((s) => s.section));
    expect(sections.map((s) => s.modules.map((m) => m.cmid))).toEqual(raw.map((s) => s.modules.map((m) => m.id)));
    expect(sections.flatMap((s) => s.modules).some((m) => m.cmid === 110 || m.cmid === 111)).toBe(false);
  });

  it("describes modules, files and the course anchor of a Label", async () => {
    const modules = (await courseContent(teacher, 4)).flatMap((s) => s.modules);
    const label = modules.find((m) => m.modname === "label")!;
    expect(label.url).toBe(`${fake.url}/course/view.php?id=4#module-103`);
    expect(label.hasText).toBe(true);
    const file = modules.find((m) => m.cmid === 101)!;
    expect(file).toMatchObject({ modname: "resource", url: `${fake.url}/mod/resource/view.php?id=101`, hasText: false });
    expect(file.files).toEqual([
      { path: "/lesson.txt", size: file.files[0]!.size, mimetype: "text/plain", fileUrl: `${fake.url}/webservice/pluginfile.php/23/mod_resource/content/1/lesson.txt?forcedownload=1` },
    ]);
    const folder = modules.find((m) => m.modname === "folder")!;
    expect(folder.files.map((f) => f.path)).toEqual(["/notes-a.md", "/sub/notes-b.txt"]);
    expect(modules.find((m) => m.modname === "assign")!.hasText).toBe(true);
  });

  it("calls an unknown course not_found", async () => {
    await expect(courseContent(teacher, 999)).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("moduleHtml", () => {
  it("reads a Page, a Label and an Assignment", async () => {
    const modules = (await courseContent(teacher, 4)).flatMap((s) => s.modules);
    const byId = (cmid: number) => modules.find((m) => m.cmid === cmid)!;
    expect(await moduleHtml(teacher, 4, byId(102))).toBe('<p>Page body <b>HTML</b> <a href="vscode://example/open">link</a></p>');
    expect(await moduleHtml(teacher, 4, byId(103))).toContain("read chapter 2");
    expect(await moduleHtml(teacher, 4, byId(105))).toContain("500 words");
    await expect(moduleHtml(teacher, 4, byId(101))).rejects.toBeInstanceOf(MoodleError);
    await expect(moduleHtml(teacher, 4, byId(101))).rejects.toMatchObject({ code: "not_found" });
  });
});
