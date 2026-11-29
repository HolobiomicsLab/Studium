// The loopback listener of the plugin route (amendment A1): Moodle's connect page sends the browser back to
// GET http://127.0.0.1:<port>/studium-callback?state=&code=; the listener takes one callback whose state is this
// attempt's and whose code has the plugin's shape, answers a page that echoes nothing, and closes. No key ever comes
// here: a POST is refused.
import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { MoodleError } from "./errors.js";
import { CALLBACK_PATH, listenForCode } from "./loopback.js";

const STATE = randomBytes(16).toString("hex");
const CODE = randomBytes(16).toString("hex");
const opened: { close(): Promise<void> }[] = [];
afterEach(async () => {
  for (const l of opened.splice(0)) await l.close();
});

async function listen(timeoutMs = 5000, signal?: AbortSignal) {
  const l = await listenForCode(signal === undefined ? { state: STATE, timeoutMs } : { state: STATE, timeoutMs, signal });
  opened.push(l);
  return l;
}
const callback = (port: number, state: string, code: string) => `http://127.0.0.1:${port}${CALLBACK_PATH}?state=${state}&code=${code}`;
async function refused(url: string): Promise<boolean> {
  try {
    await fetch(url);
    return false;
  } catch {
    return true;
  }
}

describe("listenForCode", () => {
  it("binds 127.0.0.1 only, on a port of its own", async () => {
    const l = await listen();
    expect(l.address).toBe("127.0.0.1");
    expect(l.port).toBeGreaterThan(0);
  });

  it("resolves the code of a right callback, and its page echoes neither the code nor the state", async () => {
    const l = await listen();
    const res = await fetch(callback(l.port, STATE, CODE));
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toContain("return to Studium");
    expect(page.includes(CODE) || page.includes(STATE)).toBe(false);
    expect(await l.code).toBe(CODE);
  });

  it("answers 400 to a wrong state and keeps waiting for the right one", async () => {
    const l = await listen();
    const wrong = await fetch(callback(l.port, randomBytes(16).toString("hex"), CODE));
    expect(wrong.status).toBe(400);
    expect((await wrong.text()).includes(CODE)).toBe(false);
    expect((await fetch(callback(l.port, STATE, CODE))).status).toBe(200);
    expect(await l.code).toBe(CODE);
  });

  it("answers 400 to a code of the wrong shape, or none", async () => {
    const l = await listen();
    expect((await fetch(callback(l.port, STATE, "not-a-code"))).status).toBe(400);
    expect((await fetch(`http://127.0.0.1:${l.port}${CALLBACK_PATH}?state=${STATE}`)).status).toBe(400);
    expect((await fetch(callback(l.port, STATE, CODE))).status).toBe(200);
    expect(await l.code).toBe(CODE);
  });

  it("refuses a POST: no key is ever taken here", async () => {
    const l = await listen();
    const res = await fetch(`http://127.0.0.1:${l.port}${CALLBACK_PATH}`, { method: "POST", body: new URLSearchParams({ state: STATE, token: "a".repeat(32) }) });
    expect(res.status).toBe(405);
    expect((await fetch(callback(l.port, STATE, CODE))).status).toBe(200);
    expect(await l.code).toBe(CODE);
  });

  it("answers GET / with a waiting page", async () => {
    const l = await listen();
    const res = await fetch(`http://127.0.0.1:${l.port}/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("Waiting for Moodle");
  });

  it("closes after the first right callback: the port is refused afterwards", async () => {
    const l = await listen();
    await fetch(callback(l.port, STATE, CODE));
    await l.code;
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await refused(callback(l.port, STATE, CODE))).toBe(true);
  });

  it("gives up after its timeout with a timeout error, and closes", async () => {
    const l = await listen(50);
    const e = await l.code.then(() => null, (err: unknown) => err);
    expect(e).toBeInstanceOf(MoodleError);
    expect((e as MoodleError).code).toBe("timeout");
    expect(await refused(`http://127.0.0.1:${l.port}/`)).toBe(true);
  });

  it("stops on abort, and the port is refused afterwards", async () => {
    const controller = new AbortController();
    const l = await listen(5000, controller.signal);
    controller.abort();
    const e = await l.code.then(() => null, (err: unknown) => err);
    expect((e as { name?: string }).name).toBe("AbortError");
    expect(await refused(`http://127.0.0.1:${l.port}/`)).toBe(true);
  });

  it("refuses a state that is not 32 hexadecimal characters before listening", async () => {
    await expect(listenForCode({ state: "short", timeoutMs: 100 })).rejects.toThrow();
  });
});
