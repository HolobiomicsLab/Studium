// MoodleClient.uploadDraft (lot 2): one POST multipart to <site>/webservice/upload.php, the token a field of the body,
// never in the address; no redirect followed; Moodle's JSON errors keep their code; the token appears nowhere.
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MoodleClient } from "./client.js";
import { MoodleError } from "./errors.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";

const TOKEN = randomBytes(16).toString("hex");
const PLUGIN = randomBytes(16).toString("hex");
let fake: FakeMoodle;
const seenErrors: unknown[] = [];

beforeEach(async () => {
  fake = await startFakeMoodle({ token: TOKEN, plugin: {}, pluginToken: PLUGIN });
});
afterEach(async () => {
  await fake.close();
});

function holdsNoSecret(text: string): boolean {
  return !text.includes(TOKEN) && !text.includes(PLUGIN) && !text.includes("token=");
}

async function failure(p: Promise<unknown>): Promise<MoodleError> {
  try {
    await p;
  } catch (e) {
    seenErrors.push(e);
    if (e instanceof MoodleError) return e;
    throw new Error("not a MoodleError");
  }
  throw new Error("expected a failure");
}

describe("MoodleClient.uploadDraft", () => {
  it("POSTs multipart with the token as a field, none in the address, and returns the draft item id", async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const spy = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return fetch(input, init);
    }) as typeof fetch;
    const bytes = new Uint8Array(randomBytes(4096));
    const client = new MoodleClient({ siteUrl: fake.url, token: PLUGIN, fetch: spy });
    const draft = await client.uploadDraft(bytes, "photosynthesis.studium.zip");
    expect(draft.itemId).toBeGreaterThan(0);
    expect(draft.filename).toBe("photosynthesis.studium.zip");
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.url).toBe(`${fake.url}/webservice/upload.php`);
    expect(call.init?.method).toBe("POST");
    expect(call.init?.redirect).toBe("manual");
    expect(call.init?.body).toBeInstanceOf(FormData);
    const form = call.init!.body as FormData;
    expect(form.get("token") === PLUGIN).toBe(true);
    expect(form.get("filearea")).toBe("draft");
    expect(form.get("itemid")).toBe("0");
    expect(holdsNoSecret(call.url)).toBe(true);
    expect(fake.requests.at(-1)).toEqual({ path: "/webservice/upload.php" });
  });

  it("is refused by the fake when the token is in the address", async () => {
    const res = await fetch(`${fake.url}/webservice/upload.php?token=${PLUGIN}`, { method: "POST", body: new FormData() });
    expect(res.status).toBe(400);
  });

  it("follows no redirect: a 303 is redirected and nothing else is sent", async () => {
    let hits = 0;
    const server = createServer((_req, res) => {
      hits += 1;
      res.writeHead(303, { Location: "http://127.0.0.2:9/elsewhere?x=1" });
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const port = (server.address() as AddressInfo).port;
      const e = await failure(new MoodleClient({ siteUrl: `http://127.0.0.1:${port}`, token: PLUGIN }).uploadDraft(new Uint8Array(8), "a.studium.zip"));
      expect(e.code).toBe("redirected");
      expect(hits).toBe(1);
    } finally {
      await new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()); });
    }
  });

  it("maps a JSON error to its code", async () => {
    fake.setToken("revoked");
    expect((await failure(new MoodleClient({ siteUrl: fake.url, token: PLUGIN }).uploadDraft(new Uint8Array(8), "a.studium.zip"))).code).toBe("token_invalid");
  });

  it("calls an answer that is not one file record not_moodle", async () => {
    const e = await failure(new MoodleClient({ siteUrl: `${fake.url}/notmoodle`, token: PLUGIN }).uploadDraft(new Uint8Array(8), "a.studium.zip"));
    expect(e.code).toBe("not_moodle");
  });

  it("keeps the token out of JSON.stringify, inspect, and every error message and stack", async () => {
    const client = new MoodleClient({ siteUrl: fake.url, token: PLUGIN });
    expect(holdsNoSecret(JSON.stringify(client))).toBe(true);
    expect(holdsNoSecret(inspect(client, { showHidden: true, depth: 5 }))).toBe(true);
    expect(seenErrors.length).toBeGreaterThanOrEqual(3);
    for (const e of seenErrors) {
      const err = e as Error;
      expect(holdsNoSecret(`${err.message}\n${err.stack ?? ""}`)).toBe(true);
    }
  });
});
