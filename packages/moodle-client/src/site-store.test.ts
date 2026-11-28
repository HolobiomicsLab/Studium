import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { READ_FUNCTIONS, type SiteInfo } from "./course.js";
import { MoodleSiteStore, moodleStoreRoot } from "./site-store.js";

const TOKEN = randomBytes(16).toString("hex");
const SITE = "http://127.0.0.1:8080";
let home: string;
let root: string;

const info = (extra: string[] = []): SiteInfo => ({
  siteUrl: SITE, siteName: "Dockerized_Moodle", username: "wsteacher", fullname: "Tessa Teacher", userid: 7,
  release: "5.3.1 (Build: 20261112)", version: "2026100501", downloadfiles: true, functions: [...READ_FUNCTIONS, ...extra],
});

function hasTokenKey(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasTokenKey);
  if (value !== null && typeof value === "object") {
    return Object.entries(value).some(([k, v]) => /token/i.test(k) || hasTokenKey(v));
  }
  return false;
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "studium-moodle-store-"));
  root = moodleStoreRoot(home);
});
afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});

describe("MoodleSiteStore", () => {
  it("lives in <STUDIUM_HOME>/moodle", () => {
    expect(root).toBe(join(home, "moodle"));
  });

  it("saves into a 0700 folder a 0600 file, and leaves no temporary file", () => {
    const store = new MoodleSiteStore(root);
    const file = store.save(`${SITE}/`, TOKEN, info());
    expect(file).toBe(join(root, "127.0.0.1_8080.json"));
    expect(readdirSync(root)).toEqual(["127.0.0.1_8080.json"]);
    if (process.platform !== "win32") {
      expect(statSync(root).mode & 0o777).toBe(0o700);
      expect(statSync(file).mode & 0o777).toBe(0o600);
    }
    const saved = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    expect(saved).toMatchObject({ schema: "studium/moodle-site/1", siteUrl: SITE, service: "moodle_mobile_app", route: "mobile" });
    expect(saved.token === TOKEN).toBe(true);
  });

  it("lists summaries with no token anywhere", () => {
    const store = new MoodleSiteStore(root);
    store.save(SITE, TOKEN, info());
    const list = store.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ siteUrl: SITE, siteName: "Dockerized_Moodle", fullname: "Tessa Teacher", username: "wsteacher", route: "mobile", plugin: false, missingFunctions: [] });
    expect(typeof list[0]!.connectedAt).toBe("string");
    expect(hasTokenKey(list)).toBe(false);
    expect(JSON.stringify(list).includes(TOKEN)).toBe(false);
  });

  it("lists nothing, and creates nothing, when the folder is missing", () => {
    expect(new MoodleSiteStore(root).list()).toEqual([]);
    expect(existsSync(root)).toBe(false);
  });

  it("opens a saved site as a client, and an unknown one as null", () => {
    const store = new MoodleSiteStore(root);
    expect(store.open(SITE)).toBeNull();
    store.save(SITE, TOKEN, info());
    const opened = store.open(`${SITE}/`);
    expect(opened?.client.siteUrl).toBe(SITE);
    expect(opened?.info.fullname).toBe("Tessa Teacher");
    expect(JSON.stringify(opened).includes(TOKEN)).toBe(false);
    expect(store.open("https://moodle.example.edu")).toBeNull();
  });

  it("replaces a site saved twice, and removes it", () => {
    const store = new MoodleSiteStore(root);
    store.save(SITE, TOKEN, info());
    store.save(SITE, randomBytes(16).toString("hex"), { ...info(), fullname: "Tessa T." });
    expect(store.list().map((s) => s.fullname)).toEqual(["Tessa T."]);
    expect(readdirSync(root)).toHaveLength(1);
    expect(store.remove(SITE)).toBe(true);
    expect(store.remove(SITE)).toBe(false);
    expect(store.list()).toEqual([]);
  });

  it("says whether the Studium plugin is there and which read functions are missing", () => {
    const store = new MoodleSiteStore(root);
    store.save(SITE, TOKEN, { ...info(["local_studium_get_info"]), functions: ["local_studium_get_info", "core_webservice_get_site_info", "core_course_get_contents"] });
    const [summary] = store.list();
    expect(summary!.plugin).toBe(true);
    expect(summary!.missingFunctions).toEqual(READ_FUNCTIONS.filter((f) => f !== "core_webservice_get_site_info" && f !== "core_course_get_contents"));
  });
});
