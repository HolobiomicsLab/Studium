// packages/moodle-client/src/site-url.ts
//
// The rules a Moodle site address follows before Studium sends it anything (spec N1): https only,
// http only for the loopback address 127.0.0.1 (a local test site); no user:password@ in it; the
// query, the fragment and the trailing slash dropped, so one site has one address.
import { createHash } from "node:crypto";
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

/** Lower-case letters, digits, dots and hyphens, without "..": a key part that reads back as itself. */
const PLAIN_PART = /^(?!.*\.\.)[a-z0-9.-]+$/;
const DEVICE_NAME = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$/i;
const MAX_PLAIN_KEY = 100;
const HASHED_READABLE = 80;

/**
 * A file-safe name for a site, one per normalized address: "127.0.0.1_8080", "moodle.example.edu_formation".
 *
 * That plain form (host, port, path segments joined by "_") reads back as one address only when the host and every
 * segment are lower-case letters, digits, dots and hyphens, no segment is all digits (it would read as a port), the
 * scheme is the one the host implies (http for 127.0.0.1, https otherwise) and it is short. Any other address
 * ("/x_y", "/8443", "/Formation", https on 127.0.0.1...) gets the same readable start followed by "~" and 12 hex of the
 * sha256 of its normalized address, so two addresses never share a file, even where letter case is ignored.
 */
export function siteKey(siteUrl: string): string {
  const site = normalizeSiteUrl(siteUrl);
  const url = new URL(site);
  const segments = url.pathname.split("/").slice(1);
  if (segments.length === 1 && segments[0] === "") segments.length = 0;
  const plain = [url.hostname, url.port, ...segments].filter((p) => p !== "").join("_");
  const isPlain =
    PLAIN_PART.test(url.hostname) && !DEVICE_NAME.test(url.hostname) &&
    url.protocol === (url.hostname === "127.0.0.1" ? "http:" : "https:") &&
    segments.every((s) => PLAIN_PART.test(s) && !/^[0-9]+$/.test(s)) &&
    plain.length <= MAX_PLAIN_KEY;
  if (isPlain) return plain;
  const readable = plain.replace(/[^A-Za-z0-9.-]/g, "_").replace(/\.{2,}/g, "_").slice(0, HASHED_READABLE) || "site";
  return `${readable}~${createHash("sha256").update(site).digest("hex").slice(0, 12)}`;
}
