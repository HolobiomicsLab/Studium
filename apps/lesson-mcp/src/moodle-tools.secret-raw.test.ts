// Spec F2 again, on the paths the first secret test does not take (review finding 9): an answer body that breaks with
// the token in its error message, a file-system error whose message holds it, a value thrown that is not an Error
// (failure() must not throw on it), and a file address on another host (not only another port). No tool result
// carries the token; the token is compared, never printed.
import { afterEach, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { MoodleSiteStore, beginConnect, finishConnect, moodleStoreRoot } from "@studium/moodle-client";
import { type FakeMoodle, startFakeMoodle } from "@studium/moodle-client/fake-moodle";
import { hostFromEnvironment } from "./index.js";
import { buildMcpServer } from "./server.js";
import { type MoodleToolsContext, moodleToolsContext } from "./moodle-tools.js";

type Json = Record<string, any>;
const TOKEN = randomBytes(16).toString("hex");
const dirs: string[] = [];
const fakes: FakeMoodle[] = [];
afterEach(async () => {
  for (const fake of fakes.splice(0)) await fake.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const tempDir = (prefix: string) => { const d = realpathSync(mkdtempSync(join(tmpdir(), prefix))); dirs.push(d); return d; };

/** A body that breaks after its first bytes, with the token in the error message. */
const breakingBody = (type: string) => new Response(new ReadableStream<Uint8Array>({
  start(controller) {
    controller.enqueue(new TextEncoder().encode(type === "application/json" ? "[" : "Pho"));
    setTimeout(() => controller.error(new Error(`ECONNRESET while reading wstoken=${TOKEN}`)), 5);
  },
}), { status: 200, headers: { "Content-Type": type } });

type Mode = "normal" | "broken_rest" | "broken_file" | "other_host";

it("no tool result carries the token on raw errors, thrown non-errors and another host", async () => {
  const fake = await startFakeMoodle({ token: TOKEN });
  fakes.push(fake);
  const home = tempDir("moodle-raw-home-");
  const start = await beginConnect(fake.url);
  await finishConnect(start, fake.tokenAddress(start.passport, "teacher"), new MoodleSiteStore(moodleStoreRoot(home)));

  let mode: Mode = "normal";
  const elsewhere: string[] = [];
  const tools: typeof fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (new URL(url).hostname !== "127.0.0.1") { elsewhere.push(new URL(url).origin); throw new Error("no request off loopback"); }
    const body = new URLSearchParams(String(init?.body ?? ""));
    if (mode === "broken_rest" && body.get("wsfunction") === "core_enrol_get_users_courses") return breakingBody("application/json");
    if (mode === "broken_file" && url.endsWith("/lesson.txt")) return breakingBody("text/plain");
    const res = await fetch(input, init);
    if (mode === "other_host" && body.get("wsfunction") === "core_course_get_contents") {
      const sections = await res.json() as Json[];
      for (const file of sections.flatMap((s) => s["modules"] as Json[]).flatMap((m) => (m["contents"] ?? []) as Json[])) {
        file["fileurl"] = `https://files.example.org/webservice/pluginfile.php/23/x.txt?token=${TOKEN}`;
      }
      return new Response(JSON.stringify(sections), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return res;
  };

  // Downloads under a path that holds the token, below a regular file: every write there fails with ENOTDIR.
  const blocker = join(tempDir("moodle-raw-downloads-"), "not-a-folder");
  writeFileSync(blocker, "");
  const env = { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("moodle-raw-bundles-"), STUDIUM_MOODLE_DOWNLOADS: join(blocker, TOKEN), LITELLM_BASE_URL: "" };
  const base = moodleToolsContext(env, home);
  const contexts: Record<string, MoodleToolsContext> = {
    ok: { ...base, fetch: tools },
    fsError: { ...base, fetch: tools, downloadsRoot: () => { throw Object.assign(new Error(`EACCES: permission denied, mkdir '/x/${TOKEN}'`), { code: "EACCES" }); } },
    notAnError: { ...base, fetch: tools, store: () => { throw `no store for ${TOKEN}`; } },
    nullThrown: { ...base, fetch: tools, store: () => { throw null; } },
  };

  const results: Array<{ step: string; text: string; body: Json; isError: boolean }> = [];
  const { host } = hostFromEnvironment(env, home);
  const serve = async (ctx: MoodleToolsContext) => {
    const server = buildMcpServer(host, { moodle: ctx });
    const [clientT, serverT] = InMemoryTransport.createLinkedPair();
    await server.connect(serverT);
    const client = new Client({ name: "moodle-raw", version: "1" });
    await client.connect(clientT);
    return { client, close: async () => { await client.close(); await server.close(); } };
  };
  const run = async (ctx: string, step: string, name: string, args: Json = {}) => {
    const t = await serve(contexts[ctx]!);
    try {
      const result = await t.client.callTool({ name, arguments: args }) as { isError?: boolean; content: Array<{ text?: string }> };
      const text = JSON.stringify(result);
      let body: Json = {};
      try { body = JSON.parse(result.content[0]!.text!) as Json; } catch { body = { unparsed: true }; }
      results.push({ step, text, body, isError: result.isError === true });
      return body;
    } finally { await t.close(); }
  };

  mode = "broken_rest";
  await run("ok", "rest body breaks", "list_moodle_courses");
  mode = "broken_file";
  const brokenFile = await run("ok", "file body breaks", "fetch_moodle_sources", { course_id: 4, items: [{ cmid: 101 }, { cmid: 103 }] });
  mode = "normal";
  const fsSkip = await run("ok", "fs error on the file", "fetch_moodle_sources", { course_id: 4, items: [{ cmid: 106 }, { cmid: 103 }] });
  await run("fsError", "fs error, raw", "fetch_moodle_sources", { course_id: 4, items: [{ cmid: 106 }] });
  await run("notAnError", "a string thrown", "moodle_status");
  await run("nullThrown", "null thrown", "list_moodle_courses");
  mode = "other_host";
  const otherHost = await run("ok", "other host", "fetch_moodle_sources", { course_id: 4, items: [{ cmid: 101 }] });

  const byStep = Object.fromEntries(results.map((r) => [r.step, r.body]));
  expect(byStep["rest body breaks"]).toMatchObject({ code: "unreachable" });
  expect(brokenFile["skipped"]).toEqual([expect.objectContaining({ cmid: 101 })]);
  expect([...brokenFile["sources"], ...brokenFile["short_texts"]]).toHaveLength(1);
  expect(fsSkip["skipped"]).toEqual([expect.objectContaining({ cmid: 106, reason: expect.stringContaining("could not be saved") })]);
  expect(byStep["fs error, raw"]).toMatchObject({ code: "failed", error: expect.stringContaining("EACCES") });
  expect(byStep["a string thrown"]).toMatchObject({ code: "failed" });
  expect(byStep["null thrown"]).toMatchObject({ code: "failed" });
  expect(otherHost["skipped"]).toEqual([expect.objectContaining({ cmid: 101, reason: expect.stringContaining("downloaded only from") })]);
  expect(elsewhere).toEqual([]);
  expect(results.every((r) => r.isError === (r.body["code"] !== undefined))).toBe(true);

  const needles = [TOKEN, TOKEN.toUpperCase(), Buffer.from(TOKEN).toString("base64"), "token="];
  const found = results.flatMap((r) => needles.filter((n) => r.text.includes(n)).map((n) => `the result of "${r.step}" holds needle #${needles.indexOf(n)}`));
  expect(found).toEqual([]);
});
