// Spec N1 for publish_lesson_to_moodle (plan 2026-11-28-connecteur-moodle-lots2-3, task S4), as
// moodle-tools.network.test.ts does for the read tools: with no Moodle site connected, the tool (with and without
// preview) answers no_site, and nothing opens a socket, looks up a name or sends UDP. The watch itself is shown to see
// sockets and lookups in moodle-tools.network.test.ts.
import { afterEach, expect, it, vi } from "vitest";
import { existsSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import dgram from "node:dgram";
import dns from "node:dns";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { hostFromEnvironment } from "./index.js";
import { buildMcpServer } from "./server.js";
import { moodleToolsContext } from "./moodle-tools.js";
import { writeLessonFile } from "./test-lesson-zip.js";

type Json = Record<string, any>;
const dirs: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const tempDir = (prefix: string) => { const d = realpathSync(mkdtempSync(join(tmpdir(), prefix))); dirs.push(d); return d; };

it("with no site connected, publish_lesson_to_moodle answers no_site and nothing opens a socket", async () => {
  const home = tempDir("publish-net-home-");
  const file = writeLessonFile(tempDir("publish-net-file-"));
  const sockets = vi.spyOn(net.Socket.prototype, "connect");
  const watched = [
    vi.spyOn(dns, "lookup"), vi.spyOn(dns, "resolve"), vi.spyOn(dns.promises, "lookup"), vi.spyOn(dns.promises, "resolve"),
    vi.spyOn(dgram, "createSocket"), vi.spyOn(dgram.Socket.prototype, "send"), vi.spyOn(dgram.Socket.prototype, "bind"),
  ];
  const globalFetch = vi.spyOn(globalThis, "fetch");
  const injected = vi.fn<typeof fetch>(async () => { throw new Error("no request was expected"); });
  const env = { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("publish-net-bundles-"), STUDIUM_MOODLE_DOWNLOADS: tempDir("publish-net-downloads-"), LITELLM_BASE_URL: "" };
  const { host } = hostFromEnvironment(env, home);
  const server = buildMcpServer(host, { moodle: { ...moodleToolsContext(env, home), fetch: injected } });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: "publish-network", version: "1" });
  await client.connect(clientT);
  try {
    for (const args of [
      { course_id: 4, section: 1, lesson_file: file.path },
      { course_id: 4, section: 1, lesson_file: file.path, preview: true },
      { site: "https://moodle.example.edu", course_id: 4, section: 1, lesson_file: file.path },
      { site: "http://127.0.0.1:8080", course_id: 4, section: 1, lesson_file: file.path, preview: true, replace_cmid: 200 },
    ] as Json[]) {
      const result = await client.callTool({ name: "publish_lesson_to_moodle", arguments: args }) as { isError?: boolean; content: Array<{ text?: string }> };
      expect(result.isError, JSON.stringify(args)).toBe(true);
      expect(JSON.parse(result.content[0]!.text!)).toMatchObject({ code: "no_site" });
    }
  } finally {
    await client.close();
    await server.close();
  }
  expect(sockets).not.toHaveBeenCalled();
  for (const spy of watched) expect(spy).not.toHaveBeenCalled();
  expect(globalFetch).not.toHaveBeenCalled();
  expect(injected).not.toHaveBeenCalled();
  expect(existsSync(join(home, "moodle"))).toBe(false);
});

it("with no site connected, publish_quiz_to_moodle answers no_site and nothing opens a socket", async () => {
  const home = tempDir("quiz-net-home-");
  const file = writeLessonFile(tempDir("quiz-net-file-"));
  const sockets = vi.spyOn(net.Socket.prototype, "connect");
  const watched = [
    vi.spyOn(dns, "lookup"), vi.spyOn(dns, "resolve"), vi.spyOn(dns.promises, "lookup"), vi.spyOn(dns.promises, "resolve"),
    vi.spyOn(dgram, "createSocket"), vi.spyOn(dgram.Socket.prototype, "send"), vi.spyOn(dgram.Socket.prototype, "bind"),
  ];
  const globalFetch = vi.spyOn(globalThis, "fetch");
  const injected = vi.fn<typeof fetch>(async () => { throw new Error("no request was expected"); });
  const env = { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("quiz-net-bundles-"), STUDIUM_MOODLE_DOWNLOADS: tempDir("quiz-net-downloads-"), LITELLM_BASE_URL: "" };
  const { host } = hostFromEnvironment(env, home);
  const server = buildMcpServer(host, { moodle: { ...moodleToolsContext(env, home), fetch: injected } });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: "quiz-network", version: "1" });
  await client.connect(clientT);
  try {
    for (const args of [
      { course_id: 4, section: 1, lesson_file: file.path },
      { course_id: 4, section: 1, lesson_file: file.path, preview: true },
      { site: "https://moodle.example.edu", course_id: 4, section: 1, lesson_file: file.path },
      { site: "http://127.0.0.1:8080", course_id: 4, section: 1, lesson_file: file.path, preview: true, name: "A quiz" },
    ] as Json[]) {
      const result = await client.callTool({ name: "publish_quiz_to_moodle", arguments: args }) as { isError?: boolean; content: Array<{ text?: string }> };
      expect(result.isError, JSON.stringify(args)).toBe(true);
      expect(JSON.parse(result.content[0]!.text!)).toMatchObject({ code: "no_site" });
    }
  } finally {
    await client.close();
    await server.close();
  }
  expect(sockets).not.toHaveBeenCalled();
  for (const spy of watched) expect(spy).not.toHaveBeenCalled();
  expect(globalFetch).not.toHaveBeenCalled();
  expect(injected).not.toHaveBeenCalled();
  expect(existsSync(join(home, "moodle"))).toBe(false);
});
