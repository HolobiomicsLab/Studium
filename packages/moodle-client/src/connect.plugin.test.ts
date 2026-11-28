// The plugin route of the connect flow (lot 2, amendment A1): beginConnect with {route: "auto"} chooses the plugin
// when the site has it with connections on; finishPluginConnect listens on the loopback, opens the connect page with
// a state and a challenge, takes the one-time code back, exchanges it with the verifier and saves the key of the
// plugin's service. A failure saves nothing; no key reaches the loopback or the opened address.
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { beginConnect, finishPluginConnect, type PluginStart } from "./connect.js";
import { MoodleError } from "./errors.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";
import { MoodleSiteStore } from "./site-store.js";

const TOKEN = randomBytes(16).toString("hex");
const PLUGIN = randomBytes(16).toString("hex");
let fake: FakeMoodle;
let home: string;
let store: MoodleSiteStore;
const others: FakeMoodle[] = [];

beforeEach(async () => {
  fake = await startFakeMoodle({ token: TOKEN, plugin: {}, pluginToken: PLUGIN });
  home = mkdtempSync(join(tmpdir(), "studium-moodle-plugin-connect-"));
  store = new MoodleSiteStore(join(home, "moodle"));
});
afterEach(async () => {
  await fake.close();
  for (const o of others.splice(0)) await o.close();
  rmSync(home, { recursive: true, force: true });
});

const holdsNoSecret = (text: string) => !text.includes(PLUGIN) && !text.includes(TOKEN);

async function pluginStart(f: FakeMoodle = fake): Promise<PluginStart> {
  const start = await beginConnect(f.url, undefined, { route: "auto" });
  if (start.route !== "plugin") throw new Error("expected the plugin route");
  return start;
}

async function failure(p: Promise<unknown>): Promise<unknown> {
  return p.then(() => { throw new Error("expected a failure"); }, (e: unknown) => e);
}

describe("beginConnect with the plugin", () => {
  it("chooses the plugin route, with a 32-hex state and its short code", async () => {
    const start = await pluginStart();
    expect(start.siteUrl).toBe(fake.url);
    expect(start.state).toMatch(/^[0-9a-f]{32}$/);
    expect(start.code).toBe(`${start.state.slice(0, 4)}-${start.state.slice(4, 8)}`.toUpperCase());
    expect(start.plugin).toMatchObject({ connectEnabled: true, connectUrl: `${fake.url}/local/studium/connect.php` });
  });

  it("keeps lot 1's start with {route: 'mobile'} and with no option", async () => {
    const forced = await beginConnect(fake.url, undefined, { route: "mobile" });
    expect(forced.route).toBe("mobile");
    expect(forced.passport).toMatch(/^[0-9a-f]{32}$/);
    const plain = await beginConnect(fake.url);
    expect(plain.route).toBe("mobile");
    expect(fake.requests.filter((r) => r.wsfunction === "local_studium_get_public_info")).toHaveLength(0);
  });

  it("takes the plugin route even when the mobile service is off", async () => {
    const off = await startFakeMoodle({ token: TOKEN, plugin: {}, mobileService: false });
    others.push(off);
    expect((await beginConnect(off.url, undefined, { route: "auto" })).route).toBe("plugin");
  });

  it("falls back to the mobile route when the plugin's connection is off, or there is no plugin", async () => {
    fake.setPlugin({ connect: false });
    expect((await beginConnect(fake.url, undefined, { route: "auto" })).route).toBe("mobile");
    const plain = await startFakeMoodle({ token: TOKEN });
    others.push(plain);
    expect((await beginConnect(plain.url, undefined, { route: "auto" })).route).toBe("mobile");
  });
});

describe("finishPluginConnect", () => {
  it("saves the key of the plugin's service with route plugin, and no key passes the loopback or the address", async () => {
    const start = await pluginStart();
    const openedUrls: string[] = [];
    const { summary, file } = await finishPluginConnect(start, store, {
      open: async (url) => { openedUrls.push(url); await fake.approveConnect(url, "teacher"); },
    });
    expect(summary).toMatchObject({ siteUrl: fake.url, fullname: "Tessa Teacher", route: "plugin", plugin: true, missingFunctions: [] });
    const saved = JSON.parse(readFileSync(file, "utf8")) as { route: string; service: string; token: string };
    expect(saved.route).toBe("plugin");
    expect(saved.service).toBe("local_studium");
    expect(saved.token === PLUGIN).toBe(true);
    expect(openedUrls).toHaveLength(1);
    const opened = new URL(openedUrls[0]!);
    expect(`${opened.origin}${opened.pathname}`).toBe(`${fake.url}/local/studium/connect.php`);
    expect(opened.searchParams.get("state")).toBe(start.state);
    expect(opened.searchParams.get("challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Number(opened.searchParams.get("port"))).toBeGreaterThan(1023);
    expect([...opened.searchParams.keys()].sort()).toEqual(["challenge", "port", "state"]);
    expect(holdsNoSecret(openedUrls.join(" ") + fake.callbacks.join(" ") + JSON.stringify(summary))).toBe(true);
  });

  it("saves nothing when the key does not open the plugin's functions", async () => {
    const start = await pluginStart();
    const strip = (async (input: string | URL | Request, init?: RequestInit) => {
      const res = await fetch(input, init);
      if (!String(init?.body ?? "").includes("core_webservice_get_site_info")) return res;
      const info = (await res.json()) as { functions: { name: string }[] };
      info.functions = info.functions.filter((f) => !f.name.startsWith("local_studium_"));
      return new Response(JSON.stringify(info), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as typeof fetch;
    const e = await failure(finishPluginConnect(start, store, { open: (url) => fake.approveConnect(url, "teacher").then(() => undefined), fetch: strip }));
    expect(e).toBeInstanceOf(MoodleError);
    expect((e as MoodleError).code).toBe("access_denied");
    expect(holdsNoSecret(`${(e as Error).message}${(e as Error).stack ?? ""}`)).toBe(true);
    expect(store.list()).toEqual([]);
  });

  it("saves nothing when the code has expired before the exchange", async () => {
    const start = await pluginStart();
    const e = await failure(finishPluginConnect(start, store, { open: async (url) => { await fake.approveConnect(url, "teacher"); fake.expireConnectCodes(); } }));
    expect(e).toMatchObject({ code: "moodle_error", moodleErrorcode: "invalidcode" });
    expect(store.list()).toEqual([]);
  });

  it("times out when no callback comes, saving nothing", async () => {
    const start = await pluginStart();
    const e = await failure(finishPluginConnect(start, store, { open: () => undefined, timeoutMs: 50 }));
    expect(e).toMatchObject({ code: "timeout" });
    expect(store.list()).toEqual([]);
  });

  it("ignores a callback with another state, then times out", async () => {
    const start = await pluginStart();
    const e = await failure(finishPluginConnect(start, store, { open: (url) => fake.approveConnect(url, "teacher", { state: "0".repeat(32) }).then(() => undefined), timeoutMs: 300 }));
    expect(e).toMatchObject({ code: "timeout" });
    expect(store.list()).toEqual([]);
  });

  it("stops on abort, saving nothing", async () => {
    const start = await pluginStart();
    const controller = new AbortController();
    const e = await failure(finishPluginConnect(start, store, { open: () => controller.abort(), signal: controller.signal }));
    expect((e as { name?: string }).name).toBe("AbortError");
    expect(store.list()).toEqual([]);
  });
});
