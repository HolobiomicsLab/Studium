// Trial report of 2026-11-29, point 2: a teacher looked in list_moodle_courses for a course hosted on another Moodle
// site of the same university and did not find it, with nothing to say why. The result and the description now say
// that only the connected site's courses are listed and that a course on another site needs its own connection.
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
  const home = tempDir("moodle-p2-home-");
  const start = await beginConnect(fake.url);
  await finishConnect(start, fake.tokenAddress(start.passport, "teacher"), new MoodleSiteStore(moodleStoreRoot(home)));
  const env = { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("moodle-p2-bundles-"), STUDIUM_MOODLE_DOWNLOADS: tempDir("moodle-p2-dl-"), LITELLM_BASE_URL: "" };
  const { host } = hostFromEnvironment(env, home);
  const ctx = moodleToolsContext(env, home);
  const server = buildMcpServer(host, { moodle: wrap === undefined ? ctx : { ...ctx, fetch: wrap(fetch) } });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: "moodle-p2", version: "1" });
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

it("says, in its result and its description, that only the connected site's courses are listed", async () => {
  const t = await serve();
  try {
    const body = await t.call("list_moodle_courses");
    expect(body["courses"]).toHaveLength(1);
    expect(body["note"]).toMatch(/only the courses of this connected site/i);
    expect(body["note"]).toMatch(/another Moodle site/);
    expect(body["note"]).toMatch(/its own connection/);
    const description = t.description("list_moodle_courses");
    expect(description).toMatch(/only the courses of the connected site/i);
    expect(description).toMatch(/another Moodle site/);
    expect(description).toMatch(/its own connection/);
    expect(description).toContain("note");
  } finally { await t.close(); }
});
