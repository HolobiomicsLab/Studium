import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MoodleClient } from "./client.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";
import { siteKey } from "./site-url.js";
import { type FetchedItem, fetchItems } from "./sources.js";

const TOKEN = randomBytes(16).toString("hex");
const MiB = 1024 * 1024;
const CAPS = { maxItems: 20, maxTextChars: 200_000, maxTotalChars: 200_000, maxFileBytes: 50 * MiB, maxCallBytes: 100 * MiB };
const PDF = new Uint8Array(randomBytes(4096));
let fake: FakeMoodle;
let client: MoodleClient;
let downloads: string;

beforeEach(async () => {
  fake = await startFakeMoodle({ token: TOKEN, pdfBytes: PDF });
  client = new MoodleClient({ siteUrl: fake.url, token: TOKEN });
  downloads = mkdtempSync(join(tmpdir(), "studium-moodle-downloads-"));
});
afterEach(async () => {
  await fake.close();
  rmSync(downloads, { recursive: true, force: true });
});

const courseDir = () => join(downloads, siteKey(fake.url), "4");
const filesOnDisk = (): string[] => (existsSync(courseDir()) ? readdirSync(courseDir()).sort() : []);
const fetchOne = async (item: { cmid: number; file?: string }, caps: Partial<typeof CAPS> = {}) =>
  (await fetchItems(client, 4, [item], { downloadsDir: downloads, ...CAPS, ...caps }))[0]!;
const skipped = (r: FetchedItem): string => (r.kind === "skipped" ? r.reason : `not skipped: ${r.kind}`);

describe("fetchItems: text", () => {
  it("gives a Page and a Label as text, with the module's address", async () => {
    const [page, label] = await fetchItems(client, 4, [{ cmid: 102 }, { cmid: 103 }], { downloadsDir: downloads, ...CAPS });
    expect(page).toEqual({ kind: "text", cmid: 102, title: "Course page", text: "Page body HTML link", url: `${fake.url}/mod/page/view.php?id=102` });
    expect(label).toMatchObject({ kind: "text", cmid: 103, text: "Label text: read chapter 2 before Monday.", url: `${fake.url}/course/view.php?id=4#module-103` });
  });

  it("gives an Assignment's intro as text", async () => {
    expect(await fetchOne({ cmid: 105 })).toMatchObject({ kind: "text", title: "Essay", text: "Write 500 words on photosynthesis." });
  });

  it("gives the text of lesson.txt, and of a named file of a Folder", async () => {
    expect(await fetchOne({ cmid: 101 })).toMatchObject({ kind: "text", cmid: 101, file: "/lesson.txt", text: "Photosynthesis turns light into chemical energy.\n" });
    expect(await fetchOne({ cmid: 104, file: "/sub/notes-b.txt" })).toMatchObject({ kind: "text", file: "/sub/notes-b.txt", text: "Notes B: the Calvin cycle fixes carbon.\n" });
    expect(skipped(await fetchOne({ cmid: 104 }))).toMatch(/file/);
    expect(filesOnDisk()).toEqual([]);
  });

  it("skips a text file that is not UTF-8", async () => {
    expect(skipped(await fetchOne({ cmid: 108 }))).toMatch(/UTF-8/);
  });

  it("skips an image, and what is not in the course", async () => {
    expect(skipped(await fetchOne({ cmid: 107 }))).toMatch(/image\/png/);
    expect(skipped(await fetchOne({ cmid: 999 }))).toMatch(/not in this course/);
    expect(skipped(await fetchOne({ cmid: 101, file: "/other.txt" }))).toMatch(/no file/);
    expect(filesOnDisk()).toEqual([]);
  });
});

describe("fetchItems: downloads", () => {
  it("puts the PDF in <downloads>/<site key>/4/ with the exact bytes and their sha256", async () => {
    const got = await fetchOne({ cmid: 106 });
    if (got.kind !== "download") throw new Error(`expected a download, got ${got.kind}`);
    expect(dirname(got.path)).toBe(courseDir());
    expect(got).toMatchObject({ cmid: 106, file: "/handout.pdf", title: "Handout", bytes: PDF.length, mimetype: "application/pdf", url: `${fake.url}/mod/resource/view.php?id=106` });
    expect(Buffer.from(readFileSync(got.path)).equals(Buffer.from(PDF))).toBe(true);
    expect(got.sha256).toBe(createHash("sha256").update(PDF).digest("hex"));
  });

  it("reuses the file of a second fetch, and gives a different file of the same name (2)", async () => {
    const first = await fetchOne({ cmid: 106 });
    const again = await fetchOne({ cmid: 106 });
    const other = await fetchOne({ cmid: 109 });
    if (first.kind !== "download" || again.kind !== "download" || other.kind !== "download") throw new Error("expected downloads");
    expect(again.path).toBe(first.path);
    expect(other.path).toBe(join(courseDir(), "handout (2).pdf"));
    expect(filesOnDisk()).toEqual(["handout (2).pdf", "handout.pdf"]);
  });
});

describe("fetchItems: caps", () => {
  it("skips the items over 20", async () => {
    const items = Array.from({ length: 21 }, () => ({ cmid: 103 }));
    const got = await fetchItems(client, 4, items, { downloadsDir: downloads, ...CAPS });
    expect(got).toHaveLength(21);
    expect(got.slice(0, 20).every((r) => r.kind === "text")).toBe(true);
    expect(skipped(got[20]!)).toMatch(/20 items/);
  });

  it("skips a text over the text cap, and the texts over the total", async () => {
    expect(skipped(await fetchOne({ cmid: 102 }, { maxTextChars: 10 }))).toMatch(/10 characters/);
    const got = await fetchItems(client, 4, [{ cmid: 102 }, { cmid: 103 }], { downloadsDir: downloads, ...CAPS, maxTotalChars: 30 });
    expect(got[0]!.kind).toBe("text");
    expect(skipped(got[1]!)).toMatch(/30 characters/);
  });

  it("skips a file over 50 MiB and leaves nothing on disk", async () => {
    const big = await startFakeMoodle({ token: TOKEN, pdfBytes: new Uint8Array(50 * MiB + 1) });
    try {
      const bigClient = new MoodleClient({ siteUrl: big.url, token: TOKEN });
      const [got] = await fetchItems(bigClient, 4, [{ cmid: 106 }], { downloadsDir: downloads, ...CAPS });
      expect(skipped(got!)).toMatch(/52428800 bytes/);
      const dir = join(downloads, siteKey(big.url), "4");
      expect(existsSync(dir) ? readdirSync(dir) : []).toEqual([]);
    } finally {
      await big.close();
    }
  });

  it("skips what goes over the total of one call and leaves no file", async () => {
    const got = await fetchItems(client, 4, [{ cmid: 101 }, { cmid: 106 }], { downloadsDir: downloads, ...CAPS, maxCallBytes: 4100 });
    expect(got[0]!.kind).toBe("text");
    expect(skipped(got[1]!)).toMatch(/4100 bytes for one call/);
    expect(filesOnDisk()).toEqual([]);
  });

  it("lets a token error through rather than skip every item", async () => {
    fake.setToken("revoked");
    await expect(fetchItems(client, 4, [{ cmid: 102 }], { downloadsDir: downloads, ...CAPS })).rejects.toMatchObject({ code: "token_invalid" });
  });
});
