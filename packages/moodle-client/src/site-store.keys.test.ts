// The store acts on the site asked only (review finding 5): a site whose key another address could share is never
// read, summarized or removed for that other address.
import { randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { READ_FUNCTIONS, type SiteInfo } from "./course.js";
import { MoodleSiteStore } from "./site-store.js";

let home: string;
let store: MoodleSiteStore;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "studium-moodle-keys-"));
  store = new MoodleSiteStore(join(home, "moodle"));
});
afterEach(() => {
  rmSync(home, { recursive: true, force: true });
});

const info = (siteUrl: string, fullname: string): SiteInfo => ({
  siteUrl, siteName: "S", username: "u", fullname, userid: 1, release: "5.3.1", version: "1", downloadfiles: true, functions: [...READ_FUNCTIONS],
});

describe("MoodleSiteStore with addresses that once shared a key", () => {
  it.each([
    ["https://x.edu/x_y", "https://x.edu/x/y"],
    ["https://x.edu:8443", "https://x.edu/8443"],
    ["https://x.edu/Formation", "https://x.edu/formation"],
  ])("keeps %s and %s apart", (a, b) => {
    store.save(a, randomBytes(16).toString("hex"), info(a, "A"));
    expect(store.summary(b)).toBeNull();
    expect(store.open(b)).toBeNull();
    expect(store.remove(b)).toBe(false);
    expect(store.summary(a)?.fullname).toBe("A");
    store.save(b, randomBytes(16).toString("hex"), info(b, "B"));
    expect(store.list().map((s) => s.siteUrl).sort()).toEqual([a, b].sort());
    expect(readdirSync(join(home, "moodle"))).toHaveLength(2);
    expect(store.remove(b)).toBe(true);
    expect(store.list().map((s) => s.fullname)).toEqual(["A"]);
  });
});
