// packages/moodle-client/src/site-url.ts
//
// The rules a Moodle site address follows before Studium sends it anything (spec N1): https only,
// http only for the loopback address 127.0.0.1 (a local test site); no user:password@ in it; the
// query, the fragment and the trailing slash dropped, so one site has one address.
import { MoodleError } from "./errors.js";

const NOT_A_URL = "This is not a web address: give the address of the Moodle site, starting with https://.";

export function normalizeSiteUrl(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new MoodleError("not_a_url", NOT_A_URL);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new MoodleError("not_a_url", NOT_A_URL);
  if (url.username !== "" || url.password !== "") {
    throw new MoodleError("has_credentials", "A Moodle address must not hold a name or a password: give the address only.");
  }
  if (url.protocol === "http:" && url.hostname !== "127.0.0.1") {
    throw new MoodleError("not_https", `${url.host} must be reached over https: Studium sends nothing to a Moodle site over plain http.`);
  }
  const path = url.pathname.replace(/\/+$/, "");
  return `${url.protocol}//${url.host}${path}`;
}

/** A file-safe name for a site: "127.0.0.1_8080", "moodle.example.edu_formation". */
export function siteKey(siteUrl: string): string {
  const url = new URL(normalizeSiteUrl(siteUrl));
  const parts = [url.hostname, url.port, ...url.pathname.split("/")].filter((p) => p !== "");
  const key = parts
    .join("_")
    .replace(/[^A-Za-z0-9.-]/g, "_")
    .replace(/\.{2,}/g, "_");
  return key === "" ? "site" : key;
}
