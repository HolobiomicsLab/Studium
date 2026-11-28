// packages/moodle-client/src/site-store.ts
//
// The token file: one file per connected site, <root>/<site key>.json, schema "studium/moodle-site/1".
// The folder is 0700 and the file 0600, written whole to a temporary file and then renamed into place
// (as pseudonym-secret.ts does), so no reader ever finds half a file. The store is the one way to the
// token: open() hands back a client that holds it; list() returns summaries that carry none.
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MoodleClient } from "./client.js";
import { READ_FUNCTIONS, type SiteInfo } from "./course.js";
import { MOBILE_SERVICE } from "./launch.js";
import { PLUGIN_SERVICE } from "./plugin.js";
import { normalizeSiteUrl, siteKey } from "./site-url.js";

export const SITE_SCHEMA = "studium/moodle-site/1";
export const PLUGIN_FUNCTION = "local_studium_get_info";

/** How the key was obtained: lot 1's mobile service, or the plugin local_studium's own service (lot 2). */
export type Route = "mobile" | "plugin";

export interface SiteSummary {
  siteUrl: string;
  siteName: string;
  fullname: string;
  username: string;
  release: string;
  route: Route;
  plugin: boolean;
  missingFunctions: string[];
  connectedAt: string;
}

interface SiteFile {
  schema: typeof SITE_SCHEMA;
  siteUrl: string;
  token: string;
  service: string;
  route: Route;
  connectedAt: string;
  info: SiteInfo;
}

export function moodleStoreRoot(studiumHome: string): string {
  return join(studiumHome, "moodle");
}

function isSiteFile(value: unknown): value is SiteFile {
  const v = value as Partial<SiteFile> | null;
  return (
    v !== null && typeof v === "object" && v.schema === SITE_SCHEMA && typeof v.siteUrl === "string" && typeof v.token === "string" &&
    typeof v.connectedAt === "string" && v.info !== null && typeof v.info === "object" && Array.isArray(v.info.functions)
  );
}

function summarize(file: SiteFile): SiteSummary {
  const functions = new Set(file.info.functions);
  return {
    siteUrl: file.siteUrl,
    siteName: file.info.siteName,
    fullname: file.info.fullname,
    username: file.info.username,
    release: file.info.release,
    route: file.route === "plugin" ? "plugin" : "mobile",
    plugin: functions.has(PLUGIN_FUNCTION),
    missingFunctions: READ_FUNCTIONS.filter((f) => !functions.has(f)),
    connectedAt: file.connectedAt,
  };
}

export class MoodleSiteStore {
  readonly #root: string;

  constructor(root: string) {
    this.#root = root;
  }

  #path(siteUrl: string): string {
    return join(this.#root, `${siteKey(siteUrl)}.json`);
  }

  #read(path: string): SiteFile | null {
    try {
      const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
      return isSiteFile(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  list(): SiteSummary[] {
    if (!existsSync(this.#root)) return [];
    return readdirSync(this.#root)
      .filter((name) => name.endsWith(".json"))
      .sort()
      .map((name) => this.#read(join(this.#root, name)))
      .filter((f): f is SiteFile => f !== null)
      .map(summarize);
  }

  open(siteUrl: string, fetchImpl?: typeof fetch): { client: MoodleClient; info: SiteInfo } | null {
    const found = this.#fileOf(siteUrl);
    if (found === null) return null;
    const { file } = found;
    const site = file.siteUrl;
    const client = new MoodleClient(fetchImpl === undefined ? { siteUrl: site, token: file.token } : { siteUrl: site, token: file.token, fetch: fetchImpl });
    return { client, info: file.info };
  }

  /** The saved file of exactly this site (its stored siteUrl is the address asked), or null. */
  #fileOf(siteUrl: string): { path: string; file: SiteFile } | null {
    let site: string;
    try {
      site = normalizeSiteUrl(siteUrl);
    } catch {
      return null;
    }
    const path = this.#path(site);
    const file = this.#read(path);
    return file === null || file.siteUrl !== site ? null : { path, file };
  }

  /** The summary of a saved site, or null. */
  summary(siteUrl: string): SiteSummary | null {
    const found = this.#fileOf(siteUrl);
    return found === null ? null : summarize(found.file);
  }

  save(siteUrl: string, token: string, info: SiteInfo, route: Route = "mobile"): string {
    const site = normalizeSiteUrl(siteUrl);
    mkdirSync(this.#root, { recursive: true, mode: 0o700 });
    if (process.platform !== "win32") chmodSync(this.#root, 0o700);
    const service = route === "plugin" ? PLUGIN_SERVICE : MOBILE_SERVICE;
    const content: SiteFile = { schema: SITE_SCHEMA, siteUrl: site, token, service, route, connectedAt: new Date().toISOString(), info };
    const path = this.#path(site);
    const pending = join(this.#root, `.${siteKey(site)}.${randomBytes(6).toString("hex")}.tmp`);
    try {
      writeFileSync(pending, `${JSON.stringify(content, null, 2)}\n`, { mode: 0o600, flag: "wx" });
      renameSync(pending, path);
    } finally {
      rmSync(pending, { force: true });
    }
    return path;
  }

  /** Deletes the file of exactly this site; false when none is saved for this address. */
  remove(siteUrl: string): boolean {
    const found = this.#fileOf(siteUrl);
    if (found === null) return false;
    rmSync(found.path);
    return true;
  }
}
