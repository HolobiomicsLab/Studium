// packages/moodle-client/src/connect.reconnect.test.ts
//
// Review m6: connecting again through the plugin route, over a saved plugin-route key of the same site, revokes the
// old key first (best effort: a failure does not block the new connection, and the result says the old key may still
// be live). A saved key of lot 1's mobile route is not revoked: it is the person's Moodle app key too. The fake issues
// a new key per connection, as the plugin does; no test reads or prints a key.
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { beginConnect, finishConnect, finishPluginConnect } from "./connect.js";
import { getSiteInfo } from "./course.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";
import { MoodleSiteStore } from "./site-store.js";

let fake: FakeMoodle;
let home: string;
let store: MoodleSiteStore;
beforeEach(async () => {
  fake = await startFakeMoodle({ token: randomBytes(16).toString("hex"), plugin: {} });
  home = mkdtempSync(join(tmpdir(), "studium-moodle-reconnect-"));
  store = new MoodleSiteStore(join(home, "moodle"));
});
afterEach(async () => {
  await fake.close();
  rmSync(home, { recursive: true, force: true });
});

async function connectPlugin(opts: { fetch?: typeof fetch } = {}) {
  const start = await beginConnect(fake.url, undefined, { route: "auto" });
  if (start.route !== "plugin") throw new Error("expected the plugin route");
  return finishPluginConnect(start, store, { open: async (url) => { await fake.approveConnect(url, "teacher"); }, ...opts });
}
const revokes = (from: number) => fake.requests.slice(from).filter((r) => r.wsfunction === "local_studium_revoke_token").length;

describe("finishPluginConnect over a saved plugin-route key", () => {
  it("revokes the old key first, and says so; the new key works", async () => {
    const first = await connectPlugin();
    expect(first.previousKey).toBe("none");
    const old = store.open(fake.url)!.client;
    await getSiteInfo(old);
    const before = fake.requests.length;
    const second = await connectPlugin();
    expect(second.previousKey).toBe("revoked");
    expect(revokes(before)).toBe(1);
    await expect(getSiteInfo(old)).rejects.toMatchObject({ code: "token_invalid" });
    await expect(getSiteInfo(store.open(fake.url)!.client)).resolves.toMatchObject({ fullname: "Tessa Teacher" });
  });

  it("connects all the same when the revocation fails, and says the old key may still be live", async () => {
    await connectPlugin();
    const old = store.open(fake.url)!.client;
    const failing: typeof fetch = async (input, init) => {
      const body = typeof init?.body === "string" ? init.body : init?.body instanceof URLSearchParams ? init.body.toString() : "";
      if (body.includes("local_studium_revoke_token")) throw new TypeError("fetch failed");
      return fetch(input, init);
    };
    const second = await connectPlugin({ fetch: failing });
    expect(second.previousKey).toBe("not_revoked");
    expect(second.summary.route).toBe("plugin");
    await expect(getSiteInfo(old)).resolves.toMatchObject({ fullname: "Tessa Teacher" });
    await expect(getSiteInfo(store.open(fake.url)!.client)).resolves.toMatchObject({ fullname: "Tessa Teacher" });
  });

  it("does not revoke a saved key of the mobile route (the Moodle app's key)", async () => {
    const mobile = await beginConnect(fake.url);
    await finishConnect(mobile, fake.tokenAddress(mobile.passport, "teacher"), store);
    const before = fake.requests.length;
    const second = await connectPlugin();
    expect(second.previousKey).toBe("none");
    expect(revokes(before)).toBe(0);
  });
});
