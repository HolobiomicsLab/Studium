// Trial report of 2026-11-29, points 4 and 5, over MCP: list_moodle_course_content links a subsection's own section to
// the section holding it (parent_section, subsection_cmid) and the subsection module to its section (section_number), and
// gives names with their HTML entities decoded.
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

it("list_moodle_course_content links a subsection and its section, with decoded names", async () => {
  fake = await startFakeMoodle({ token: TOKEN, subsection: true });
  const home = tempDir("moodle-sub-home-");
  const start = await beginConnect(fake.url);
  await finishConnect(start, fake.tokenAddress(start.passport, "teacher"), new MoodleSiteStore(moodleStoreRoot(home)));
  const env = { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("moodle-sub-bundles-"), STUDIUM_MOODLE_DOWNLOADS: tempDir("moodle-sub-dl-"), LITELLM_BASE_URL: "" };
  const { host } = hostFromEnvironment(env, home);
  const server = buildMcpServer(host, { moodle: moodleToolsContext(env, home) });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: "moodle-sub", version: "1" });
  await client.connect(clientT);
  try {
    const result = await client.callTool({ name: "list_moodle_course_content", arguments: { course_id: 4 } }) as { content: Array<{ text: string }> };
    const body = JSON.parse(result.content[0]!.text) as Json;
    const own = body["sections"].find((s: Json) => s["number"] === 3);
    expect(own).toMatchObject({ name: "Lab A & B", parent_section: 1, subsection_cmid: 112 });
    const week = body["sections"].find((s: Json) => s["number"] === 1);
    expect(week).not.toHaveProperty("parent_section");
    expect(week["modules"].find((m: Json) => m["cmid"] === 112)).toMatchObject({ modname: "subsection", name: "Lab A & B", section_number: 3 });
    expect(week["modules"].find((m: Json) => m["cmid"] === 104)).not.toHaveProperty("section_number");
    const description = (await client.listTools()).tools.find((t) => t.name === "list_moodle_course_content")!.description!;
    expect(description).toContain("parent_section");
    expect(description).toContain("section_number");
  } finally { await client.close(); await server.close(); }
});
