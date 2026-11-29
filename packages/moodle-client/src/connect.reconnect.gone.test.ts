// packages/moodle-client/src/connect.reconnect.gone.test.ts
//
// Second review: a saved plugin-route key that Moodle already refuses (revoked, or expired) is "gone", not
// "not_revoked": there is nothing to revoke by hand. And when saving the new site file fails after the old key was
// revoked, the new key is revoked best effort so that no live key stays unsaved. No test reads or prints a key.
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { beginConnect, finishPluginConnect } from "./connect.js";
import { getSiteInfo } from "./course.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";
import { revokeToken } from "./plugin.js";
import { MoodleSiteStore } from "./site-store.js";

let fake: FakeMoodle;
let home: string;
let store: MoodleSiteStore;
beforeEach(async () => {
  fake = await startFakeMoodle({ token: randomBytes(16).toString("hex"), plugin: {} });
  home = mkdtempSync(join(tmpdir(), "studium-moodle-reconnect-gone-"));
  store = new MoodleSiteStore(join(home, "moodle"));
});
afterEach(async () => {
  await fake.close();
  rmSync(home, { recursive: true, force: true });
});

async function connectPlugin(into: MoodleSiteStore, opts: { fetch?: typeof fetch } = {}) {
  const start = await beginConnect(fake.url, undefined, { route: "auto" });
  if (start.route !== "plugin") throw new Error("expected the plugin route");
  return finishPluginConnect(start, into, { open: async (url) => { await fake.approveConnect(url, "teacher"); }, ...opts });
}
const bodyOf = (init?: RequestInit) => (typeof init?.body === "string" ? init.body : init?.body instanceof URLSearchParams ? init.body.toString() : "");

describe("the previous plugin-route key is already refused by Moodle", () => {
  it("says gone when it was revoked already", async () => {
    await connectPlugin(store);
    await revokeToken(store.open(fake.url)!.client);
    const second = await connectPlugin(store);
    expect(second.previousKey).toBe("gone");
    await expect(getSiteInfo(store.open(fake.url)!.client)).resolves.toMatchObject({ fullname: "Tessa Teacher" });
  });

  it("says gone when Moodle answers that the key has expired (invalidtimedtoken)", async () => {
    await connectPlugin(store);
    const expiring: typeof fetch = async (input, init) => {
      if (bodyOf(init).includes("local_studium_revoke_token")) {
        return new Response(JSON.stringify({ exception: "core\\exception\\moodle_exception", errorcode: "invalidtimedtoken", message: "Invalid token - token expired" }), { headers: { "content-type": "application/json" } });
      }
      return fetch(input, init);
    };
    expect((await connectPlugin(store, { fetch: expiring })).previousKey).toBe("gone");
  });
});

describe("saving the new site file fails after the old key was revoked", () => {
  it("revokes the new key best effort and rethrows", async () => {
    await connectPlugin(store);
    const seen: string[] = [];
    const spy: typeof fetch = async (input, init) => { seen.push(bodyOf(init)); return fetch(input, init); };
    const failing = new MoodleSiteStore(join(home, "moodle"));
    failing.save = () => { throw new Error("disk full"); };
    const before = fake.requests.length;
    await expect(connectPlugin(failing, { fetch: spy })).rejects.toThrow("disk full");
    const revokes = fake.requests.slice(before).filter((r) => r.wsfunction === "local_studium_revoke_token").length;
    expect(revokes).toBe(2); // the old key, then the new one that could not be saved
  });
});
