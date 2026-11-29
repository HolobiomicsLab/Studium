// Trial report of 2026-11-29, point 9, over MCP: fetch_moodle_sources takes an item Moodle hides from students and says
// so: hidden: true on that source, short text or download, and a sentence in next_step asking the assistant to tell the
// teacher. Nothing is refused.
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
const dirs: string[] = [];
let fake: FakeMoodle | undefined;
afterEach(async () => { await fake?.close(); fake = undefined; for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const tempDir = (prefix: string) => { const d = realpathSync(mkdtempSync(join(tmpdir(), prefix))); dirs.push(d); return d; };

async function fetchAs(items: Json[]): Promise<{ body: Json; description: string }> {
  fake = await startFakeMoodle({ token: TOKEN, hiddenPdf: true });
  const home = tempDir("moodle-p9-home-");
  const start = await beginConnect(fake.url);
  await finishConnect(start, fake.tokenAddress(start.passport, "teacher"), new MoodleSiteStore(moodleStoreRoot(home)));
  const env = { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("moodle-p9-bundles-"), STUDIUM_MOODLE_DOWNLOADS: tempDir("moodle-p9-dl-"), LITELLM_BASE_URL: "" };
  const { host } = hostFromEnvironment(env, home);
  const server = buildMcpServer(host, { moodle: moodleToolsContext(env, home) });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: "moodle-hidden", version: "1" });
  await client.connect(clientT);
  try {
    const result = await client.callTool({ name: "fetch_moodle_sources", arguments: { course_id: 4, items } }) as { content: Array<{ text: string }> };
    const description = (await client.listTools()).tools.find((t) => t.name === "fetch_moodle_sources")!.description!;
    return { body: JSON.parse(result.content[0]!.text) as Json, description };
  } finally { await client.close(); await server.close(); }
}

it("flags a hidden Page, an item of a hidden section and a hidden PDF, and asks to tell the teacher", async () => {
  const { body, description } = await fetchAs([{ cmid: 102 }, { cmid: 110 }, { cmid: 111 }, { cmid: 113 }, { cmid: 106 }]);
  const short = body["short_texts"] as Json[];
  expect(short.find((s) => s["title"] === "Course page")).not.toHaveProperty("hidden");
  expect(short.find((s) => s["title"] === "Hidden page")).toMatchObject({ hidden: true });
  expect(short.find((s) => s["title"] === "Teacher notes")).toMatchObject({ hidden: true });
  const downloads = body["downloads"] as Json[];
  expect(downloads.find((d) => d["title"] === "Hidden handout")).toMatchObject({ hidden: true });
  expect(downloads.find((d) => d["title"] === "Handout")).not.toHaveProperty("hidden");
  expect(body["next_step"]).toMatch(/hidden: true/);
  expect(body["next_step"]).toMatch(/students do not see/);
  expect(body["next_step"]).toMatch(/teacher/);
  expect(description).toContain("hidden");
});

it("says nothing of hidden items when none was taken", async () => {
  const { body } = await fetchAs([{ cmid: 102 }, { cmid: 106 }]);
  expect(JSON.stringify(body)).not.toContain("hidden");
});
