import { describe, expect, it } from "vitest";
import { MoodleError } from "./errors.js";
import { normalizeSiteUrl, siteKey } from "./site-url.js";

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return e instanceof MoodleError ? e.code : "not a MoodleError";
  }
  return undefined;
}

describe("normalizeSiteUrl", () => {
  it("drops the query, the fragment and the trailing slash", () => {
    expect(normalizeSiteUrl("https://moodle.example.edu/formation/?x=1#y")).toBe("https://moodle.example.edu/formation");
    expect(normalizeSiteUrl("  https://moodle.example.edu/  ")).toBe("https://moodle.example.edu");
  });
  it("accepts http for 127.0.0.1 only", () => {
    expect(normalizeSiteUrl("http://127.0.0.1:8080")).toBe("http://127.0.0.1:8080");
    expect(codeOf(() => normalizeSiteUrl("http://moodle.example.edu"))).toBe("not_https");
    expect(codeOf(() => normalizeSiteUrl("http://localhost:8080"))).toBe("not_https");
  });
  it("refuses credentials in the address", () => {
    expect(codeOf(() => normalizeSiteUrl("https://u:p@x"))).toBe("has_credentials");
  });
  it("refuses what is not an http(s) address", () => {
    expect(codeOf(() => normalizeSiteUrl("ftp://x"))).toBe("not_a_url");
    expect(codeOf(() => normalizeSiteUrl("moodle"))).toBe("not_a_url");
  });
  it("does not repeat the credentials in its message", () => {
    try {
      normalizeSiteUrl("https://someone:hunter2@x");
    } catch (e) {
      expect(String((e as Error).message)).not.toContain("hunter2");
    }
  });
});

describe("siteKey", () => {
  it("names a site with a file-safe key", () => {
    expect(siteKey("http://127.0.0.1:8080")).toBe("127.0.0.1_8080");
    expect(siteKey("https://moodle.example.edu/formation")).toBe("moodle.example.edu_formation");
  });
  it("never gives a slash or a parent reference", () => {
    for (const url of ["https://x.edu/a/b/c", "https://x.edu/a/../b", "https://x.edu/%2e%2e/b", "https://x.edu/.."]) {
      const key = siteKey(url);
      expect(key).not.toContain("/");
      expect(key).not.toContain("\\");
      expect(key).not.toContain("..");
      expect(key.length).toBeGreaterThan(0);
    }
  });
});
