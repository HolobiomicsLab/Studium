// Trial report of 2026-11-29, point 7, over MCP: a Jupyter notebook is never read, whatever type Moodle declares for
// it: take null in list_moodle_course_content, skipped with a reason naming notebooks in fetch_moodle_sources.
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
  const home = tempDir("moodle-p7-home-");
  const start = await beginConnect(fake.url);
  await finishConnect(start, fake.tokenAddress(start.passport, "teacher"), new MoodleSiteStore(moodleStoreRoot(home)));
  const env = { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("moodle-p7-bundles-"), STUDIUM_MOODLE_DOWNLOADS: tempDir("moodle-p7-dl-"), LITELLM_BASE_URL: "" };
  const { host } = hostFromEnvironment(env, home);
  const ctx = moodleToolsContext(env, home);
  const server = buildMcpServer(host, { moodle: wrap === undefined ? ctx : { ...ctx, fetch: wrap(fetch) } });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: "moodle-p7", version: "1" });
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

it("lists every notebook with take: null and skips it at fetch with a reason that names notebooks", async () => {
  const t = await serve({ notebooks: true });
  try {
    const content = await t.call("list_moodle_course_content", { course_id: 4 });
    const modules = (content["sections"] as Json[]).flatMap((s) => s["modules"] as Json[]);
    expect(modules.find((m) => m["cmid"] === 114)!["files"]).toEqual([{ file: "/nb-text.ipynb", size: expect.any(Number), mimetype: "text/plain", take: null }]);
    expect(modules.find((m) => m["cmid"] === 115)!["files"]).toEqual([{ file: "/nb.ipynb", size: expect.any(Number), mimetype: "application/json", take: null }]);
    expect(t.description("list_moodle_course_content")).toMatch(/notebook/i);

    const fetched = await t.call("fetch_moodle_sources", { course_id: 4, items: [{ cmid: 114 }, { cmid: 115 }] });
    expect(fetched["sources"]).toEqual([]);
    expect(fetched["short_texts"]).toEqual([]);
    expect(fetched["downloads"]).toEqual([]);
    expect(fetched["skipped"]).toEqual([
      { cmid: 114, file: "/nb-text.ipynb", reason: expect.stringMatching(/Jupyter notebook.*export it as text or Markdown/) },
      { cmid: 115, file: "/nb.ipynb", reason: expect.stringMatching(/Jupyter notebook.*export it as text or Markdown/) },
    ]);
    expect(t.description("fetch_moodle_sources")).toMatch(/notebook/i);
  } finally { await t.close(); }
});
