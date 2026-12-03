import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPublicConfig } from "./client.js";
import { MoodleError } from "./errors.js";
import { type FakeMoodle, startFakeMoodle } from "./fake-moodle.js";
import { MOBILE_SERVICE, launchAddress, newPassport, readTokenAddress } from "./launch.js";

const TOKEN = randomBytes(16).toString("hex");
let fake: FakeMoodle;
beforeAll(async () => {
  fake = await startFakeMoodle({ token: TOKEN });
});
afterAll(async () => {
  await fake.close();
});

function failure(fn: () => unknown): MoodleError {
  try {
    fn();
  } catch (e) {
    if (e instanceof MoodleError) return e;
    throw new Error("not a MoodleError");
  }
  throw new Error("expected a failure");
}

describe("getPublicConfig", () => {
  it("reads the public configuration without a token", async () => {
    const config = await getPublicConfig(fake.url);
    expect(config).toMatchObject({ wwwroot: fake.url, typeoflogin: 2, enablewebservices: true, enablemobilewebservice: true, maintenanceenabled: false });
    expect(config.launchurl).toBe(`${fake.url}/admin/tool/mobile/launch.php`);
    expect(fake.requests.at(-1)).toEqual({ path: "/lib/ajax/service-nologin.php", wsfunction: "tool_mobile_get_public_config" });
  });
});

describe("launchAddress", () => {
  it("holds the service, the passport, the scheme and confirmed=1", async () => {
    const config = await getPublicConfig(fake.url);
    const passport = newPassport();
    expect(passport).toMatch(/^[0-9a-f]{32}$/);
    expect(newPassport()).not.toBe(passport);
    const url = new URL(launchAddress(config, passport));
    expect(`${url.origin}${url.pathname}`).toBe(config.launchurl);
    expect(url.searchParams.get("service")).toBe(MOBILE_SERVICE);
    expect(url.searchParams.get("passport")).toBe(passport);
    expect(url.searchParams.get("urlscheme")).toBe("moodlemobile");
    expect(url.searchParams.get("confirmed")).toBe("1");
  });

  it("is the page the fake answers with the #launchapp link", async () => {
    const config = await getPublicConfig(fake.url);
    const passport = newPassport();
    const page = await (await fetch(launchAddress(config, passport))).text();
    const href = /<a id="launchapp" href="([^"]+)"/.exec(page)?.[1];
    expect(href === fake.tokenAddress(passport, "teacher")).toBe(true);
  });
});

describe("readTokenAddress", () => {
  it("reads the token from the address Moodle shows, spaces trimmed", () => {
    const passport = newPassport();
    const address = fake.tokenAddress(passport, "teacher");
    expect(readTokenAddress(address, fake.url, passport) === TOKEN).toBe(true);
    expect(readTokenAddress(`  ${address}\n`, fake.url, passport) === TOKEN).toBe(true);
  });

  it("keeps the second part of a three-part value and discards the private token", () => {
    const passport = newPassport();
    const signature = createHash("md5").update(fake.url + passport).digest("hex");
    const privateToken = randomBytes(16).toString("hex");
    const address = `moodlemobile://token=${Buffer.from(`${signature}:::${TOKEN}:::${privateToken}`).toString("base64")}`;
    expect(readTokenAddress(address, fake.url, passport) === TOKEN).toBe(true);
  });

  it("refuses another passport and a random string, without repeating what was pasted", () => {
    const address = fake.tokenAddress(newPassport(), "teacher");
    const mismatch = failure(() => readTokenAddress(address, fake.url, newPassport()));
    expect(mismatch.code).toBe("passport_mismatch");
    const random = "not an address at all, really";
    const notAddress = failure(() => readTokenAddress(random, fake.url, newPassport()));
    expect(notAddress.code).toBe("not_an_address");
    expect(notAddress.message).toContain("Click here if the app does not open automatically.");
    expect(notAddress.message).toContain("Cliquez ici si l'app ne s'ouvre pas automatiquement.");
    const garbage = failure(() => readTokenAddress("moodlemobile://token=%%%", fake.url, newPassport()));
    expect(garbage.code).toBe("not_an_address");
    for (const e of [mismatch, notAddress, garbage]) {
      const text = `${e.message}\n${e.stack ?? ""}`;
      expect(text.includes(address) || text.includes(random) || text.includes(TOKEN) || text.includes("token=")).toBe(false);
    }
  });
});
