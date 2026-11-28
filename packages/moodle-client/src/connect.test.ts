import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { beginConnect, finishConnect } from "./connect.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";
import { launchAddress, newPassport } from "./launch.js";
import { MoodleSiteStore } from "./site-store.js";

const TOKEN = randomBytes(16).toString("hex");
let fake: FakeMoodle;
let home: string;
let store: MoodleSiteStore;

beforeEach(async () => {
  fake = await startFakeMoodle({ token: TOKEN });
  home = mkdtempSync(join(tmpdir(), "studium-moodle-connect-"));
  store = new MoodleSiteStore(join(home, "moodle"));
});
afterEach(async () => {
  await fake.close();
  rmSync(home, { recursive: true, force: true });
});

describe("beginConnect", () => {
  it("reads the public configuration and gives the launch address", async () => {
    const start = await beginConnect(`${fake.url}/`);
    expect(start.siteUrl).toBe(fake.url);
    expect(start.passport).toMatch(/^[0-9a-f]{32}$/);
    expect(start.launch).toBe(launchAddress(start.config, start.passport));
  });

  it("refuses a site whose mobile service is off", async () => {
    const off = await startFakeMoodle({ token: TOKEN, mobileService: false });
    try {
      await expect(beginConnect(off.url)).rejects.toMatchObject({ code: "mobile_service_off" });
    } finally {
      await off.close();
    }
  });
});

describe("finishConnect", () => {
  it("saves the site from the address Moodle shows and returns its summary", async () => {
    const start = await beginConnect(fake.url);
    const { summary, file } = await finishConnect(start, fake.tokenAddress(start.passport, "teacher"), store);
    expect(file).toBe(join(home, "moodle", `127.0.0.1_${new URL(fake.url).port}.json`));
    expect(summary).toMatchObject({ siteUrl: fake.url, fullname: "Tessa Teacher", username: "wsteacher", release: "5.3.1 (Build: 20261112)", route: "mobile", plugin: false, missingFunctions: [] });
    expect(JSON.stringify(summary).includes(TOKEN)).toBe(false);
    expect(store.list()).toHaveLength(1);
  });

  it("saves nothing for the address of another passport", async () => {
    const start = await beginConnect(fake.url);
    await expect(finishConnect(start, fake.tokenAddress(newPassport(), "teacher"), store)).rejects.toMatchObject({ code: "passport_mismatch" });
    expect(store.list()).toEqual([]);
  });

  it("saves nothing for an expired token", async () => {
    const start = await beginConnect(fake.url);
    fake.setToken("expired");
    await expect(finishConnect(start, fake.tokenAddress(start.passport, "teacher"), store)).rejects.toMatchObject({ code: "token_expired" });
    expect(store.list()).toEqual([]);
  });
});
