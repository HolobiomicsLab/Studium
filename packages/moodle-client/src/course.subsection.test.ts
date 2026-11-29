// Trial report of 2026-11-29, point 4: a subsection is listed twice by core_course_get_contents, as a module of type
// subsection in its section and again as a section of its own further down (component mod_subsection, itemid = the
// module's instance), and nothing in Studium's listing linked the two. Point 5: Moodle's format_string escapes an
// ampersand in a name ("&amp;"), and the name came out escaped.
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MoodleClient } from "./client.js";
import { courseContent } from "./course.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";

const TOKEN = randomBytes(16).toString("hex");
let fake: FakeMoodle;
let teacher: MoodleClient;
beforeAll(async () => {
  fake = await startFakeMoodle({ token: TOKEN, subsection: true });
  teacher = new MoodleClient({ siteUrl: fake.url, token: TOKEN });
});
afterAll(async () => { await fake.close(); });

describe("courseContent: a subsection", () => {
  it("links the section that comes from a subsection to the section holding it, and the module to its section", async () => {
    const sections = await courseContent(teacher, 4);
    const own = sections.find((s) => s.number === 3)!;
    expect(own).toMatchObject({ parentSection: 1, subsectionCmid: 112 });
    const module = sections.find((s) => s.number === 1)!.modules.find((m) => m.cmid === 112)!;
    expect(module).toMatchObject({ modname: "subsection", sectionNumber: 3 });
  });

  it("adds no link to an ordinary section or module", async () => {
    const sections = await courseContent(teacher, 4);
    for (const s of sections.filter((x) => x.number !== 3)) {
      expect(s.parentSection).toBeUndefined();
      expect(s.subsectionCmid).toBeUndefined();
      for (const m of s.modules.filter((x) => x.cmid !== 112)) expect(m.sectionNumber).toBeUndefined();
    }
  });

  it("decodes the HTML entities Moodle puts in section and module names", async () => {
    const sections = await courseContent(teacher, 4);
    expect(sections.find((s) => s.number === 3)!.name).toBe("Lab A & B");
    expect(sections.find((s) => s.number === 1)!.modules.find((m) => m.cmid === 112)!.name).toBe("Lab A & B");
  });
});
