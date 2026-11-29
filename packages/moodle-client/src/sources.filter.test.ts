// Trial report of 2026-11-29, point 10: a Label written with the FilterCodes filter came back with its markup unread,
// every role's variant one after the other ({ifstudent}…{/ifstudent}{ifteacher}…{/ifteacher}), and the markup itself went
// into the passages. Moodle runs its filters on a web service answer only when the call asks for it
// (moodlewssettingfilter, off by default), and then as they run for the connected account. Studium asks; it does not
// read filter markup itself.
import { mkdtempSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MoodleClient } from "./client.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";
import { htmlToText } from "./html-text.js";
import { fetchItems } from "./sources.js";

const TOKEN = randomBytes(16).toString("hex");
const STUDENT = randomBytes(16).toString("hex");
const CAPS = { maxItems: 20, maxTextChars: 200_000, maxTotalChars: 200_000, maxFileBytes: 1 << 20, maxCallBytes: 1 << 21 };
const STORED = "<p>Syllabus of the course.</p>{ifstudent}<p>Students: the exam is on paper.</p>{/ifstudent}" +
  "{ifteacher}<p>Teachers: upload the marks by Friday.</p>{/ifteacher}";
let fake: FakeMoodle;
let downloads: string;
beforeEach(async () => {
  fake = await startFakeMoodle({
    token: TOKEN, studentToken: STUDENT,
    labelIntro: {
      stored: STORED,
      filtered: {
        teacher: "<p>Syllabus of the course.</p><p>Teachers: upload the marks by Friday.</p>",
        student: "<p>Syllabus of the course.</p><p>Students: the exam is on paper.</p>",
        noneditor: "<p>Syllabus of the course.</p><p>Teachers: upload the marks by Friday.</p>",
      },
    },
  });
  downloads = mkdtempSync(join(tmpdir(), "studium-moodle-filter-"));
});
afterEach(async () => { await fake.close(); rmSync(downloads, { recursive: true, force: true }); });

const labelText = async (token: string) => {
  const [label] = await fetchItems(new MoodleClient({ siteUrl: fake.url, token }), 4, [{ cmid: 103 }], { downloadsDir: downloads, ...CAPS });
  return label!.kind === "text" ? label!.text : `not text: ${label!.kind}`;
};

describe("a Label's text is the one Moodle's filters give the connected account", () => {
  it("the teacher gets the teacher's text, without filter markup", async () => {
    expect(await labelText(TOKEN)).toBe("Syllabus of the course.\nTeachers: upload the marks by Friday.");
  });
  it("the student gets the student's text, without filter markup", async () => {
    expect(await labelText(STUDENT)).toBe("Syllabus of the course.\nStudents: the exam is on paper.");
  });
  it("Studium itself reads no brace markup: what Moodle leaves in braces is kept as it is", () => {
    expect(htmlToText("<p>{ifstudent}a{/ifstudent} {x} {{y}} {ifnotfiltered}</p>")).toBe("{ifstudent}a{/ifstudent} {x} {{y}} {ifnotfiltered}");
  });
});
