// Site keys (review finding 5): two different site addresses never share a key, even on a file system that ignores
// letter case (macOS, Windows); the key stays readable (it starts with the host).
import { describe, expect, it } from "vitest";
import { siteKey } from "./site-url.js";

describe("siteKey is unique per normalized address", () => {
  it.each([
    ["https://x.edu/x_y", "https://x.edu/x/y"],
    ["https://x.edu:8443", "https://x.edu/8443"],
    ["https://x.edu:8443/a", "https://x.edu/8443/a"],
    ["https://x.edu/Formation", "https://x.edu/formation"],
    ["http://127.0.0.1:8080", "https://127.0.0.1:8080"],
    ["https://x.edu/a b", "https://x.edu/a_b"],
    ["https://x.edu/a//b", "https://x.edu/a/b"],
    ["https://x.edu/a..b", "https://x.edu/a_b"],
    ["https://x.edu/%C3%A9", "https://x.edu/%C3%89"],
  ])("%s and %s", (a, b) => {
    expect(siteKey(a).toLowerCase()).not.toBe(siteKey(b).toLowerCase());
  });

  it("is the same for one address written two ways", () => {
    expect(siteKey("https://X.EDU/formation/")).toBe(siteKey("https://x.edu/formation?x=1"));
  });

  it("stays readable and file-safe, even for a long address", () => {
    for (const url of ["https://x.edu/Formation", `https://x.edu/${"long-segment/".repeat(40)}`, "https://[::1]:8443/moodle", "https://con"]) {
      const key = siteKey(url);
      expect(key).toMatch(/^[A-Za-z0-9._~-]+$/);
      expect(key.length).toBeLessThanOrEqual(120);
      expect(key).not.toMatch(/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i);
    }
    expect(siteKey("https://x.edu/Formation").startsWith("x.edu_")).toBe(true);
  });
});
