// Trial report of 2026-11-29, points 6 and 11: list_moodle_course_content gave every section's summary whole (4511
// characters for one section of a local Moodle 5.1.9), each time a course was listed. It now gives summary_text cut at
// about 200 characters on a word boundary, marked with « … », and summary_chars, the full length; section: <number>
// lists that section alone with its whole summary.
import { afterEach, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { MoodleSiteStore, beginConnect, finishConnect, moodleStoreRoot } from "@studium/moodle-client";
import { type FakeMoodle, startFakeMoodle } from "@studium/moodle-client/fake-moodle";
import { hostFromEnvironment } from "./index.js";
import { buildMcpServer } from "./server.js";
import { moodleToolsContext } from "./moodle-tools.js";

type Json = Record<string, any>;
const TOKEN = randomBytes(16).toString("hex");
const SENTENCE = "Join the weekly meeting on the usual link, read the two chapters beforehand and bring your questions. ";
const LONG_TEXT = SENTENCE.repeat(12).trim();
const dirs: string[] = [];
let fake: FakeMoodle | undefined;
afterEach(async () => { await fake?.close(); fake = undefined; for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const tempDir = (prefix: string) => { const d = realpathSync(mkdtempSync(join(tmpdir(), prefix))); dirs.push(d); return d; };

async function withTools(run: (call: (name: string, args: Json) => Promise<{ isError: boolean; body: Json }>, description: string) => Promise<void>) {
  fake = await startFakeMoodle({ token: TOKEN, weekSummary: `<p>${LONG_TEXT}</p>` });
  const home = tempDir("moodle-sum-home-");
  const start = await beginConnect(fake.url);
  await finishConnect(start, fake.tokenAddress(start.passport, "teacher"), new MoodleSiteStore(moodleStoreRoot(home)));
  const env = { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("moodle-sum-bundles-"), STUDIUM_MOODLE_DOWNLOADS: tempDir("moodle-sum-dl-"), LITELLM_BASE_URL: "" };
  const { host } = hostFromEnvironment(env, home);
  const server = buildMcpServer(host, { moodle: moodleToolsContext(env, home) });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: "moodle-sum", version: "1" });
  await client.connect(clientT);
  try {
    const call = async (name: string, args: Json) => {
      const result = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: Array<{ text: string }> };
      return { isError: result.isError === true, body: JSON.parse(result.content[0]!.text) as Json };
    };
    await run(call, (await client.listTools()).tools.find((t) => t.name === "list_moodle_course_content")!.description!);
  } finally { await client.close(); await server.close(); }
}

it("cuts a long section summary at about 200 characters on a word boundary, marks the cut and gives the full length", async () => {
  await withTools(async (call, description) => {
    const { body } = await call("list_moodle_course_content", { course_id: 4 });
    const week = (body["sections"] as Json[]).find((s) => s["number"] === 1)!;
    const text = week["summary_text"] as string;
    expect(week["summary_chars"]).toBe(LONG_TEXT.length);
    expect(text.length).toBeLessThanOrEqual(201);
    expect(text.length).toBeGreaterThan(100);
    expect(text.endsWith("…")).toBe(true);
    const kept = text.slice(0, -1);
    expect(LONG_TEXT.startsWith(kept)).toBe(true);
    expect(LONG_TEXT[kept.length]).toMatch(/\s/);
    const general = (body["sections"] as Json[]).find((s) => s["number"] === 0)!;
    expect(general).toMatchObject({ summary_text: "Welcome to the course.", summary_chars: 22 });
    expect(description).toContain("summary_chars");
    expect(description).toContain("section");
  });
});

it("lists one section alone with its whole summary when asked for it by number", async () => {
  await withTools(async (call) => {
    const { body } = await call("list_moodle_course_content", { course_id: 4, section: 1 });
    expect((body["sections"] as Json[]).map((s) => s["number"])).toEqual([1]);
    expect(body["sections"][0]).toMatchObject({ summary_text: LONG_TEXT, summary_chars: LONG_TEXT.length });
    expect(body["sections"][0]["modules"].length).toBeGreaterThan(0);
    const missing = await call("list_moodle_course_content", { course_id: 4, section: 99 });
    expect(missing.isError).toBe(true);
    expect(missing.body).toMatchObject({ code: "section_not_found" });
  });
});
