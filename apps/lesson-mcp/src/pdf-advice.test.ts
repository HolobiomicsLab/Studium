// Trial report of 2026-11-29, point 12, first step: where a PDF reaches the assistant (a Moodle download) or is refused
// (prepare_sources), Studium names a command to extract its text, what to do without it, and the clean-up slides need.
import { afterEach, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { MoodleSiteStore, beginConnect, finishConnect, moodleStoreRoot } from "@studium/moodle-client";
import { type FakeMoodle, startFakeMoodle } from "@studium/moodle-client/fake-moodle";
import { registerAuthoringTools } from "./authoring-tools.js";
import { hostFromEnvironment } from "./index.js";
import { buildMcpServer } from "./server.js";
import { moodleToolsContext } from "./moodle-tools.js";

type Json = Record<string, any>;
const TOKEN = randomBytes(16).toString("hex");
const dirs: string[] = [];
let fake: FakeMoodle | undefined;
afterEach(async () => { await fake?.close(); fake = undefined; for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const tempDir = (prefix: string) => { const d = realpathSync(mkdtempSync(join(tmpdir(), prefix))); dirs.push(d); return d; };

const expectAdvice = (text: string) => {
  expect(text).toContain("pdftotext -layout");
  expect(text).toMatch(/poppler/);
  expect(text).toMatch(/export the text/);
  expect(text).toMatch(/footers/);
  expect(text).toMatch(/before prepare_sources/);
};

async function connect<T>(server: McpServer, run: (client: Client) => Promise<T>): Promise<T> {
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: "pdf-advice", version: "1" });
  await client.connect(clientT);
  try { return await run(client); } finally { await client.close(); await server.close(); }
}

it("fetch_moodle_sources gives the PDF command, the fallback and the slide clean-up when it downloads a PDF, and only then", async () => {
  fake = await startFakeMoodle({ token: TOKEN });
  const home = tempDir("moodle-pdf-home-");
  const start = await beginConnect(fake.url);
  await finishConnect(start, fake.tokenAddress(start.passport, "teacher"), new MoodleSiteStore(moodleStoreRoot(home)));
  const env = { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("moodle-pdf-bundles-"), STUDIUM_MOODLE_DOWNLOADS: tempDir("moodle-pdf-dl-"), LITELLM_BASE_URL: "" };
  const { host } = hostFromEnvironment(env, home);
  await connect(buildMcpServer(host, { moodle: moodleToolsContext(env, home) }), async (client) => {
    const fetchItems = async (items: Json[]) => {
      const result = await client.callTool({ name: "fetch_moodle_sources", arguments: { course_id: 4, items } }) as { content: Array<{ text: string }> };
      return JSON.parse(result.content[0]!.text) as Json;
    };
    expectAdvice((await fetchItems([{ cmid: 106 }]))["next_step"]);
    expect((await fetchItems([{ cmid: 102 }]))["next_step"]).not.toContain("pdftotext");
  });
});

it("prepare_sources gives the same advice in the hint of a refused PDF", async () => {
  const folder = tempDir("pdf-advice-learner-");
  const library = tempDir("pdf-advice-library-");
  const pdf = join(folder, "slides.pdf");
  writeFileSync(pdf, "%PDF-1.7\n");
  const server = new McpServer({ name: "pdf-advice", version: "0" });
  registerAuthoringTools(server, { libraryRoot: () => library, onLessonWritten: () => {}, judge: () => false, sourceFiles: () => ({ base: folder, refusedRoots: [] }) });
  await connect(server, async (client) => {
    const result = await client.callTool({ name: "prepare_sources", arguments: { sources: [{ path: pdf }] } }) as { content: Array<{ text: string }>; isError?: boolean };
    expect(result.isError).toBe(true);
    const body = JSON.parse(result.content[0]!.text) as Json;
    expect(body["errors"][0]).toMatchObject({ path: "sources.0.path", message: "is a PDF, not text" });
    expectAdvice(body["errors"][0]["hint"]);
  });
});
