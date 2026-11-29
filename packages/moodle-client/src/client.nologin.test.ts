// service-nologin.php as Moodle 5.3.1 really answers it (checked with curl on two sites by the lead): a known function
// answers an array of one {error, data | exception}; an UNKNOWN function answers HTTP 200 with a bare object, not an
// array (external_api.php:191 calls external_function_info before its try). A site without the plugin answers
// local_studium_get_public_info that way, so the plugin probe must read it as "no plugin", not as "not Moodle".
import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { callNoLogin, getPublicConfig } from "./client.js";
import { beginConnect } from "./connect.js";
import { MoodleError } from "./errors.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";
import { getPluginPublicInfo } from "./plugin.js";

/** The exact body Moodle 5.3.1 answers for an unknown function through service-nologin.php. */
const UNKNOWN_FUNCTION = {
  error: "Can't find data record in database.", errorcode: "invalidrecordunknown", stacktrace: null, debuginfo: null, reproductionlink: null,
};

const fakes: FakeMoodle[] = [];
afterEach(async () => {
  for (const f of fakes.splice(0)) await f.close();
});
async function fakeWith(opts: Parameters<typeof startFakeMoodle>[0]): Promise<FakeMoodle> {
  const f = await startFakeMoodle(opts);
  fakes.push(f);
  return f;
}
const TOKEN = randomBytes(16).toString("hex");

const answering = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })) as unknown as typeof fetch;

async function failure(p: Promise<unknown>): Promise<MoodleError> {
  return p.then(() => { throw new Error("expected a failure"); }, (e: unknown) => {
    if (e instanceof MoodleError) return e;
    throw e;
  });
}

describe("callNoLogin and the bare object of an unknown function", () => {
  it("reads the bare object Moodle answers for an unknown function as a refusal with its errorcode", async () => {
    expect(await callNoLogin("https://moodle.example", "local_studium_get_public_info", {}, answering(UNKNOWN_FUNCTION)))
      .toEqual({ ok: false, errorcode: "invalidrecordunknown" });
  });

  it("still calls not_moodle a bare object without a string errorcode, and other shapes", async () => {
    for (const body of [{ error: "x" }, { errorcode: 12 }, {}, [], "text", null, [{ data: 1 }]]) {
      expect((await failure(callNoLogin("https://moodle.example", "f", {}, answering(body)))).code).toBe("not_moodle");
    }
  });

  it("keeps the array shape of a known function", async () => {
    expect(await callNoLogin("https://moodle.example", "f", {}, answering([{ error: false, data: { a: 1 } }]))).toEqual({ ok: true, data: { a: 1 } });
    expect(await callNoLogin("https://moodle.example", "f", {}, answering([{ error: true, exception: { errorcode: "invalidcode" } }])))
      .toEqual({ ok: false, errorcode: "invalidcode" });
  });

  it("getPluginPublicInfo answers null on a site that answers the real shape", async () => {
    expect(await getPluginPublicInfo("https://moodle.example", answering(UNKNOWN_FUNCTION))).toBeNull();
  });

  it("getPublicConfig is unchanged: a site without tool_mobile is still not_moodle", async () => {
    const e = await failure(getPublicConfig("https://moodle.example", answering(UNKNOWN_FUNCTION)));
    expect(e.code).toBe("not_moodle");
  });
});

describe("the fake Moodle answers an unknown nologin function as Moodle does", () => {
  it("with the bare object, without and with the plugin", async () => {
    for (const plugin of [undefined, {}]) {
      const f = await fakeWith(plugin === undefined ? { token: TOKEN } : { token: TOKEN, plugin });
      const unknown = plugin === undefined ? "local_studium_get_public_info" : "local_studium_no_such_function";
      const res = await fetch(`${f.url}/lib/ajax/service-nologin.php?info=${unknown}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify([{ index: 0, methodname: unknown, args: {} }]),
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual(UNKNOWN_FUNCTION);
    }
  });

  it("a site without the plugin: no plugin info, and beginConnect {route: auto} takes the mobile route", async () => {
    const f = await fakeWith({ token: TOKEN });
    expect(await getPluginPublicInfo(f.url)).toBeNull();
    const start = await beginConnect(f.url, undefined, { route: "auto" });
    expect(start.route).toBe("mobile");
    expect((await getPublicConfig(f.url)).wwwroot).toBe(f.url);
  });
});
