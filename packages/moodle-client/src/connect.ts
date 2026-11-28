// packages/moodle-client/src/connect.ts
//
// The one connect flow; the CLI and the VS Code command only print and ask. beginConnect reads the
// site's public configuration (no token) and builds the launch address the person opens in their
// browser; finishConnect reads what they pasted, checks it against the passport of this attempt,
// asks Moodle who the token belongs to, and only then saves it. A failure saves nothing.
import { getPublicConfig, MoodleClient, type PublicConfig } from "./client.js";
import { getSiteInfo } from "./course.js";
import { MoodleError } from "./errors.js";
import { launchAddress, newPassport, readTokenAddress } from "./launch.js";
import type { MoodleSiteStore, SiteSummary } from "./site-store.js";
import { normalizeSiteUrl } from "./site-url.js";

export interface ConnectStart { siteUrl: string; config: PublicConfig; passport: string; launch: string }

export async function beginConnect(siteInput: string, fetchImpl?: typeof fetch): Promise<ConnectStart> {
  const siteUrl = normalizeSiteUrl(siteInput);
  const origin = new URL(siteUrl).origin;
  const config = await getPublicConfig(siteUrl, fetchImpl);
  if (!config.enablewebservices || !config.enablemobilewebservice) {
    throw new MoodleError(
      "mobile_service_off",
      `${origin} does not open its mobile service, which Studium connects through: ask the site's administrators to enable "Mobile web services" (the Moodle app needs it too).`,
    );
  }
  if (config.maintenanceenabled) throw new MoodleError("maintenance", `${origin} is in maintenance mode: try again once the site is back.`);
  const passport = newPassport();
  return { siteUrl, config, passport, launch: launchAddress(config, passport) };
}

export async function finishConnect(
  start: ConnectStart,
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
