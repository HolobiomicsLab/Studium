// Trial report of 2026-11-29, point 8 with point 9: an item taken from a course hidden from students is hidden from
// them too, even when the item and its section are shown. Given the person's userid, fetchItems asks Moodle once more
// (core_enrol_get_users_courses) and marks every item it takes hidden: true when the course is hidden. Without userid
// it asks nothing more, as before.
import { mkdtempSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { MoodleClient } from "./client.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";
import { fetchItems } from "./sources.js";

const TOKEN = randomBytes(16).toString("hex");
const CAPS = { maxItems: 20, maxTextChars: 200_000, maxTotalChars: 200_000, maxFileBytes: 1 << 20, maxCallBytes: 1 << 21 };
let fake: FakeMoodle | undefined;
const dirs: string[] = [];
afterEach(async () => { await fake?.close(); fake = undefined; for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const downloads = () => { const d = mkdtempSync(join(tmpdir(), "studium-moodle-hidden-course-")); dirs.push(d); return d; };

it("marks hidden: true every item taken from a hidden course, skipped ones aside", async () => {
  fake = await startFakeMoodle({ token: TOKEN, courseHidden: true });
  const items = await fetchItems(new MoodleClient({ siteUrl: fake.url, token: TOKEN }), 4,
    [{ cmid: 102 }, { cmid: 106 }, { cmid: 107 }], { downloadsDir: downloads(), ...CAPS, userid: 7 });
  expect(items.map((i) => [i.cmid, i.kind, "hidden" in i ? i.hidden : undefined])).toEqual([
    [102, "text", true],
    [106, "download", true],
    [107, "skipped", undefined],
  ]);
});

it("marks nothing more in a visible course, and asks nothing more without userid", async () => {
  fake = await startFakeMoodle({ token: TOKEN });
  const client = new MoodleClient({ siteUrl: fake.url, token: TOKEN });
  const shown = await fetchItems(client, 4, [{ cmid: 102 }], { downloadsDir: downloads(), ...CAPS, userid: 7 });
  expect(shown[0]).not.toHaveProperty("hidden");
  await fake.close();
  fake = await startFakeMoodle({ token: TOKEN, courseHidden: true });
  const before = fake.requests.length;
  const blind = await fetchItems(new MoodleClient({ siteUrl: fake.url, token: TOKEN }), 4, [{ cmid: 102 }], { downloadsDir: downloads(), ...CAPS });
  expect(blind[0]).not.toHaveProperty("hidden");
  expect(fake.requests.slice(before).map((r) => r.wsfunction)).not.toContain("core_enrol_get_users_courses");
});
