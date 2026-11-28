// Spec N1: with no Moodle site connected, studium-mcp makes no network call. The server main builds runs over an empty
// STUDIUM_HOME; every Moodle tool is called (moodle_status with check) while net.Socket.prototype.connect, the global
// fetch and the fetch given to the tools are watched. The second test shows that the same watch sees the socket a
// connected site opens, so the first one cannot pass for want of seeing.
import { afterEach, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import dgram from "node:dgram";
import dns from "node:dns";
import net from "node:net";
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
const dirs: string[] = [];
const fakes: FakeMoodle[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const fake of fakes.splice(0)) await fake.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const tempDir = (prefix: string) => { const d = realpathSync(mkdtempSync(join(tmpdir(), prefix))); dirs.push(d); return d; };

async function serve(home: string, injected: typeof fetch) {
  const env = { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("moodle-net-bundles-"), STUDIUM_MOODLE_DOWNLOADS: tempDir("moodle-net-downloads-"), LITELLM_BASE_URL: "" };
  const { host } = hostFromEnvironment(env, home);
  const server = buildMcpServer(host, { moodle: { ...moodleToolsContext(env, home), fetch: injected } });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: "moodle-network", version: "1" });
  await client.connect(clientT);
  const call = async (name: string, args: Json = {}) => {
    const result = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: Array<{ text?: string }> };
    return { isError: result.isError === true, body: JSON.parse(result.content[0]!.text!) as Json };
  };
  return { call, close: async () => { await client.close(); await server.close(); } };
}

/** Name lookups and UDP sockets, which net.Socket.prototype.connect does not see. */
function watchDnsAndUdp() {
  return [
    vi.spyOn(dns, "lookup"), vi.spyOn(dns, "resolve"), vi.spyOn(dns.promises, "lookup"), vi.spyOn(dns.promises, "resolve"),
    vi.spyOn(dgram, "createSocket"), vi.spyOn(dgram.Socket.prototype, "send"), vi.spyOn(dgram.Socket.prototype, "bind"),
  ];
}

it("with no site connected, nothing opens a socket", async () => {
  const home = tempDir("moodle-net-home-");
  const sockets = vi.spyOn(net.Socket.prototype, "connect");
  const lookupsAndUdp = watchDnsAndUdp();
  const globalFetch = vi.spyOn(globalThis, "fetch");
  const injected = vi.fn<typeof fetch>(async () => { throw new Error("no request was expected"); });
  const t = await serve(home, injected);
  try {
    const info = await t.call("get_server_info");
    expect(info.isError).toBe(false);
    expect(info.body["tools"]).toEqual(expect.arrayContaining(["fetch_moodle_sources", "list_moodle_course_content", "list_moodle_courses", "moodle_status"]));
    const status = await t.call("moodle_status", { check: true });
    expect(status).toMatchObject({ isError: false, body: { sites: [], connect_hint: expect.stringContaining("studium-mcp moodle connect") } });
    for (const [name, args] of [
      ["list_moodle_courses", {}],
      ["list_moodle_courses", { site: "http://127.0.0.1:8080" }],
      ["list_moodle_course_content", { course_id: 4 }],
      ["fetch_moodle_sources", { course_id: 4, items: [{ cmid: 101 }] }],
      ["fetch_moodle_sources", { site: "https://moodle.example.edu", course_id: 4, items: [{ cmid: 101 }] }],
    ] as const) {
      expect(await t.call(name, args), name).toMatchObject({ isError: true, body: { code: "no_site" } });
    }
  } finally { await t.close(); }
  expect(sockets).not.toHaveBeenCalled();
  for (const spy of lookupsAndUdp) expect(spy).not.toHaveBeenCalled();
  expect(globalFetch).not.toHaveBeenCalled();
  expect(injected).not.toHaveBeenCalled();
  // Listing the sites created nothing either.
  expect(existsSync(join(home, "moodle"))).toBe(false);
});

it("the same watch sees the socket a connected site opens", async () => {
  const sockets = vi.spyOn(net.Socket.prototype, "connect");
  const globalFetch = vi.spyOn(globalThis, "fetch");
  const token = randomBytes(16).toString("hex");
  const fake = await startFakeMoodle({ token });
  fakes.push(fake);
  const home = tempDir("moodle-net-home-");
  const start = await beginConnect(fake.url);
  await finishConnect(start, fake.tokenAddress(start.passport, "teacher"), new MoodleSiteStore(moodleStoreRoot(home)));
  // Node's fetch opened its socket through net.Socket.prototype.connect: the watch sees it.
  expect(sockets).toHaveBeenCalled();
  globalFetch.mockClear();
  const injected = vi.fn<typeof fetch>((input, init) => fetch(input, init));
  const t = await serve(home, injected);
  try {
    expect(await t.call("moodle_status", { check: true })).toMatchObject({ isError: false, body: { sites: [{ working: true }] } });
  } finally { await t.close(); }
  expect(injected).toHaveBeenCalledTimes(1);
  expect(globalFetch).toHaveBeenCalledTimes(1);
});

it("the dns and dgram watch sees a lookup and a UDP socket", async () => {
  const [lookup, , lookupP, , createSocket, , bind] = watchDnsAndUdp();
  // An address literal: answered without asking any server.
  await new Promise<void>((resolve) => dns.lookup("127.0.0.1", () => resolve()));
  await dns.promises.lookup("127.0.0.1");
  const udp = dgram.createSocket("udp4");
  await new Promise<void>((resolve) => udp.bind(0, "127.0.0.1", () => resolve()));
  udp.close();
  expect(lookup).toHaveBeenCalled();
  expect(lookupP).toHaveBeenCalled();
  expect(createSocket).toHaveBeenCalled();
  expect(bind).toHaveBeenCalled();
});
