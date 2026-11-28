import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MoodleClient } from "./client.js";
import { MoodleError } from "./errors.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";

const TOKEN = randomBytes(16).toString("hex");
const STUDENT = randomBytes(16).toString("hex");
let fake: FakeMoodle;
const others: FakeMoodle[] = [];
const seenErrors: unknown[] = [];

beforeEach(async () => {
  fake = await startFakeMoodle({ token: TOKEN, studentToken: STUDENT });
});
afterEach(async () => {
  await fake.close();
  for (const o of others.splice(0)) await o.close();
});

/** Never prints what it compares: a failure says only that the token was found. */
function holdsNoSecret(text: string): boolean {
  return !text.includes(TOKEN) && !text.includes(STUDENT) && !text.includes("token=");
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

function spyFetch(): { fetch: typeof fetch; calls: { url: string; init: RequestInit | undefined }[] } {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  return {
    calls,
    fetch: (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return fetch(input, init);
    }) as typeof fetch,
  };
}

const pluginfile = (rest: string) => `/webservice/pluginfile.php/${rest}`;

describe("MoodleClient.call", () => {
  it("POSTs with the token in the body and never in the address", async () => {
    const spy = spyFetch();
    const client = new MoodleClient({ siteUrl: fake.url, token: TOKEN, fetch: spy.fetch });
    const info = await client.call<{ username: string }>("core_webservice_get_site_info");
    expect(info.username).toBe("wsteacher");
    expect(spy.calls).toHaveLength(1);
    const call = spy.calls[0]!;
    expect(call.init?.method).toBe("POST");
    expect(call.init?.redirect).toBe("manual");
    expect(holdsNoSecret(call.url)).toBe(true);
    expect(String(call.init?.body).includes(`wstoken=${TOKEN}`)).toBe(true);
    expect(fake.requests).toEqual([{ path: "/webservice/rest/server.php", wsfunction: "core_webservice_get_site_info" }]);
  });

  it("encodes array parameters as Moodle reads them", async () => {
    const client = new MoodleClient({ siteUrl: fake.url, token: TOKEN });
    const pages = await client.call<{ pages: { coursemodule: number }[] }>("mod_page_get_pages_by_courses", { courseids: [4] });
    expect(pages.pages.map((p) => p.coursemodule).sort()).toEqual([102, 110]);
  });

  it("maps each Moodle errorcode to its code", async () => {
    const client = new MoodleClient({ siteUrl: fake.url, token: TOKEN });
    const student = new MoodleClient({ siteUrl: fake.url, token: STUDENT });
    expect((await failure(client.call("core_user_get_users"))).code).toBe("access_denied");
    expect((await failure(client.call("core_course_get_contents", { courseid: 999 }))).code).toBe("not_found");
    expect((await failure(student.call("core_course_get_course_module", { cmid: 110 }))).code).toBe("not_accessible");
    const other = await failure(client.call("core_enrol_get_users_courses"));
    expect(other.code).toBe("moodle_error");
    expect(other.moodleErrorcode).toBe("invalidparameter");
    fake.setToken("revoked");
    expect((await failure(client.call("core_webservice_get_site_info"))).code).toBe("token_invalid");
    fake.setToken("expired");
    expect((await failure(client.call("core_webservice_get_site_info"))).code).toBe("token_expired");
    expect((await failure(new MoodleClient({ siteUrl: fake.url, token: "0".repeat(32) }).call("core_webservice_get_site_info"))).code).toBe("token_expired");
    fake.setToken("valid");
    expect((await client.call<{ username: string }>("core_webservice_get_site_info")).username).toBe("wsteacher");
  });

  it("follows no redirect: a 303 is redirected and the other server gets nothing", async () => {
    const target = await startFakeMoodle({ token: TOKEN });
    others.push(target);
    const redirecting = await startFakeMoodle({ token: TOKEN, redirectRestTo: target.url });
    others.push(redirecting);
    const e = await failure(new MoodleClient({ siteUrl: redirecting.url, token: TOKEN }).call("core_webservice_get_site_info"));
    expect(e.code).toBe("redirected");
    expect(e.message).toContain(new URL(target.url).origin);
    expect(e.message).not.toContain("?");
    expect(target.requests).toEqual([]);
  });

  it("calls a non-JSON answer not_moodle", async () => {
    const e = await failure(new MoodleClient({ siteUrl: `${fake.url}/notmoodle`, token: TOKEN }).call("core_webservice_get_site_info"));
    expect(e.code).toBe("not_moodle");
  });

  it("calls a closed port unreachable", async () => {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    const e = await failure(new MoodleClient({ siteUrl: `http://127.0.0.1:${port}`, token: TOKEN }).call("core_webservice_get_site_info"));
    expect(e.code).toBe("unreachable");
  });

  it("gives up after its timeout", async () => {
    const never = ((_input: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      })) as typeof fetch;
    const e = await failure(new MoodleClient({ siteUrl: fake.url, token: TOKEN, fetch: never, timeoutMs: 30 }).call("core_webservice_get_site_info"));
    expect(e.code).toBe("timeout");
  });

  it("refuses a site address that breaks the rules", () => {
    expect(() => new MoodleClient({ siteUrl: "http://moodle.example.edu", token: TOKEN })).toThrow(MoodleError);
  });
});

describe("MoodleClient.download", () => {
  it("returns the exact bytes and the file's type, token in the body", async () => {
    const pdf = new Uint8Array(randomBytes(4096));
    const own = await startFakeMoodle({ token: TOKEN, pdfBytes: pdf });
    others.push(own);
    const spy = spyFetch();
    const client = new MoodleClient({ siteUrl: own.url, token: TOKEN, fetch: spy.fetch });
    const got = await client.download(`${own.url}${pluginfile("27/mod_resource/content/1/handout.pdf")}?forcedownload=1`, 1_000_000);
    expect(Buffer.from(got.bytes).equals(Buffer.from(pdf))).toBe(true);
    expect(got.mimetype).toBe("application/pdf");
    expect(spy.calls[0]!.init?.method).toBe("POST");
    expect(holdsNoSecret(spy.calls[0]!.url)).toBe(true);
  });

  it("refuses another origin and a path outside pluginfile before any request", async () => {
    const spy = spyFetch();
    const client = new MoodleClient({ siteUrl: fake.url, token: TOKEN, fetch: spy.fetch });
    expect((await failure(client.download(`http://127.0.0.2:1${pluginfile("23/mod_resource/content/1/lesson.txt")}`, 1000))).code).toBe("other_origin");
    expect((await failure(client.download(`https://elsewhere.example${pluginfile("23/x")}`, 1000))).code).toBe("other_origin");
    expect((await failure(client.download(`${fake.url}/webservice/rest/server.php`, 1000))).code).toBe("other_origin");
    expect((await failure(client.download(`${fake.url}/webservice/pluginfile.php/../rest/server.php`, 1000))).code).toBe("other_origin");
    expect((await failure(client.download("not an address", 1000))).code).toBe("other_origin");
    expect(spy.calls).toEqual([]);
    expect(fake.requests).toEqual([]);
  });

  it("reads a JSON error answered with HTTP 200 as an error", async () => {
    const student = new MoodleClient({ siteUrl: fake.url, token: STUDENT });
    expect((await failure(student.download(`${fake.url}${pluginfile("30/mod_page/content/1/index.html")}`, 1000))).code).toBe("not_accessible");
    fake.setToken("revoked");
    const client = new MoodleClient({ siteUrl: fake.url, token: TOKEN });
    expect((await failure(client.download(`${fake.url}${pluginfile("23/mod_resource/content/1/lesson.txt")}`, 1000))).code).toBe("token_invalid");
  });

  it("stops at maxBytes", async () => {
    const own = await startFakeMoodle({ token: TOKEN, pdfBytes: new Uint8Array(200_000) });
    others.push(own);
    const client = new MoodleClient({ siteUrl: own.url, token: TOKEN });
    const e = await failure(client.download(`${own.url}${pluginfile("27/mod_resource/content/1/handout.pdf")}`, 1000));
    expect(e.code).toBe("too_large");
  });
});

describe("the token stays inside the client", () => {
  it("is not in JSON.stringify, util.inspect, nor any error message or stack", async () => {
    const client = new MoodleClient({ siteUrl: fake.url, token: TOKEN });
    expect(JSON.parse(JSON.stringify(client))).toEqual({ siteUrl: fake.url });
    expect(holdsNoSecret(JSON.stringify(client))).toBe(true);
    expect(holdsNoSecret(inspect(client, { showHidden: true, depth: 5 }))).toBe(true);
    expect(holdsNoSecret(inspect({ client }, { showHidden: true, depth: 5 }))).toBe(true);
    expect(holdsNoSecret(String(client))).toBe(true);
    expect(seenErrors.length).toBeGreaterThan(10);
    for (const e of seenErrors) {
      const err = e as Error;
      expect(holdsNoSecret(`${err.message}\n${err.stack ?? ""}`)).toBe(true);
    }
  });
});
