// Trial report of 2026-11-29, point 7, over MCP: a Jupyter notebook is judged by its extension, whatever type Moodle
// declares for it. Owner's decision of 2026-11-29, « notebook oui »: it is read: take "text" in
// list_moodle_course_content, and in fetch_moodle_sources the text of its cells, outputs and images left out, with a note.
import { afterEach, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { MoodleSiteStore, NOTEBOOK_NOTE, beginConnect, finishConnect, moodleStoreRoot } from "@studium/moodle-client";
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

/** The fake's notebook as text: under the 200 characters prepare_sources needs, so it comes back in short_texts. */
const NOTEBOOK_TEXT = "# Photosynthesis\nLight into chemical energy.\n\n```\nplot()\n```";

it("lists every notebook with take: text and reads it at fetch, outputs and images left out", async () => {
  const t = await serve({ notebooks: true });
  try {
    const content = await t.call("list_moodle_course_content", { course_id: 4 });
    const modules = (content["sections"] as Json[]).flatMap((s) => s["modules"] as Json[]);
    expect(modules.find((m) => m["cmid"] === 114)!["files"]).toEqual([{ file: "/nb-text.ipynb", size: expect.any(Number), mimetype: "text/plain", take: "text" }]);
    expect(modules.find((m) => m["cmid"] === 115)!["files"]).toEqual([{ file: "/nb.ipynb", size: expect.any(Number), mimetype: "application/json", take: "text" }]);
    expect(t.description("list_moodle_course_content")).toMatch(/notebook/i);

    const fetched = await t.call("fetch_moodle_sources", { course_id: 4, items: [{ cmid: 114 }, { cmid: 115 }] });
    expect(fetched["sources"]).toEqual([]);
    expect(fetched["short_texts"]).toEqual([
      { title: "nb-text.ipynb", text: NOTEBOOK_TEXT, url: `${t.fake.url}/mod/resource/view.php?id=114`, chars: NOTEBOOK_TEXT.length, note: NOTEBOOK_NOTE },
      { title: "nb.ipynb", text: NOTEBOOK_TEXT, url: `${t.fake.url}/mod/resource/view.php?id=115`, chars: NOTEBOOK_TEXT.length, note: NOTEBOOK_NOTE },
    ]);
    expect(fetched["downloads"]).toEqual([]);
    expect(fetched["skipped"]).toEqual([]);
    expect(fetched["next_step"]).toMatch(/notebook.*outputs and images/i);
    const all = JSON.stringify(fetched);
    for (const absent of ["iVBORw0KGgo", "base64", "image/png", "STREAM-OUTPUT", "42 photons"]) expect(all, absent).not.toContain(absent);
    expect(t.description("fetch_moodle_sources")).toMatch(/notebook/i);
    expect(t.description("fetch_moodle_sources")).toMatch(/without (its|their) outputs/i);
    expect(t.description("list_moodle_course_content")).toMatch(/without (its|their) outputs/i);
  } finally { await t.close(); }
});

it("skips a notebook with nothing to read and one that is not JSON, each with its reason", async () => {
  const t = await serve({ notebooks: true });
  try {
    const fetched = await t.call("fetch_moodle_sources", { course_id: 4, items: [{ cmid: 116 }, { cmid: 117 }] });
    expect(fetched["short_texts"]).toEqual([]);
    expect(fetched["skipped"]).toEqual([
      { cmid: 116, file: "/empty.ipynb", reason: expect.stringMatching(/no text or code/) },
      { cmid: 117, file: "/broken.ipynb", reason: expect.stringMatching(/not valid JSON/) },
    ]);
    expect(fetched["next_step"]).not.toMatch(/outputs and images/);
  } finally { await t.close(); }
});
