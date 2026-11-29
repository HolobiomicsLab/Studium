// Trial report of 2026-11-29, point 8: list_moodle_course_content did not repeat whether the course itself is hidden
// from students, which core_course_get_contents does not return. It now gives course_visible, read from
// core_enrol_get_users_courses (one request more), and leaves it out when the course is not in that list. With the same
// request, fetch_moodle_sources flags every source taken from a hidden course (hidden: true and the sentence of
// point 9), which it could not before.
import { afterEach, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { MoodleSiteStore, beginConnect, finishConnect, moodleStoreRoot } from "@studium/moodle-client";
import { type FakeMoodle, type FakeMoodleOptions, startFakeMoodle } from "@studium/moodle-client/fake-moodle";
import { hostFromEnvironment } from "./index.js";
import { buildMcpServer } from "./server.js";
import { moodleToolsContext } from "./moodle-tools.js";

type Json = Record<string, any>;
const TOKEN = randomBytes(16).toString("hex");
const dirs: string[] = [];
let fake: FakeMoodle | undefined;
afterEach(async () => { await fake?.close(); fake = undefined; for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const tempDir = (p: string) => { const d = realpathSync(mkdtempSync(join(tmpdir(), p))); dirs.push(d); return d; };

/** A server on a fake Moodle the teacher connected; call(name, args) gives the parsed body, description(name) the tool's. */
async function serve(options: Omit<FakeMoodleOptions, "token"> = {}, wrap?: (f: typeof fetch) => typeof fetch) {
  fake = await startFakeMoodle({ token: TOKEN, ...options });
  const home = tempDir("moodle-p8-home-");
  const start = await beginConnect(fake.url);
  await finishConnect(start, fake.tokenAddress(start.passport, "teacher"), new MoodleSiteStore(moodleStoreRoot(home)));
  const env = { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("moodle-p8-bundles-"), STUDIUM_MOODLE_DOWNLOADS: tempDir("moodle-p8-dl-"), LITELLM_BASE_URL: "" };
  const { host } = hostFromEnvironment(env, home);
  const ctx = moodleToolsContext(env, home);
  const server = buildMcpServer(host, { moodle: wrap === undefined ? ctx : { ...ctx, fetch: wrap(fetch) } });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: "moodle-p8", version: "1" });
  await client.connect(clientT);
  const tools = (await client.listTools()).tools;
  return {
    fake,
    call: async (name: string, args: Json = {}): Promise<Json> => {
      const result = await client.callTool({ name, arguments: args }) as { content: Array<{ text: string }> };
      return JSON.parse(result.content[0]!.text) as Json;
    },
    description: (name: string) => tools.find((t) => t.name === name)!.description!,
    close: async () => { await client.close(); await server.close(); },
  };
}

const enrolled = (courses: Json[]) => (f: typeof fetch): typeof fetch => async (input, init) => {
  const fn = new URLSearchParams(String(init?.body ?? "")).get("wsfunction");
  if (fn === "core_enrol_get_users_courses") return new Response(JSON.stringify(courses), { status: 200, headers: { "Content-Type": "application/json" } });
  return f(input, init);
};

it("gives course_visible: true for a visible course and false for a hidden one, in one request more", async () => {
  let t = await serve();
  try {
    const before = t.fake.requests.length;
    const body = await t.call("list_moodle_course_content", { course_id: 4 });
    expect(body["course_visible"]).toBe(true);
    expect(t.fake.requests.slice(before).map((r) => r.wsfunction)).toEqual(["core_course_get_contents", "core_enrol_get_users_courses"]);
    expect(t.description("list_moodle_course_content")).toContain("course_visible");
  } finally { await t.close(); }
  await fake!.close(); fake = undefined;
  t = await serve({ courseHidden: true });
  try {
    expect((await t.call("list_moodle_course_content", { course_id: 4 }))["course_visible"]).toBe(false);
    expect((await t.call("list_moodle_course_content", { course_id: 4, section: 1 }))["course_visible"]).toBe(false);
  } finally { await t.close(); }
});

it("leaves course_visible out when the course is not in the person's list, rather than guess", async () => {
  const t = await serve({}, enrolled([]));
  try {
    const body = await t.call("list_moodle_course_content", { course_id: 4 });
    expect(body["sections"]).not.toHaveLength(0);
    expect(body).not.toHaveProperty("course_visible");
  } finally { await t.close(); }
});

it("flags every source taken from a hidden course, and asks to tell the teacher", async () => {
  const t = await serve({ courseHidden: true });
  try {
    const body = await t.call("fetch_moodle_sources", { course_id: 4, items: [{ cmid: 102 }, { cmid: 106 }] });
    expect(body["short_texts"]).toEqual([expect.objectContaining({ title: "Course page", hidden: true })]);
    expect(body["downloads"]).toEqual([expect.objectContaining({ title: "Handout", hidden: true })]);
    expect(body["next_step"]).toMatch(/hidden: true/);
    expect(body["next_step"]).toMatch(/students do not see/);
    expect(t.description("fetch_moodle_sources")).toMatch(/course hidden/);
  } finally { await t.close(); }
});

it("flags nothing when the course is visible or not in the person's list", async () => {
  for (const wrap of [undefined, enrolled([])]) {
    const t = await serve({}, wrap);
    try {
      const body = await t.call("fetch_moodle_sources", { course_id: 4, items: [{ cmid: 102 }] });
      expect(JSON.stringify(body)).not.toContain("hidden");
    } finally { await t.close(); await fake?.close(); fake = undefined; }
  }
});
