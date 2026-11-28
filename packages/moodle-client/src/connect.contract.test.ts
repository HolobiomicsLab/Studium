// The connect page and the code exchange as local_studium really runs them (connect.php, classes/local/token.php):
// a refusal is a Moodle page answered HTTP 200 that echoes nothing received; the exchange takes a 32-hex code and a
// verifier of exactly 64 lowercase hexadecimal characters whose base64url sha256 is the challenge, and every failure
// is invalidcode. Studium's side sends exactly that.
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { beginConnect, finishPluginConnect } from "./connect.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";
import { MoodleSiteStore } from "./site-store.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

let fake: FakeMoodle;
let home: string;
const servers: Server[] = [];
beforeEach(async () => {
  fake = await startFakeMoodle({ token: randomBytes(16).toString("hex"), plugin: {} });
  home = mkdtempSync(join(tmpdir(), "studium-moodle-connect-contract-"));
});
afterEach(async () => {
  await fake.close();
  for (const s of servers.splice(0)) await new Promise<void>((resolve) => { s.closeAllConnections(); s.close(() => resolve()); });
  rmSync(home, { recursive: true, force: true });
});

const challengeOf = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");
function connectAddress(port: number, state: string, challenge: string): string {
  const u = new URL(`${fake.url}/local/studium/connect.php`);
  u.searchParams.set("port", String(port));
  u.searchParams.set("state", state);
  u.searchParams.set("challenge", challenge);
  return u.toString();
}
async function loopback(): Promise<{ port: number; seen: URL[] }> {
  const seen: URL[] = [];
  const server = createServer((req, res) => { seen.push(new URL(req.url ?? "/", "http://127.0.0.1")); res.end("ok"); });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { port: (server.address() as AddressInfo).port, seen };
}
async function exchange(args: Record<string, unknown>): Promise<Json> {
  const res = await fetch(`${fake.url}/lib/ajax/service-nologin.php?info=local_studium_exchange_code`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify([{ index: 0, methodname: "local_studium_exchange_code", args }]),
  });
  return ((await res.json()) as Json[])[0];
}

describe("the connect page refuses as a Moodle page does", () => {
  it("answers a bad request and a switched-off connection with HTTP 200 and a refusal that echoes nothing", async () => {
    const state = randomBytes(16).toString("hex");
    const challenge = challengeOf(randomBytes(32).toString("hex"));
    for (const [port, st, ch] of [[80, state, challenge], [5555, "nothex", challenge], [5555, state, "short"]] as const) {
      const res = await fetch(connectAddress(port, st, ch));
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain("This connection request is not valid");
      expect(html.includes(st) || html.includes(ch)).toBe(false);
    }
    fake.setPlugin({ connect: false });
    const off = await fetch(connectAddress(5555, state, challenge));
    expect(off.status).toBe(200);
    expect(await off.text()).toContain("Connecting Studium is switched off on this site.");
  });
});

describe("the exchange takes a verifier of 64 lowercase hexadecimal characters", () => {
  for (const verifier of ["V".repeat(64), "ab".repeat(32).toUpperCase(), "ab".repeat(31), "ab".repeat(33)]) {
    it(`refuses ${verifier.length} characters (${verifier.slice(0, 4)}…) even when its sha256 is the challenge, and the code is spent`, async () => {
      const lb = await loopback();
      await fake.approveConnect(connectAddress(lb.port, randomBytes(16).toString("hex"), challengeOf(verifier)), "teacher");
      const code = lb.seen[0]!.searchParams.get("code")!;
      expect(await exchange({ code, verifier })).toMatchObject({ error: true, exception: { errorcode: "invalidcode" } });
    });
  }

  it("Studium sends a 32-hex code and a 64-lowercase-hex verifier whose base64url sha256 is the challenge it opened", async () => {
    const start = await beginConnect(fake.url, undefined, { route: "auto" });
    if (start.route !== "plugin") throw new Error("expected the plugin route");
    let opened = "";
    let sent: Json = null;
    const spy = (async (input: string | URL | Request, init?: RequestInit) => {
      const body = String(init?.body ?? "");
      if (body.includes("local_studium_exchange_code")) sent = (JSON.parse(body) as Json[])[0].args;
      return fetch(input, init);
    }) as typeof fetch;
    await finishPluginConnect(start, new MoodleSiteStore(join(home, "moodle")), {
      open: async (url) => { opened = url; await fake.approveConnect(url, "teacher"); }, fetch: spy,
    });
    expect(Object.keys(sent).sort()).toEqual(["code", "verifier"]);
    expect(sent.code).toMatch(/^[0-9a-f]{32}$/);
    expect(sent.verifier).toMatch(/^[0-9a-f]{64}$/);
    expect(new URL(opened).searchParams.get("challenge")).toBe(challengeOf(sent.verifier));
  });
});
