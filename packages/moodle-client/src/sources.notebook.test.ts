// Trial report of 2026-11-29, point 7: a Jupyter notebook was judged by the type Moodle declares for it. One declared
// text/plain was offered as text (it would have gone as raw JSON, outputs encoded in base64 included); one declared
// application/json, as Moodle 5.1.9 declares it, was skipped as an unknown kind of file. A file whose name ends in
// .ipynb is now judged by its extension: never read, in the listing (take null) and at fetch (skipped, with a reason
// that names notebooks). Studium does not extract a notebook's cells.
import { mkdtempSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { MoodleClient } from "./client.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";
import { fetchItems, fileTake } from "./sources.js";

const TOKEN = randomBytes(16).toString("hex");
const CAPS = { maxItems: 20, maxTextChars: 200_000, maxTotalChars: 200_000, maxFileBytes: 1 << 20, maxCallBytes: 1 << 21 };
let fake: FakeMoodle;
let downloads: string;
beforeEach(async () => {
  fake = await startFakeMoodle({ token: TOKEN, notebooks: true });
  downloads = mkdtempSync(join(tmpdir(), "studium-moodle-notebook-"));
});
afterEach(async () => { await fake.close(); rmSync(downloads, { recursive: true, force: true }); });

it("never offers a notebook as text or download, whatever type Moodle declares", () => {
  for (const mimetype of ["text/plain", "application/json", "application/x-ipynb+json", null]) {
    expect(fileTake({ path: "/nb.ipynb", mimetype }), String(mimetype)).toBeNull();
  }
  expect(fileTake({ path: "/sub/Lecture 1.IPYNB", mimetype: "text/plain" })).toBeNull();
  // The rule is the extension only: a text file is still text.
  expect(fileTake({ path: "/notes.txt", mimetype: "text/plain" })).toBe("text");
});

it("skips a notebook declared text/plain and one declared application/json, with a reason that names notebooks", async () => {
  const items = await fetchItems(new MoodleClient({ siteUrl: fake.url, token: TOKEN }), 4, [{ cmid: 114 }, { cmid: 115 }], { downloadsDir: downloads, ...CAPS });
  expect(items).toEqual([
    { kind: "skipped", cmid: 114, file: "/nb-text.ipynb", reason: expect.stringMatching(/Jupyter notebook/) },
    { kind: "skipped", cmid: 115, file: "/nb.ipynb", reason: expect.stringMatching(/Jupyter notebook/) },
  ]);
  for (const item of items) expect((item as { reason: string }).reason).toMatch(/export it as text or Markdown/);
  // Nothing was downloaded: the decision is taken before the file is asked for.
  expect(fake.requests.some((r) => r.path.includes("pluginfile.php"))).toBe(false);
});
