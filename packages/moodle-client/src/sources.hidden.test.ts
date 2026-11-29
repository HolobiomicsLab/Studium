// Trial report of 2026-11-29, point 9: a teacher (editing or not) can take an item Moodle hides from students, and
// nothing said so. fetchItems marks such an item hidden: true, from what core_course_get_contents already gave: the
// module's visible flag, its section's, or, for a subsection, the section holding it. Nothing is refused.
import { mkdtempSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { MoodleClient } from "./client.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";
import { fetchItems } from "./sources.js";

const TOKEN = randomBytes(16).toString("hex");
const CAPS = { maxItems: 20, maxTextChars: 200_000, maxTotalChars: 200_000, maxFileBytes: 1 << 20, maxCallBytes: 1 << 21 };
let fake: FakeMoodle;
let downloads: string;
beforeEach(async () => {
  fake = await startFakeMoodle({ token: TOKEN, hiddenPdf: true });
  downloads = mkdtempSync(join(tmpdir(), "studium-moodle-hidden-"));
});
afterEach(async () => { await fake.close(); rmSync(downloads, { recursive: true, force: true }); });

it("marks hidden: true an item hidden from students (its own flag or its section's), and takes it all the same", async () => {
  const items = await fetchItems(new MoodleClient({ siteUrl: fake.url, token: TOKEN }), 4,
    [{ cmid: 102 }, { cmid: 110 }, { cmid: 111 }, { cmid: 113 }, { cmid: 106 }], { downloadsDir: downloads, ...CAPS });
  expect(items.map((i) => [i.cmid, i.kind, "hidden" in i ? i.hidden : undefined])).toEqual([
    [102, "text", undefined],
    [110, "text", true],
    [111, "text", true],
    [113, "download", true],
    [106, "download", undefined],
  ]);
});
