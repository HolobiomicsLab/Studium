// packages/moodle-client/src/loopback.page.test.ts
//
// Review m7: the page the browser lands on after the person confirms cannot know whether the exchange that follows will
// succeed, so it claims no success: it says the code was received and to return to Studium to see the result.
import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { CALLBACK_PATH, listenForCode, type CodeListener } from "./loopback.js";

const listeners: CodeListener[] = [];
afterEach(async () => { for (const l of listeners.splice(0)) await l.close(); });

describe("the loopback's page after a right callback", () => {
  it("says the code was received and to return to Studium, and does not say connected", async () => {
    const state = randomBytes(16).toString("hex");
    const code = randomBytes(16).toString("hex");
    const l = await listenForCode({ state, timeoutMs: 5_000 });
    listeners.push(l);
    const res = await fetch(`http://127.0.0.1:${l.port}${CALLBACK_PATH}?state=${state}&code=${code}`);
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toMatch(/received/i);
    expect(page).toMatch(/return to Studium/i);
    expect(page).toMatch(/result|whether/i);
    expect(page).not.toMatch(/\bconnected\b/i);
    expect(await l.code).toBe(code);
  });
});
