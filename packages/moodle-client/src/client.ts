// packages/moodle-client/src/client.ts
//
// The only code that sends a token to Moodle. REST calls go to <site>/webservice/rest/server.php as a
// POST form (wstoken in the body, moodlewsrestformat=json); downloads go to the same origin, under
// /webservice/pluginfile.php only, the token in the POST body as "token" (both accepted by Moodle
// 5.3.1, probed). No redirect is followed (spec N1): a 3xx is an error naming the target origin.
// The token sits in a private field: JSON.stringify and util.inspect show the site only, and no
// error message carries it.
import { MoodleError, codeForMoodleErrorcode, safeErrorcode } from "./errors.js";
import { normalizeSiteUrl } from "./site-url.js";

/** The time limit of a REST call, the whole exchange (the answer read to its end) included. */
export const DEFAULT_TIMEOUT_MS = 30_000;
/** The time limit of one file download, read to its end: 10 minutes, so 50 MiB arrives at about 90 KB/s. */
export const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;
/** The largest REST answer read: past it, too_large (a course listing is a few hundred kilobytes). */
export const MAX_REST_BYTES = 20 * 1024 * 1024;

type Param = string | number | readonly (string | number)[];

export interface PublicConfig {
  wwwroot: string;
  sitename: string;
  typeoflogin: number;
  launchurl: string;
  enablewebservices: boolean;
  enablemobilewebservice: boolean;
  maintenanceenabled: boolean;
}

/** One HTTP request with the package's rules: no redirect, a timeout, errors that name the origin only. */
async function send(fetchImpl: typeof fetch, url: string, init: RequestInit, timeoutMs: number, what: string): Promise<Response> {
  const origin = new URL(url).origin;
  let res: Response;
  try {
    res = await fetchImpl(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    const name = (e as { name?: string } | null)?.name;
    if (name === "TimeoutError" || name === "AbortError") {
      throw new MoodleError("timeout", `${origin} did not answer ${what} within ${seconds(timeoutMs)}.`);
    }
    throw new MoodleError("unreachable", `${origin} could not be reached (${what}): check the address and the network.`);
  }
  if (res.status >= 300 && res.status < 400) {
    const location = res.headers.get("location");
    let target = "another address";
    if (location !== null) {
      try {
        target = new URL(location, url).origin;
      } catch {
        // an unreadable Location: the message names no target
      }
    }
    await res.body?.cancel();
    throw new MoodleError("redirected", `${origin} redirected ${what} to ${target}; Studium follows no redirect. Check that the address is the Moodle site's own.`);
  }
  return res;
}

function notMoodle(origin: string, what: string): MoodleError {
  return new MoodleError("not_moodle", `${origin} did not answer ${what} as Moodle does: is this the address of a Moodle site?`);
}

function errorFromBody(body: unknown, origin: string, what: string): MoodleError | null {
  if (body === null || typeof body !== "object" || Array.isArray(body)) return null;
  const errorcode = safeErrorcode((body as { errorcode?: unknown }).errorcode);
  if (errorcode === "") return null;
  const code = codeForMoodleErrorcode(errorcode);
  const plain: Partial<Record<typeof code, string>> = {
    token_invalid: "the connection key is not valid any more",
    token_expired: "the connection key has expired",
    access_denied: "this function is not open to this connection",
    not_accessible: "this item is not accessible to this person",
    not_found: "nothing was found",
  };
  // The plugin's invalidinput names the field in its message (« name », in English and French alike): kept when it is a
  // plain field name, so the person learns which value was refused. Nothing else of Moodle's message is repeated.
  const field = errorcode === "invalidinput" ? /«\s*([a-z0-9_]{1,32})\s*»/.exec(String((body as { message?: unknown; error?: unknown }).message ?? (body as { error?: unknown }).error ?? ""))?.[1] : undefined;
  if (field !== undefined) return new MoodleError(code, `${origin} refused ${what}: the value of ${field} is not valid (${errorcode}).`, errorcode);
  // invalidquestion's $a is the 1-based position of the refused question (0: none, 101: too many), first number of
  // the message in English and French alike.
  const position = errorcode === "invalidquestion" ? /(\d{1,3})/.exec(String((body as { message?: unknown }).message ?? ""))?.[1] : undefined;
  if (position !== undefined) {
    return new MoodleError(code, `${origin} refused ${what}: Moodle cannot take question ${position} (0: no question; 101: more than 100) (${errorcode}).`, errorcode);
  }
  return new MoodleError(code, `${origin} refused ${what}: ${plain[code] ?? "Moodle answered"} (${errorcode}).`, errorcode);
}

/** The time limit a request was given, as its message says it. */
const seconds = (timeoutMs: number): string => (timeoutMs < 1000 ? `${timeoutMs} ms` : `${Math.round(timeoutMs / 1000)} s`);

/** The whole body, at most maxBytes (else the error tooLarge gives); a failure while reading is a MoodleError. */
async function readBody(res: Response, maxBytes: number, origin: string, what: string, timeoutMs: number, tooLarge: () => MoodleError): Promise<Uint8Array> {
  const declared = Number(res.headers.get("content-length"));
  if (res.headers.has("content-length") && Number.isFinite(declared) && declared > maxBytes) {
    await res.body?.cancel().catch(() => undefined);
    throw tooLarge();
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  if (res.body !== null) {
    const reader = res.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw tooLarge();
        }
        chunks.push(value);
      }
    } catch (e) {
      if (e instanceof MoodleError) throw e;
      const name = (e as { name?: string } | null)?.name;
      if (name === "TimeoutError" || name === "AbortError") {
        throw new MoodleError("timeout", `${origin} did not finish answering ${what} within ${seconds(timeoutMs)}.`);
      }
      throw new MoodleError("unreachable", `The connection to ${origin} was cut while it answered ${what}: try again.`);
    }
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return bytes;
}

async function readJson(res: Response, origin: string, what: string, timeoutMs: number): Promise<unknown> {
  const tooLarge = () => new MoodleError("too_large", `${origin} answered ${what} with more than ${MAX_REST_BYTES} bytes; Studium did not read it.`);
  const bytes = await readBody(res, MAX_REST_BYTES, origin, what, timeoutMs, tooLarge);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw notMoodle(origin, what);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw notMoodle(origin, what);
  }
}

export class MoodleClient {
  readonly siteUrl: string;
  readonly #token: string;
  readonly #fetch: typeof fetch;
  readonly #timeoutMs: number;
  readonly #downloadTimeoutMs: number;

  /** timeoutMs bounds a REST call (DEFAULT_TIMEOUT_MS), downloadTimeoutMs one file download (DOWNLOAD_TIMEOUT_MS). */
  constructor(opts: { siteUrl: string; token: string; fetch?: typeof fetch; timeoutMs?: number; downloadTimeoutMs?: number }) {
    this.siteUrl = normalizeSiteUrl(opts.siteUrl);
    this.#token = opts.token;
    this.#fetch = opts.fetch ?? globalThis.fetch;
    this.#timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.#downloadTimeoutMs = opts.downloadTimeoutMs ?? DOWNLOAD_TIMEOUT_MS;
  }

  get #origin(): string {
    return new URL(this.siteUrl).origin;
  }

  async call<T>(wsfunction: string, params: Record<string, Param> = {}): Promise<T> {
    const body = new URLSearchParams();
    body.set("wstoken", this.#token);
    body.set("wsfunction", wsfunction);
    body.set("moodlewsrestformat", "json");
    // Moodle's filters (FilterCodes, multilang...) run on a web service answer only when asked, and then for the
    // connected account, as the person sees the course; off, a Label comes back with its filter markup unread (trial
    // report of 2026-11-29, point 10). The Moodle app asks the same. Removed from the parameters by the server.
    body.set("moodlewssettingfilter", "1");
    for (const [key, value] of Object.entries(params)) {
      if (Array.isArray(value)) value.forEach((v, i) => body.append(`${key}[${i}]`, String(v)));
      else body.append(key, String(value));
    }
    const res = await send(
      this.#fetch,
      `${this.siteUrl}/webservice/rest/server.php`,
      { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString() },
      this.#timeoutMs,
      wsfunction,
    );
    if (!res.ok) {
      await res.body?.cancel();
      throw notMoodle(this.#origin, wsfunction);
    }
    const data = await readJson(res, this.#origin, wsfunction, this.#timeoutMs);
    const error = errorFromBody(data, this.#origin, wsfunction);
    if (error !== null) throw error;
    return data as T;
  }

  async download(fileUrl: string, maxBytes: number): Promise<{ bytes: Uint8Array; mimetype: string | null }> {
    const what = "a file download";
    let target: URL;
    try {
      target = new URL(fileUrl);
    } catch {
      throw new MoodleError("other_origin", `A file is downloaded only from ${this.#origin}, under /webservice/pluginfile.php.`);
    }
    const prefix = `${new URL(this.siteUrl).pathname.replace(/\/$/, "")}/webservice/pluginfile.php/`;
    const rawPath = fileUrl.slice(target.origin.length).split(/[?#]/)[0] ?? "";
    if (target.origin !== this.#origin || !target.pathname.startsWith(prefix) || /(^|\/)\.\.?(\/|$)/.test(rawPath) || /%2e%2e/i.test(rawPath)) {
      throw new MoodleError("other_origin", `A file is downloaded only from ${this.#origin}, under /webservice/pluginfile.php.`);
    }
    const res = await send(
      this.#fetch,
      `${target.origin}${target.pathname}`,
      { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: this.#token }).toString() },
      this.#downloadTimeoutMs,
      what,
    );
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      throw new MoodleError(res.status === 404 ? "not_found" : "not_moodle", `${this.#origin} answered ${what} with HTTP ${res.status}.`);
    }
    const mimetype = res.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() || null;
    const tooLarge = () => new MoodleError("too_large", `${this.#origin}: the file is larger than ${maxBytes} bytes; it was not downloaded.`);
    const bytes = await readBody(res, maxBytes, this.#origin, what, this.#downloadTimeoutMs, tooLarge);
    if (mimetype === "application/json") {
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(new TextDecoder().decode(bytes));
      } catch {
        // a JSON file that does not parse is still a file
      }
      const error = errorFromBody(parsed, this.#origin, what);
      if (error !== null) throw error;
    }
    return { bytes, mimetype };
  }

  /** POST multipart to <site>/webservice/upload.php: the token, filearea=draft, itemid=0 and the file, into a new draft
   *  area of the person (what the plugin's write functions take as draftitemid). Same origin, no redirect, the download
   *  time limit; the token is a field of the body, never in the address. An answer that is not a JSON array of one file
   *  record with its itemid is not_moodle; a JSON error keeps its code. */
  async uploadDraft(bytes: Uint8Array, filename: string): Promise<{ itemId: number; filename: string }> {
    const what = "the file upload";
    const form = new FormData();
    form.set("token", this.#token);
    form.set("filearea", "draft");
    form.set("itemid", "0");
    form.set("file_1", new Blob([new Uint8Array(bytes)], { type: "application/octet-stream" }), filename);
    const res = await send(this.#fetch, `${this.siteUrl}/webservice/upload.php`, { method: "POST", body: form }, this.#downloadTimeoutMs, what);
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      throw notMoodle(this.#origin, what);
    }
    const data = await readJson(res, this.#origin, what, this.#downloadTimeoutMs);
    const error = errorFromBody(data, this.#origin, what);
    if (error !== null) throw error;
    const record = Array.isArray(data) && data.length === 1 ? (data[0] as { itemid?: unknown; filename?: unknown } | null) : null;
    const itemId = Number(record?.itemid);
    if (record === null || typeof record !== "object" || !Number.isSafeInteger(itemId) || itemId <= 0) throw notMoodle(this.#origin, what);
    return { itemId, filename: typeof record.filename === "string" ? record.filename : filename };
  }

  toJSON(): { siteUrl: string } {
    return { siteUrl: this.siteUrl };
  }

  toString(): string {
    return `MoodleClient(${this.siteUrl})`;
  }

  [Symbol.for("nodejs.util.inspect.custom")](): string {
    return `MoodleClient { siteUrl: ${JSON.stringify(this.siteUrl)} }`;
  }
}

/** One function called without a token through <site>/lib/ajax/service-nologin.php (a POST of one JSON call, the
 *  arguments in the body, only the function's name in the address). Resolves Moodle's answer to it: its data, or the
 *  errorcode it refused with, from the array of a known function or from the bare object Moodle answers for an unknown
 *  one. Anything else is not_moodle. Internal to the package. */
export async function callNoLogin(
  siteUrl: string,
  methodname: string,
  args: Record<string, unknown>,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<{ ok: true; data: unknown } | { ok: false; errorcode: string }> {
  const site = normalizeSiteUrl(siteUrl);
  const origin = new URL(site).origin;
  const res = await send(
    fetchImpl,
    `${site}/lib/ajax/service-nologin.php?info=${methodname}`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify([{ index: 0, methodname, args }]) },
    DEFAULT_TIMEOUT_MS,
    methodname,
  );
  if (!res.ok) {
    await res.body?.cancel();
    throw notMoodle(origin, methodname);
  }
  const body = await readJson(res, origin, methodname, DEFAULT_TIMEOUT_MS);
  // An unknown function (a site without the plugin, say) answers HTTP 200 with a bare object carrying its errorcode,
  // not an array (Moodle 5.3.1, external_api.php:191): a refusal, not a sign that this is not Moodle.
  if (body !== null && typeof body === "object" && !Array.isArray(body)) {
    const errorcode = safeErrorcode((body as { errorcode?: unknown }).errorcode);
    if (typeof (body as { errorcode?: unknown }).errorcode === "string" && errorcode !== "") return { ok: false, errorcode };
    throw notMoodle(origin, methodname);
  }
  const first = Array.isArray(body) ? (body[0] as { error?: unknown; data?: unknown; exception?: { errorcode?: unknown } } | undefined) : undefined;
  if (first === undefined || first === null || typeof first !== "object" || typeof first.error !== "boolean") throw notMoodle(origin, methodname);
  if (first.error) return { ok: false, errorcode: safeErrorcode(first.exception?.errorcode) };
  return { ok: true, data: first.data };
}

/** The site's public configuration, read without a token (tool_mobile_get_public_config). */
export async function getPublicConfig(siteUrl: string, fetchImpl: typeof fetch = globalThis.fetch): Promise<PublicConfig> {
  const site = normalizeSiteUrl(siteUrl);
  const origin = new URL(site).origin;
  const what = "tool_mobile_get_public_config";
  const answer = await callNoLogin(site, what, {}, fetchImpl);
  const data = answer.ok ? (answer.data as Record<string, unknown> | null | undefined) : undefined;
  if (data === undefined || data === null || typeof data !== "object" || typeof data.wwwroot !== "string" || typeof data.launchurl !== "string") {
    throw notMoodle(origin, what);
  }
  return {
    wwwroot: data.wwwroot,
    sitename: typeof data.sitename === "string" ? data.sitename : "",
    typeoflogin: Number(data.typeoflogin),
    launchurl: data.launchurl,
    enablewebservices: Number(data.enablewebservices) === 1,
    enablemobilewebservice: Number(data.enablemobilewebservice) === 1,
    maintenanceenabled: Number(data.maintenanceenabled) === 1,
  };
}
