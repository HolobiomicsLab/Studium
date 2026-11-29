// Trial report of 2026-11-29, point 7: a Jupyter notebook was judged by the type Moodle declares for it. One declared
// text/plain was offered as text (it would have gone as raw JSON, outputs encoded in base64 included); one declared
// application/json, as Moodle 5.1.9 declares it, was skipped as an unknown kind of file. A file whose name ends in
// .ipynb is judged by its extension. Owner's decision of 2026-11-29, « notebook oui »: it is read, as the text of its
// cells (notebookText), outputs and images left out, within the limits of any other file.
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { MoodleClient } from "./client.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";
import { NOTEBOOK_NOTE } from "./notebook-text.js";
import { fetchItems, fileTake } from "./sources.js";

const TOKEN = randomBytes(16).toString("hex");
const CAPS = { maxItems: 20, maxTextChars: 200_000, maxTotalChars: 200_000, maxFileBytes: 1 << 20, maxCallBytes: 1 << 21 };
/** The fake's notebook as text: its markdown cell, then its code cell fenced (the notebook names no language). */
const NOTEBOOK_TEXT = "# Photosynthesis\nLight into chemical energy.\n\n```\nplot()\n```";
let fake: FakeMoodle;
let downloads: string;
const client = () => new MoodleClient({ siteUrl: fake.url, token: TOKEN });
beforeEach(async () => {
  fake = await startFakeMoodle({ token: TOKEN, notebooks: true });
  downloads = mkdtempSync(join(tmpdir(), "studium-moodle-notebook-"));
});
afterEach(async () => { await fake.close(); rmSync(downloads, { recursive: true, force: true }); });

it("offers a notebook as text, whatever type Moodle declares", () => {
  for (const mimetype of ["text/plain", "application/json", "application/x-ipynb+json", null]) {
    expect(fileTake({ path: "/nb.ipynb", mimetype }), String(mimetype)).toBe("text");
  }
  expect(fileTake({ path: "/sub/Lecture 1.IPYNB", mimetype: "text/plain" })).toBe("text");
  // The rule is the extension only: a text file is still text, a JSON file that is not a notebook is still not read.
  expect(fileTake({ path: "/notes.txt", mimetype: "text/plain" })).toBe("text");
  expect(fileTake({ path: "/data.json", mimetype: "application/json" })).toBeNull();
});

it("reads a notebook declared text/plain and one declared application/json as text, outputs and images left out", async () => {
  const items = await fetchItems(client(), 4, [{ cmid: 114 }, { cmid: 115 }], { downloadsDir: downloads, ...CAPS });
  expect(items).toEqual([
    { kind: "text", cmid: 114, file: "/nb-text.ipynb", title: "nb-text.ipynb", text: NOTEBOOK_TEXT, url: `${fake.url}/mod/resource/view.php?id=114`, note: NOTEBOOK_NOTE },
    { kind: "text", cmid: 115, file: "/nb.ipynb", title: "nb.ipynb", text: NOTEBOOK_TEXT, url: `${fake.url}/mod/resource/view.php?id=115`, note: NOTEBOOK_NOTE },
  ]);
  const all = JSON.stringify(items);
  for (const absent of ["iVBORw0KGgo", "base64", "image/png", "STREAM-OUTPUT", "42 photons", "execution_count", '"outputs"']) expect(all, absent).not.toContain(absent);
  // Read, not downloaded: nothing is left in the downloads folder.
  expect(readdirSync(downloads)).toEqual([]);
});

it("skips a notebook with nothing to read once outputs are left out, and one that is not JSON, with their reasons", async () => {
  const items = await fetchItems(client(), 4, [{ cmid: 116 }, { cmid: 117 }], { downloadsDir: downloads, ...CAPS });
  expect(items).toEqual([
    { kind: "skipped", cmid: 116, file: "/empty.ipynb", reason: expect.stringMatching(/notebook.*no text or code/) },
    { kind: "skipped", cmid: 117, file: "/broken.ipynb", reason: expect.stringMatching(/not valid JSON/) },
  ]);
});

it("keeps a notebook within the limits of any other file: its bytes, then its text", async () => {
  const bytesCapped = await fetchItems(client(), 4, [{ cmid: 115 }], { downloadsDir: downloads, ...CAPS, maxFileBytes: 100 });
  expect(bytesCapped).toEqual([{ kind: "skipped", cmid: 115, file: "/nb.ipynb", reason: "the file is larger than 100 bytes" }]);
  const textCapped = await fetchItems(client(), 4, [{ cmid: 115 }], { downloadsDir: downloads, ...CAPS, maxTextChars: 20 });
  expect(textCapped).toEqual([{ kind: "skipped", cmid: 115, file: "/nb.ipynb", reason: "its text is longer than 20 characters" }]);
});
