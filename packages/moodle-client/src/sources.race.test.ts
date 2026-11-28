// Two writers racing on one file name (review finding 7): another fetch (another MCP server, the VS Code host and a
// terminal) may create the file between the check and the write. existsSync is made to miss that file, as it would in
// that window: the file found there is never overwritten; the same bytes are reused, other bytes get a numbered name.
import { randomBytes } from "node:crypto";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const missed = new Set<string>();
vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return { ...actual, existsSync: (path: fs.PathLike) => (missed.has(String(path)) ? false : actual.existsSync(path)) };
});

const { MoodleClient } = await import("./client.js");
const { startFakeMoodle } = await import("./fake-moodle.js");
const { siteKey } = await import("./site-url.js");
const { fetchItems } = await import("./sources.js");

const TOKEN = randomBytes(16).toString("hex");
const PDF = new Uint8Array(randomBytes(2048));
const CAPS = { maxItems: 20, maxTextChars: 200_000, maxTotalChars: 200_000, maxFileBytes: 1 << 20, maxCallBytes: 1 << 21 };
let fake: Awaited<ReturnType<typeof startFakeMoodle>>;
let downloads: string;
beforeEach(async () => {
  fake = await startFakeMoodle({ token: TOKEN, pdfBytes: PDF });
  downloads = fs.mkdtempSync(join(tmpdir(), "studium-moodle-race-"));
});
afterEach(async () => {
  missed.clear();
  await fake.close();
  fs.rmSync(downloads, { recursive: true, force: true });
});

function placedByAnother(bytes: Uint8Array): string {
  const dir = join(downloads, siteKey(fake.url), "4");
  fs.mkdirSync(dir, { recursive: true });
  const path = join(dir, "handout.pdf");
  fs.writeFileSync(path, bytes);
  missed.add(path);
  return path;
}

describe("placeFile under a race", () => {
  it("does not overwrite a different file created in the meantime", async () => {
    const theirs = new Uint8Array(randomBytes(100));
    const path = placedByAnother(theirs);
    const [got] = await fetchItems(new MoodleClient({ siteUrl: fake.url, token: TOKEN }), 4, [{ cmid: 106 }], { downloadsDir: downloads, ...CAPS });
    expect(Buffer.from(fs.readFileSync(path)).equals(Buffer.from(theirs))).toBe(true);
    expect(got).toMatchObject({ kind: "download", path: join(downloads, siteKey(fake.url), "4", "handout (2).pdf") });
    expect(fs.readdirSync(join(downloads, siteKey(fake.url), "4")).sort()).toEqual(["handout (2).pdf", "handout.pdf"]);
  });

  it("reuses the same bytes created in the meantime", async () => {
    const path = placedByAnother(PDF);
    const [got] = await fetchItems(new MoodleClient({ siteUrl: fake.url, token: TOKEN }), 4, [{ cmid: 106 }], { downloadsDir: downloads, ...CAPS });
    expect(got).toMatchObject({ kind: "download", path });
    expect(fs.readdirSync(join(downloads, siteKey(fake.url), "4"))).toEqual(["handout.pdf"]);
  });
});
