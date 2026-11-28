// Short texts (found by the end-to-end check): prepare_sources refuses a source without a passage of DEFAULT_MIN_CHARS
// characters, so fetch_moodle_sources must not hand a short Page, Label or text file over as a ready source. The ready
// ones stay in sources, as they are; the short ones come back apart, each with its character count, and the guidance
// says to join the short texts of one course into one source (titles kept, the course address as url) or leave them out.
import { afterEach, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { DEFAULT_MIN_CHARS } from "@studium/lesson-session-host";
import { MoodleSiteStore, beginConnect, finishConnect, moodleStoreRoot } from "@studium/moodle-client";
import { type FakeMoodle, startFakeMoodle } from "@studium/moodle-client/fake-moodle";
import { hostFromEnvironment } from "./index.js";
import { buildMcpServer } from "./server.js";
import { moodleToolsContext } from "./moodle-tools.js";

type Json = Record<string, any>;
const dirs: string[] = [];
const fakes: FakeMoodle[] = [];
const closers: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
  for (const fake of fakes.splice(0)) await fake.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const tempDir = (prefix: string) => { const d = realpathSync(mkdtempSync(join(tmpdir(), prefix))); dirs.push(d); return d; };

const LONG = "Photosynthesis turns the energy of light into chemical energy. The light reactions split water and release " +
  "oxygen; the Calvin cycle then fixes carbon dioxide into sugars, using the ATP and NADPH the light reactions made. ";
/** The Page gets a text long enough for a passage; the Label and the Assignment keep their short ones. */
const longPage: typeof fetch = async (input, init) => {
  const res = await fetch(input, init);
  if (new URLSearchParams(String(init?.body ?? "")).get("wsfunction") !== "mod_page_get_pages_by_courses") return res;
  const data = await res.json() as { pages: Json[] };
  for (const page of data.pages) page["content"] = `<p>${LONG}</p>`;
  return new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } });
};

it("returns the short texts apart, counted, with the course address and how to join them", async () => {
  const token = randomBytes(16).toString("hex");
  const fake = await startFakeMoodle({ token });
  fakes.push(fake);
  const home = tempDir("moodle-short-home-");
  const start = await beginConnect(fake.url);
  await finishConnect(start, fake.tokenAddress(start.passport, "teacher"), new MoodleSiteStore(moodleStoreRoot(home)));
  const env = { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("moodle-short-bundles-"), STUDIUM_MOODLE_DOWNLOADS: tempDir("moodle-short-downloads-"), LITELLM_BASE_URL: "" };
  const { host } = hostFromEnvironment(env, home);
  const server = buildMcpServer(host, { moodle: { ...moodleToolsContext(env, home), fetch: longPage } });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: "moodle-short", version: "1" });
  await client.connect(clientT);
  closers.push(async () => { await client.close(); await server.close(); });
  const call = async (name: string, args: Json) => {
    const result = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: Array<{ text?: string }> };
    return { isError: result.isError === true, body: JSON.parse(result.content[0]!.text!) as Json };
  };

  const { tools } = await client.listTools();
  const description = tools.find((t) => t.name === "fetch_moodle_sources")!.description ?? "";
  expect(description).toContain(String(DEFAULT_MIN_CHARS));
  expect(description).not.toMatch(/pass sources to prepare_sources as they are\./i);

  const fetched = await call("fetch_moodle_sources", { course_id: 4, items: [{ cmid: 102 }, { cmid: 103 }, { cmid: 105 }] });
  expect(fetched.isError).toBe(false);
  const body = fetched.body;
  expect(body["min_chars"]).toBe(DEFAULT_MIN_CHARS);
  expect(body["course_url"]).toBe(`${fake.url}/course/view.php?id=4`);
  expect((body["sources"] as Json[]).map((s) => s["title"])).toEqual(["Course page"]);
  expect(body["source_chars"]).toEqual([(body["sources"] as Json[])[0]!["text"].length]);
  const short = body["short_texts"] as Json[];
  expect(short.map((s) => s["title"])).toEqual(["Label text: read chapter 2 before Monday.", "Essay"]);
  for (const s of short) {
    expect(Object.keys(s).sort()).toEqual(["chars", "text", "title", "url"]);
    expect(s["chars"]).toBe(s["text"].length);
    expect(s["chars"]).toBeLessThan(DEFAULT_MIN_CHARS);
  }
  expect(body["next_step"]).toMatch(/short_texts/);
  expect(body["next_step"]).toMatch(/course_url/);
  expect(body["next_step"]).toMatch(/join/i);
  expect(body["next_step"]).toMatch(/leave them out/i);

  // The ready sources pass as they are; a short text alone is what prepare_sources refuses.
  expect((await call("prepare_sources", { sources: body["sources"] })).isError).toBe(false);
  const alone = await call("prepare_sources", { sources: [{ title: short[0]!["title"], text: short[0]!["text"], url: short[0]!["url"] }] });
  expect(JSON.stringify(alone.body)).toContain(`at least ${DEFAULT_MIN_CHARS} characters`);
});
