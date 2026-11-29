// packages/moodle-client/src/connect.ts
//
// The one connect flow; the CLI and the VS Code command only print and ask. beginConnect reads the
// site's public configuration (no token) and builds the launch address the person opens in their
// browser; finishConnect reads what they pasted, checks it against the passport of this attempt,
// asks Moodle who the token belongs to, and only then saves it. A failure saves nothing.
//
// The plugin route (lot 2, the lead's amendment A1), chosen with {route: "auto"} when the site has the plugin
// local_studium with connections on: finishPluginConnect listens on the loopback, opens the plugin's connect page with
// a state and a challenge (base64url of the sha256 of a verifier that stays in this process), takes back a one-time
// code, exchanges it with the verifier through service-nologin.php, and saves the key of the plugin's service. The
// key is only ever in the body of that exchange's answer: never in an address, never on the loopback.
import { createHash, randomBytes } from "node:crypto";
import { callNoLogin, getPublicConfig, MoodleClient, type PublicConfig } from "./client.js";
import { getSiteInfo } from "./course.js";
import { MoodleError } from "./errors.js";
import { launchAddress, newPassport, readTokenAddress } from "./launch.js";
import { listenForCode } from "./loopback.js";
import { getPluginPublicInfo, PLUGIN_FUNCTIONS, revokeToken, type PluginPublicInfo } from "./plugin.js";
import { PLUGIN_FUNCTION, type MoodleSiteStore, type SiteSummary } from "./site-store.js";
import { normalizeSiteUrl } from "./site-url.js";

export interface MobileStart { route: "mobile"; siteUrl: string; config: PublicConfig; passport: string; launch: string }
/** code: the first 8 hexadecimal characters of the state as XXXX-XXXX, which the plugin's page shows too. */
export interface PluginStart { route: "plugin"; siteUrl: string; config: PublicConfig; plugin: PluginPublicInfo; state: string; code: string }
export type ConnectStart = MobileStart | PluginStart;

/** What became of the plugin-route key this site had saved, when a plugin-route connection replaced it (review m6):
 *  none, there was none (or it was a key of the mobile route, which is the Moodle app's too and is left alone);
 *  revoked at Moodle; gone, Moodle had already dropped it; not_revoked, the revocation failed and it may still be live. */
export type PreviousKey = "none" | "revoked" | "gone" | "not_revoked";

/** How long finishPluginConnect waits for the person to confirm in the browser. */
export const PLUGIN_CONNECT_TIMEOUT_MS = 10 * 60_000;

/** Reads the site's public configuration. With {route: "auto"}, it then reads the plugin's public information and
 *  takes the plugin route when the plugin answers with connections on (web services must be on; the mobile service
 *  need not be). Otherwise, and with no option or {route: "mobile"}, lot 1's route and its checks. */
export function beginConnect(siteInput: string, fetchImpl?: typeof fetch, opts?: { route?: "mobile" }): Promise<MobileStart>;
export function beginConnect(siteInput: string, fetchImpl: typeof fetch | undefined, opts: { route: "auto" | "mobile" }): Promise<ConnectStart>;
export async function beginConnect(siteInput: string, fetchImpl?: typeof fetch, opts: { route?: "auto" | "mobile" } = {}): Promise<ConnectStart> {
  const siteUrl = normalizeSiteUrl(siteInput);
  const origin = new URL(siteUrl).origin;
  const config = await getPublicConfig(siteUrl, fetchImpl);
  if (opts.route === "auto") {
    const plugin = await getPluginPublicInfo(siteUrl, fetchImpl);
    if (plugin !== null && plugin.connectEnabled) {
      if (!config.enablewebservices) {
        throw new MoodleError("mobile_service_off", `${origin} does not open its web services, which Studium connects through: ask the site's administrators to enable them.`);
      }
      if (config.maintenanceenabled) throw new MoodleError("maintenance", `${origin} is in maintenance mode: try again once the site is back.`);
      const state = randomBytes(16).toString("hex");
      return { route: "plugin", siteUrl, config, plugin, state, code: `${state.slice(0, 4)}-${state.slice(4, 8)}`.toUpperCase() };
    }
  }
  if (!config.enablewebservices || !config.enablemobilewebservice) {
    throw new MoodleError(
      "mobile_service_off",
      `${origin} does not open its mobile service, which Studium connects through: ask the site's administrators to enable "Mobile web services" (the Moodle app needs it too).`,
    );
  }
  if (config.maintenanceenabled) throw new MoodleError("maintenance", `${origin} is in maintenance mode: try again once the site is back.`);
  checkLaunchUrl(config.launchurl, siteUrl);
  const passport = newPassport();
  return { route: "mobile", siteUrl, config, passport, launch: launchAddress(config, passport) };
}

/** The launch address comes from the site's public configuration and is opened in the person's browser: it must be on
 *  the site's own origin, under the same scheme rule (https, http for 127.0.0.1 only). The refusal never quotes it. */
function checkLaunchUrl(launchurl: string, siteUrl: string): void {
  const origin = new URL(siteUrl).origin;
  let ok = false;
  try {
    const url = new URL(launchurl);
    ok = url.origin === origin && (url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "127.0.0.1")) &&
      url.username === "" && url.password === "";
  } catch {
    // not an address: refused below
  }
  if (!ok) {
    throw new MoodleError(
      "other_origin",
      `${origin} gives a sign-in page that is not on its own address: Studium does not open it. Ask the site's administrators to check the mobile app settings.`,
    );
  }
}

export async function finishConnect(
  start: MobileStart,
  pasted: string,
  store: MoodleSiteStore,
  fetchImpl?: typeof fetch,
): Promise<{ summary: SiteSummary; file: string }> {
  const token = readTokenAddress(pasted, start.config.wwwroot, start.passport);
  const client = new MoodleClient(fetchImpl === undefined ? { siteUrl: start.siteUrl, token } : { siteUrl: start.siteUrl, token, fetch: fetchImpl });
  const info = await getSiteInfo(client);
  const file = store.save(start.siteUrl, token, info);
  const summary = store.summary(start.siteUrl);
  if (summary === null) throw new MoodleError("moodle_error", `The connection to ${new URL(start.siteUrl).origin} was saved but cannot be read back.`);
  return { summary, file };
}

/** The plugin route: listens on 127.0.0.1, calls open(<connect page>?port=&state=&challenge=), waits for the callback
 *  (PLUGIN_CONNECT_TIMEOUT_MS by default), exchanges the code with the verifier, then asks Moodle who the key belongs
 *  to: refused, nothing saved, unless its functions include local_studium_get_info. Saves with route "plugin". The key
 *  never leaves the package; a refused exchange is moodle_error with moodleErrorcode invalidcode. A plugin-route key
 *  already saved for this site is revoked first, best effort (previousKey says how it went; a failure does not block). */
export async function finishPluginConnect(
  start: PluginStart,
  store: MoodleSiteStore,
  opts: { open(url: string): void | Promise<void>; timeoutMs?: number; signal?: AbortSignal; fetch?: typeof fetch },
): Promise<{ summary: SiteSummary; file: string; previousKey: PreviousKey }> {
  const origin = new URL(start.siteUrl).origin;
  const verifier = randomBytes(32).toString("hex");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const timeoutMs = opts.timeoutMs ?? PLUGIN_CONNECT_TIMEOUT_MS;
  const listener = await listenForCode(opts.signal === undefined ? { state: start.state, timeoutMs } : { state: start.state, timeoutMs, signal: opts.signal });
  let code: string;
  try {
    const address = new URL(start.plugin.connectUrl);
    address.searchParams.set("port", String(listener.port));
    address.searchParams.set("state", start.state);
    address.searchParams.set("challenge", challenge);
    await opts.open(address.toString());
    code = await listener.code;
  } finally {
    await listener.close();
  }
  const exchanged = await callNoLogin(start.siteUrl, PLUGIN_FUNCTIONS.exchange, { code, verifier }, opts.fetch);
  const token = exchanged.ok ? (exchanged.data as { token?: unknown } | null | undefined)?.token : undefined;
  if (!exchanged.ok) {
    throw new MoodleError("moodle_error", `${origin} refused the connection code (${exchanged.errorcode || "no errorcode"}): nothing was saved. Connect again.`, exchanged.errorcode || undefined);
  }
  if (typeof token !== "string" || !/^[A-Za-z0-9]{16,128}$/.test(token)) {
    throw new MoodleError("not_moodle", `${origin} did not answer ${PLUGIN_FUNCTIONS.exchange} as the Studium plugin does: nothing was saved.`);
  }
  const client = new MoodleClient(opts.fetch === undefined ? { siteUrl: start.siteUrl, token } : { siteUrl: start.siteUrl, token, fetch: opts.fetch });
  const info = await getSiteInfo(client);
  if (!info.functions.includes(PLUGIN_FUNCTION)) {
    throw new MoodleError("access_denied", `The key ${origin} gave does not open the Studium plugin's functions: nothing was saved. Ask the site's administrators to check the plugin's service.`);
  }
  const previousKey = await revokeSavedPluginKey(start.siteUrl, store, opts.fetch);
  let file: string;
  try {
    file = store.save(start.siteUrl, token, info, "plugin");
  } catch (error) {
    // The old key may be revoked by now: do not leave the new one live and unsaved (best effort, the failure stands).
    await revokeToken(client).catch(() => undefined);
    throw error;
  }
  const summary = store.summary(start.siteUrl);
  if (summary === null) throw new MoodleError("moodle_error", `The connection to ${origin} was saved but cannot be read back.`);
  return { summary, file, previousKey };
}

/** Revokes the plugin-route key saved for this site, if any, before a new one replaces it; never throws. */
async function revokeSavedPluginKey(siteUrl: string, store: MoodleSiteStore, fetchImpl?: typeof fetch): Promise<PreviousKey> {
  if (store.summary(siteUrl)?.route !== "plugin") return "none";
  try {
    const opened = store.open(siteUrl, fetchImpl);
    if (opened === null) return "not_revoked";
    return (await revokeToken(opened.client)) > 0 ? "revoked" : "gone";
  } catch (error) {
    // Moodle already refuses the key (revoked, or past its 12 weeks): nothing is left to revoke.
    if (error instanceof MoodleError && (error.code === "token_invalid" || error.code === "token_expired")) return "gone";
    return "not_revoked";
  }
}
