// A failure that concerns one item only skips that item, with its reason, and keeps the others (review finding 3):
// a time-out or a reset during its download, an HTTP 403 or 500 on that file, a redirect, a file-system error on its
// name. Only a failure of the connection as a whole (a token Moodle refuses, a site unreachable before any item) stops
// the call.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MoodleClient } from "./client.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";
import { siteKey } from "./site-url.js";
import { type FetchedItem, fetchItems } from "./sources.js";

const TOKEN = randomBytes(16).toString("hex");
const MiB = 1024 * 1024;
const CAPS = { maxItems: 20, maxTextChars: 200_000, maxTotalChars: 200_000, maxFileBytes: 50 * MiB, maxCallBytes: 100 * MiB };
let fake: FakeMoodle;
let downloads: string;
beforeEach(async () => {
  fake = await startFakeMoodle({ token: TOKEN });
  downloads = mkdtempSync(join(tmpdir(), "studium-moodle-failures-"));
});
afterEach(async () => {
  await fake.close();
  rmSync(downloads, { recursive: true, force: true });
});

type Breakage = "403" | "500" | "reset" | "stall" | "redirect";
/** The fake, except that the download of lesson.txt (cmid 101) breaks in the given way. */
function breaking(how: Breakage): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.endsWith("/lesson.txt")) return fetch(input, init);
    if (how === "403" || how === "500") return new Response("<html>refused</html>", { status: Number(how), headers: { "Content-Type": "text/html" } });
    if (how === "redirect") return new Response(null, { status: 303, headers: { Location: "https://elsewhere.example/login" } });
    const signal = init?.signal ?? undefined;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("Photo"));
        if (how === "reset") setTimeout(() => controller.error(new TypeError("terminated")), 5);
        else signal?.addEventListener("abort", () => controller.error(signal.reason));
      },
    });
    return new Response(body, { status: 200, headers: { "Content-Type": "text/plain" } });
  }) as typeof fetch;
}

const kinds = (got: FetchedItem[]) => got.map((r) => `${r.cmid}:${r.kind}`);
const ITEMS = [{ cmid: 101 }, { cmid: 106 }, { cmid: 103 }];

describe("fetchItems: a failure of one item", () => {
  it.each(["403", "500", "reset", "stall", "redirect"] as const)("%s on one file skips that file and keeps the others", async (how) => {
    const client = new MoodleClient({ siteUrl: fake.url, token: TOKEN, fetch: breaking(how), downloadTimeoutMs: 200 });
    const got = await fetchItems(client, 4, ITEMS, { downloadsDir: downloads, ...CAPS });
    expect(kinds(got)).toEqual(["101:skipped", "106:download", "103:text"]);
    const reason = got[0]!.kind === "skipped" ? got[0]!.reason : "";
    expect(reason).toContain(new URL(fake.url).origin);
    expect(reason.includes(TOKEN)).toBe(false);
  });

  it("a file-system error on one file's name skips that file, with its code and without the raw message", async () => {
    const client = new MoodleClient({ siteUrl: fake.url, token: TOKEN });
    // A folder where the file would go: the write of handout.pdf fails, the other items do not.
    const courseDir = join(downloads, siteKey(fake.url), "4");
    mkdirSync(join(courseDir, "handout.pdf"), { recursive: true });
    const got = await fetchItems(client, 4, [{ cmid: 106 }, { cmid: 103 }], { downloadsDir: downloads, ...CAPS });
    expect(kinds(got)).toEqual(["106:skipped", "103:text"]);
    const reason = got[0]!.kind === "skipped" ? got[0]!.reason : "";
    expect(reason).toMatch(/could not be saved/);
    expect(reason).toMatch(/\(E[A-Z]+\)/);
    expect(reason).not.toContain(downloads);
    expect(readdirSync(courseDir).filter((n) => !n.startsWith("handout.pdf"))).toEqual([]);
  });
});

describe("fetchItems: a failure of the connection as a whole", () => {
  it("an unreachable site stops the call before any item", async () => {
    const client = new MoodleClient({ siteUrl: fake.url, token: TOKEN });
    await fake.close();
    await expect(fetchItems(client, 4, ITEMS, { downloadsDir: downloads, ...CAPS })).rejects.toMatchObject({ code: "unreachable" });
    fake = await startFakeMoodle({ token: TOKEN });
    expect(existsSync(join(downloads, siteKey(client.siteUrl)))).toBe(false);
  });

  it("an expired token on a later item stops the call", async () => {
    let calls = 0;
    const expiring = (async (input: string | URL | Request, init?: RequestInit) => {
      calls += 1;
      if (calls > 1) fake.setToken("expired");
      return fetch(input, init);
    }) as typeof fetch;
    const client = new MoodleClient({ siteUrl: fake.url, token: TOKEN, fetch: expiring });
    await expect(fetchItems(client, 4, ITEMS, { downloadsDir: downloads, ...CAPS })).rejects.toMatchObject({ code: "token_expired" });
  });
});
