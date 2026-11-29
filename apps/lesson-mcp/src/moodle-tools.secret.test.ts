// Spec F2, anti-goal 1: the Moodle token is in no tool output, no log line and no error message. A distinctive token
// is connected, then every Moodle tool runs on success and on each failure the client knows, while stdout, stderr and
// console are captured; every captured text is then searched for the token, for the base64 Moodle wraps it in and for
// "token=". The token is compared, never printed: on a failure the assertion names where it was found, not the text.
import { afterEach, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { inspect } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { MoodleSiteStore, beginConnect, finishConnect, moodleStoreRoot, newPassport } from "@studium/moodle-client";
import { type FakeMoodle, startFakeMoodle } from "@studium/moodle-client/fake-moodle";
import { hostFromEnvironment } from "./index.js";
import { buildMcpServer } from "./server.js";
import { moodleToolsContext } from "./moodle-tools.js";

type Json = Record<string, any>;
const TOKEN = randomBytes(16).toString("hex");
const ADDRESS_PREFIX = "moodlemobile://token=";

const dirs: string[] = [];
const fakes: FakeMoodle[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const fake of fakes.splice(0)) await fake.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const tempDir = (prefix: string) => { const d = realpathSync(mkdtempSync(join(tmpdir(), prefix))); dirs.push(d); return d; };

function filesUnder(root: string): string[] {
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const path = join(root, entry.name);
    return entry.isDirectory() ? filesUnder(path) : entry.isFile() ? [path] : [];
  });
}

/** Where the fetch the tools use goes wrong, on purpose. Each mode is a failure Moodle or the network can give. */
type Mode = "normal" | "deny" | "hidden" | "redirect" | "other_origin" | "small_size";

it("no tool output, log line or error message carries the token", async () => {
  // A PDF larger than the 50 MiB a file may have: listed with its true size, then lied about (small_size).
  const big = new Uint8Array(51 * 1024 * 1024);
  big.set(Buffer.from("%PDF-1.4\n"));
  const fake = await startFakeMoodle({ token: TOKEN, pdfBytes: big });
  fakes.push(fake);
  const home = tempDir("moodle-secret-home-");
  const downloads = tempDir("moodle-secret-downloads-");
  const store = new MoodleSiteStore(moodleStoreRoot(home));

  const captured: string[] = [];
  const record = (chunk: unknown) => { captured.push(typeof chunk === "string" ? chunk : Buffer.from(chunk as Uint8Array).toString("utf8")); return true; };
  vi.spyOn(process.stdout, "write").mockImplementation(record as never);
  vi.spyOn(process.stderr, "write").mockImplementation(record as never);
  for (const level of ["log", "info", "warn", "error", "debug", "trace"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => { captured.push(args.map((a) => inspect(a)).join(" ")); });
  }
  const errors: string[] = [];
  const keepError = (e: unknown) => { errors.push(String(e), (e as Error).message ?? "", (e as Error).stack ?? "", inspect(e), JSON.stringify(e) ?? ""); };

  // Connect, as the person would; the address Moodle shows is kept to search for its base64.
  const start = await beginConnect(fake.url);
  const pasted = fake.tokenAddress(start.passport, "teacher");
  const wrapped = pasted.slice(ADDRESS_PREFIX.length);
  await finishConnect(start, pasted, store);
  // The same address from another attempt: refused, and the refusal does not quote it.
  const other = await beginConnect(fake.url);
  await finishConnect(other, fake.tokenAddress(newPassport(), "teacher"), store).then(
    () => { throw new Error("finishConnect took an address of another attempt"); },
    (e: unknown) => { expect((e as { code?: string }).code).toBe("passport_mismatch"); keepError(e); },
  );
  await finishConnect(other, `  ${pasted.slice(0, -4)}  `, store).then(() => { throw new Error("took a cut address"); }, keepError);

  // The fetch the tools use: the fake, or one of the failures.
  let mode: Mode = "normal";
  const tools: typeof fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    const origin = new URL(url).origin;
    const body = new URLSearchParams(String(init?.body ?? ""));
    if (mode === "redirect") {
      // A redirect whose target carries the token in its query: the error must drop the query.
      return new Response(null, { status: 303, headers: { Location: `${origin}/login/index.php?wstoken=${TOKEN}&token=${TOKEN}` } });
    }
    if (mode === "deny" && url.endsWith("/webservice/rest/server.php")) {
      body.set("wsfunction", "core_function_outside_the_service");
      return fetch(input, { ...init, body: body.toString() });
    }
    if (mode === "hidden" && url.includes("/webservice/pluginfile.php/")) {
      return new Response(JSON.stringify({ error: "Course or activity not accessible. (Activity is hidden)", errorcode: "requireloginerror" }),
        { status: 200, headers: { "Content-Type": "application/json" } });
    }
    const res = await fetch(input, init);
    if ((mode === "other_origin" || mode === "small_size") && body.get("wsfunction") === "core_course_get_contents") {
      const sections = await res.json() as Json[];
      for (const file of sections.flatMap((s) => s["modules"] as Json[]).flatMap((m) => (m["contents"] ?? []) as Json[])) {
        // Another origin, with the token in the address: refused before any request, and never quoted.
        if (mode === "other_origin") file["fileurl"] = `http://127.0.0.1:1/webservice/pluginfile.php/23/x.txt?token=${TOKEN}`;
        else file["filesize"] = 1;
      }
      return new Response(JSON.stringify(sections), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return res;
  };

  const env = { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("moodle-secret-bundles-"), STUDIUM_MOODLE_DOWNLOADS: downloads, LITELLM_BASE_URL: "" };
  const { host } = hostFromEnvironment(env, home);
  const server = buildMcpServer(host, { moodle: { ...moodleToolsContext(env, home), fetch: tools } });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await server.connect(serverT);
  const client = new Client({ name: "moodle-secret", version: "1" });
  await client.connect(clientT);
  const results: Array<{ step: string; text: string; isError: boolean; code?: string }> = [];
  const run = async (step: string, name: string, args: Json = {}) => {
    const result = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: Array<{ text?: string }> };
    const text = JSON.stringify(result);
    const body = JSON.parse(result.content[0]!.text!) as Json;
    results.push({ step, text, isError: result.isError === true, ...(typeof body["code"] === "string" ? { code: body["code"] } : {}) });
    return body;
  };
  const items = [{ cmid: 102 }, { cmid: 101 }, { cmid: 106 }, { cmid: 109 }, { cmid: 104, file: "/sub/notes-b.txt" }, { cmid: 105 }, { cmid: 103 }];

  try {
    await run("status", "moodle_status");
    await run("status check", "moodle_status", { check: true });
    await run("courses", "list_moodle_courses");
    await run("content", "list_moodle_course_content", { course_id: 4 });
    const fetched = await run("fetch", "fetch_moodle_sources", { course_id: 4, items });
    // Under the true size the PDF is skipped before any download.
    expect(fetched["skipped"]).toEqual([{ cmid: 106, file: "/handout.pdf", reason: expect.stringContaining("larger than") }]);
    await run("unknown course", "list_moodle_course_content", { course_id: 999 });
    await run("not connected", "list_moodle_courses", { site: `https://moodle.example.edu/?wstoken=${TOKEN}` });
    await run("not a url", "list_moodle_courses", { site: `token=${TOKEN}` });

    mode = "deny";
    await run("access denied", "list_moodle_courses");
    mode = "hidden";
    const hidden = await run("not accessible", "fetch_moodle_sources", { course_id: 4, items: [{ cmid: 101 }] });
    expect(hidden["skipped"]).toEqual([expect.objectContaining({ cmid: 101, reason: expect.stringContaining("not accessible") })]);
    mode = "redirect";
    await run("redirect", "list_moodle_courses");
    await run("redirect, check", "moodle_status", { check: true });
    mode = "other_origin";
    const elsewhere = await run("other origin", "fetch_moodle_sources", { course_id: 4, items: [{ cmid: 101 }] });
    expect(elsewhere["skipped"]).toEqual([expect.objectContaining({ cmid: 101, reason: expect.stringContaining("downloaded only from") })]);
    mode = "small_size";
    const large = await run("too large", "fetch_moodle_sources", { course_id: 4, items: [{ cmid: 106 }] });
    expect(large["skipped"]).toEqual([{ cmid: 106, file: "/handout.pdf", reason: expect.stringContaining("larger than") }]);
    mode = "normal";
    fake.setToken("expired");
    await run("expired", "list_moodle_courses");
    await run("expired, fetch", "fetch_moodle_sources", { course_id: 4, items });
    fake.setToken("revoked");
    await run("revoked", "list_moodle_course_content", { course_id: 4 });
    fake.setToken("valid");
    await fake.close();
    await run("site closed", "list_moodle_courses");
    await run("site closed, check", "moodle_status", { check: true });
    // The client the store hands out, as a log would show it.
    const opened = store.open(fake.url)!;
    errors.push(inspect(opened), JSON.stringify(opened), String(opened.client));
  } finally {
    await client.close();
    await server.close();
  }

  // Every failure was reached, with its code.
  const codes = new Map(results.filter((r) => r.isError).map((r) => [r.step, r.code]));
  expect(Object.fromEntries(codes)).toEqual({
    "unknown course": "not_found", "not connected": "no_site", "not a url": "no_site", "access denied": "access_denied",
    redirect: "redirected", expired: "token_expired", "expired, fetch": "token_expired", revoked: "token_invalid", "site closed": "unreachable",
  });

  const needles = [TOKEN, TOKEN.toUpperCase(), wrapped, Buffer.from(TOKEN).toString("base64"), "token="];
  const leaks = (where: string, text: string) => needles.filter((n) => text.includes(n)).map((n) => `${where} holds needle #${needles.indexOf(n)}`);
  const found = [
    ...results.flatMap((r) => leaks(`the result of "${r.step}"`, r.text)),
    ...captured.flatMap((line, i) => leaks(`captured line ${i}`, line)),
    ...errors.flatMap((text, i) => leaks(`error text ${i}`, text)),
    ...filesUnder(downloads).flatMap((file) => leaks(`downloaded ${relative(downloads, file)}`, readFileSync(file).toString("latin1"))),
  ];
  expect(found).toEqual([]);
  expect(filesUnder(downloads).length).toBeGreaterThan(0);
  expect(results.length).toBe(19);

  // Under STUDIUM_HOME, the token is in the site file and nowhere else.
  const holding = filesUnder(home).filter((file) => readFileSync(file).toString("latin1").includes(TOKEN)).map((file) => relative(home, file));
  expect(holding).toEqual([`moodle${sep}127.0.0.1_${new URL(fake.url).port}.json`]);
  expect(statSync(join(home, holding[0]!)).mode & 0o777).toBe(0o600);
});
