// The fake Moodle with the plugin local_studium (lot 2): with no new option it answers as in lot 1; with `plugin`
// it answers the plugin's public function, its connect page (an authorisation code with a verifier, amendment A1)
// and lists the plugin functions for a token of the plugin's service only, unless `mobileMember`.
import { createHash, randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";

/** Moodle's JSON answers, read loosely by the tests. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const TOKEN = randomBytes(16).toString("hex");
const STUDENT = randomBytes(16).toString("hex");
const PLUGIN = randomBytes(16).toString("hex");
const fakes: FakeMoodle[] = [];
const servers: Server[] = [];
afterEach(async () => {
  for (const f of fakes.splice(0)) await f.close();
  for (const s of servers.splice(0)) await new Promise<void>((resolve) => { s.closeAllConnections(); s.close(() => resolve()); });
});

async function fakeWith(opts: Parameters<typeof startFakeMoodle>[0]): Promise<FakeMoodle> {
  const f = await startFakeMoodle(opts);
  fakes.push(f);
  return f;
}

const LOT1_FUNCTIONS = [
  "core_webservice_get_site_info", "core_enrol_get_users_courses", "core_course_get_contents", "core_course_get_course_module",
  "mod_page_get_pages_by_courses", "mod_label_get_labels_by_courses", "mod_assign_get_assignments",
  "tool_mobile_get_config", "core_user_get_users_by_field",
];
const PLUGIN_FUNCTIONS = ["local_studium_get_info", "local_studium_add_lesson_file", "local_studium_replace_lesson_file", "local_studium_add_quiz", "local_studium_revoke_token"];

async function rest(f: FakeMoodle, token: string, wsfunction: string, params: Record<string, string> = {}): Promise<Json> {
  const body = new URLSearchParams({ wstoken: token, wsfunction, moodlewsrestformat: "json", ...params });
  const res = await fetch(`${f.url}/webservice/rest/server.php`, { method: "POST", body });
  return res.json();
}
async function noLogin(f: FakeMoodle, methodname: string, args: Record<string, unknown> = {}): Promise<Json> {
  const res = await fetch(`${f.url}/lib/ajax/service-nologin.php?info=${methodname}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify([{ index: 0, methodname, args }]) });
  const body = (await res.json()) as Json;
  // A known function answers an array of one; an unknown one, a bare object (Moodle 5.3.1).
  return Array.isArray(body) ? body[0] : body;
}
const functionsOf = (info: Json): string[] => info.functions.map((f: { name: string }) => f.name);
const challengeOf = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

/** A loopback listener that records the callbacks it gets, as Studium's would. */
async function loopback(): Promise<{ port: number; seen: URL[] }> {
  const seen: URL[] = [];
  const server = createServer((req, res) => {
    seen.push(new URL(req.url ?? "/", "http://127.0.0.1"));
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("ok");
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { port: (server.address() as AddressInfo).port, seen };
}

function connectAddress(f: FakeMoodle, port: number, state: string, challenge: string): string {
  const u = new URL(`${f.url}/local/studium/connect.php`);
  u.searchParams.set("port", String(port));
  u.searchParams.set("state", state);
  u.searchParams.set("challenge", challenge);
  return u.toString();
}

describe("the fake Moodle with no new option", () => {
  it("answers as in lot 1: same functions, no plugin", async () => {
    const f = await fakeWith({ token: TOKEN, studentToken: STUDENT });
    expect(functionsOf(await rest(f, TOKEN, "core_webservice_get_site_info"))).toEqual(LOT1_FUNCTIONS);
    expect(await noLogin(f, "local_studium_get_public_info")).toMatchObject({ errorcode: "invalidrecordunknown" });
    expect(await rest(f, TOKEN, "local_studium_get_info")).toMatchObject({ errorcode: "accessexception" });
    expect((await noLogin(f, "tool_mobile_get_public_config")).data.enablemobilewebservice).toBe(1);
  });

  it("shows the same course 4 with and without the plugin while nothing is published", async () => {
    const plain = await fakeWith({ token: TOKEN, studentToken: STUDENT });
    const withPlugin = await fakeWith({ token: TOKEN, studentToken: STUDENT, plugin: {} });
    const strip = (sections: Json, url: string) => JSON.parse(JSON.stringify(sections).split(url).join("<site>"));
    for (const token of [TOKEN, STUDENT]) {
      expect(strip(await rest(withPlugin, token, "core_course_get_contents", { courseid: "4" }), withPlugin.url))
        .toEqual(strip(await rest(plain, token, "core_course_get_contents", { courseid: "4" }), plain.url));
    }
  });
});

describe("the fake Moodle with the plugin", () => {
  it("answers the public info, the connect address on its own origin", async () => {
    const f = await fakeWith({ token: TOKEN, plugin: {} });
    const first = await noLogin(f, "local_studium_get_public_info");
    expect(first.error).toBe(false);
    expect(first.data).toMatchObject({ component: "local_studium", connectenabled: true, connecturl: `${f.url}/local/studium/connect.php`, service: "local_studium" });
    f.setPlugin({ connect: false });
    expect((await noLogin(f, "local_studium_get_public_info")).data.connectenabled).toBe(false);
  });

  it("lists the plugin functions for a token of the plugin's service, not for the mobile token", async () => {
    const f = await fakeWith({ token: TOKEN, plugin: {}, pluginToken: PLUGIN });
    expect(functionsOf(await rest(f, PLUGIN, "core_webservice_get_site_info"))).toEqual(expect.arrayContaining(PLUGIN_FUNCTIONS));
    expect(functionsOf(await rest(f, TOKEN, "core_webservice_get_site_info"))).toEqual(LOT1_FUNCTIONS);
    expect(await rest(f, TOKEN, "local_studium_get_info")).toMatchObject({ errorcode: "accessexception" });
    expect(await rest(f, PLUGIN, "local_studium_get_info")).toMatchObject({ writesenabled: true });
  });

  it("with mobileMember, the mobile token lists and calls them too", async () => {
    const f = await fakeWith({ token: TOKEN, plugin: { mobileMember: true } });
    expect(functionsOf(await rest(f, TOKEN, "core_webservice_get_site_info"))).toEqual(expect.arrayContaining(PLUGIN_FUNCTIONS));
    expect(await rest(f, TOKEN, "local_studium_get_info")).toMatchObject({ writesenabled: true });
  });

  it("shows a confirmation page holding the code, and refuses bad parameters without echoing them", async () => {
    const f = await fakeWith({ token: TOKEN, plugin: {} });
    const state = randomBytes(16).toString("hex");
    const challenge = challengeOf(randomBytes(32).toString("hex"));
    const page = await fetch(connectAddress(f, 5555, state, challenge));
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain(`${state.slice(0, 4)}-${state.slice(4, 8)}`.toUpperCase());
    for (const [port, st, ch] of [["80", state, challenge], ["5555", "nothex", challenge], ["5555", state, "short"]] as const) {
      const bad = await fetch(connectAddress(f, Number(port), st, ch));
      expect(bad.status).toBe(200); // connect.php's refusals are Moodle pages, HTTP 200
      const text = await bad.text();
      expect(text.includes(st) || text.includes(ch)).toBe(false);
    }
    f.setPlugin({ connect: false });
    const off = await fetch(connectAddress(f, 5555, state, challenge));
    expect(off.status).toBe(200);
    expect(await off.text()).toContain("switched off");
  });

  it("approveConnect sends the browser to the loopback with the state and a one-time code, never a token", async () => {
    const f = await fakeWith({ token: TOKEN, plugin: {}, pluginToken: PLUGIN });
    const lb = await loopback();
    const state = randomBytes(16).toString("hex");
    const verifier = randomBytes(32).toString("hex");
    expect(await f.approveConnect(connectAddress(f, lb.port, state, challengeOf(verifier)), "teacher")).toBe(200);
    expect(lb.seen).toHaveLength(1);
    const cb = lb.seen[0]!;
    expect(cb.pathname).toBe("/studium-callback");
    expect(cb.searchParams.get("state")).toBe(state);
    const code = cb.searchParams.get("code") ?? "";
    expect(code).toMatch(/^[0-9a-f]{32}$/);
    expect(cb.toString().includes(PLUGIN) || cb.toString().includes(TOKEN)).toBe(false);
    expect(f.callbacks.every((u) => !u.includes(PLUGIN))).toBe(true);

    const exchanged = await noLogin(f, "local_studium_exchange_code", { code, verifier });
    expect(exchanged.error).toBe(false);
    const token = exchanged.data.token as string;
    expect(token === PLUGIN).toBe(true);
    // Reused: refused with the one error.
    expect(await noLogin(f, "local_studium_exchange_code", { code, verifier })).toMatchObject({ error: true, exception: { errorcode: "invalidcode" } });
  });

  it("refuses a wrong verifier, and the code is dead afterwards", async () => {
    const f = await fakeWith({ token: TOKEN, plugin: {} });
    const lb = await loopback();
    const verifier = randomBytes(32).toString("hex");
    await f.approveConnect(connectAddress(f, lb.port, randomBytes(16).toString("hex"), challengeOf(verifier)), "teacher");
    const code = lb.seen[0]!.searchParams.get("code")!;
    expect(await noLogin(f, "local_studium_exchange_code", { code, verifier: randomBytes(32).toString("hex") })).toMatchObject({ error: true, exception: { errorcode: "invalidcode" } });
    expect(await noLogin(f, "local_studium_exchange_code", { code, verifier })).toMatchObject({ error: true, exception: { errorcode: "invalidcode" } });
    expect(await noLogin(f, "local_studium_exchange_code", { code: "0".repeat(32), verifier })).toMatchObject({ error: true, exception: { errorcode: "invalidcode" } });
  });

  it("refuses an expired code", async () => {
    const f = await fakeWith({ token: TOKEN, plugin: {} });
    const lb = await loopback();
    const verifier = randomBytes(32).toString("hex");
    await f.approveConnect(connectAddress(f, lb.port, randomBytes(16).toString("hex"), challengeOf(verifier)), "teacher");
    const code = lb.seen[0]!.searchParams.get("code")!;
    f.expireConnectCodes();
    expect(await noLogin(f, "local_studium_exchange_code", { code, verifier })).toMatchObject({ error: true, exception: { errorcode: "invalidcode" } });
  });

  it("can tamper with the state of the callback, as a test of the listener", async () => {
    const f = await fakeWith({ token: TOKEN, plugin: {} });
    const lb = await loopback();
    await f.approveConnect(connectAddress(f, lb.port, randomBytes(16).toString("hex"), challengeOf("v".repeat(64))), "student", { state: "f".repeat(32) });
    expect(lb.seen[0]!.searchParams.get("state")).toBe("f".repeat(32));
  });
});
