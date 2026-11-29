// The route of a saved connection (lot 2): save(…, "plugin") writes route "plugin" and the plugin's service; a save
// without the argument, and a lot 1 file, read as route "mobile".
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SiteInfo } from "./course.js";
import { MoodleSiteStore } from "./site-store.js";

const TOKEN = randomBytes(16).toString("hex");
const SITE = "https://moodle.example.edu";
const info: SiteInfo = {
  siteUrl: SITE, siteName: "Example", username: "t", fullname: "T", userid: 7, release: "5.3.1", version: "2026100501", downloadfiles: true,
  functions: ["core_webservice_get_site_info", "local_studium_get_info"],
};
let home: string;
let store: MoodleSiteStore;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "studium-moodle-route-"));
  store = new MoodleSiteStore(join(home, "moodle"));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe("MoodleSiteStore routes", () => {
  it("writes route and service of the plugin", () => {
    const file = store.save(SITE, TOKEN, info, "plugin");
    const saved = JSON.parse(readFileSync(file, "utf8")) as { route: string; service: string };
    expect(saved).toMatchObject({ route: "plugin", service: "local_studium" });
    expect(store.summary(SITE)).toMatchObject({ route: "plugin", plugin: true });
  });

  it("keeps lot 1's route and service without the argument", () => {
    const file = store.save(SITE, TOKEN, info);
    const saved = JSON.parse(readFileSync(file, "utf8")) as { route: string; service: string };
    expect(saved).toMatchObject({ route: "mobile", service: "moodle_mobile_app" });
    expect(store.summary(SITE)?.route).toBe("mobile");
  });
});
