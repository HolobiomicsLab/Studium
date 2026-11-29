// Trial report of 2026-11-29, point 8: core_course_get_contents does not say whether the course itself is hidden from
// students. courseVisible reads it from core_enrol_get_users_courses, the call the course list already makes; a course
// not in the person's list gives undefined (unknown), never a guess.
import { randomBytes } from "node:crypto";
import { afterEach, expect, it } from "vitest";
import { MoodleClient } from "./client.js";
import { courseVisible } from "./course.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";

const TOKEN = randomBytes(16).toString("hex");
const STUDENT = randomBytes(16).toString("hex");
let fake: FakeMoodle | undefined;
afterEach(async () => { await fake?.close(); fake = undefined; });

it("is true for a visible course and false for a course hidden from students, in one request", async () => {
  fake = await startFakeMoodle({ token: TOKEN });
  const teacher = new MoodleClient({ siteUrl: fake.url, token: TOKEN });
  const before = fake.requests.length;
  expect(await courseVisible(teacher, 7, 4)).toBe(true);
  expect(fake.requests.slice(before).map((r) => r.wsfunction)).toEqual(["core_enrol_get_users_courses"]);
  await fake.close();
  fake = await startFakeMoodle({ token: TOKEN, courseHidden: true });
  expect(await courseVisible(new MoodleClient({ siteUrl: fake.url, token: TOKEN }), 7, 4)).toBe(false);
});

it("is undefined for a course not in the person's list", async () => {
  fake = await startFakeMoodle({ token: TOKEN, studentToken: STUDENT, courseHidden: true });
  expect(await courseVisible(new MoodleClient({ siteUrl: fake.url, token: TOKEN }), 7, 99)).toBeUndefined();
  expect(await courseVisible(new MoodleClient({ siteUrl: fake.url, token: STUDENT }), 8, 4)).toBeUndefined();
});
