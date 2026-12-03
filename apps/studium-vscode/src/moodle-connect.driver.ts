// moodle-connect.driver.ts — INT-STUDIUM-066, lot 1 (plan 2026-11-28-connecteur-moodle-lot1, task 6): what
// « Studium: Connect a Moodle site… » says, without VS Code. A phrase for each step and for each Moodle error code, in
// both languages; the address box's check; and no phrase that could hold a token or what the person pasted.
//   node_modules/.pnpm/node_modules/.bin/tsx apps/studium-vscode/src/moodle-connect.driver.ts
import { MoodleError, type MoodleErrorCode, type SiteSummary } from "@studium/moodle-client";
import { MOODLE_CATALOGUES, connectedMessage, moodleErrorMessage, moodlePrompts, pluginWaitingMessage, tokenPrompt, validateSiteAddress } from "./moodle-connect.js";
import type { Locale } from "./phrases.js";

const failures: string[] = [];
let checks = 0;
function expect(cond: boolean, msg: string) { checks++; if (!cond) failures.push(msg); }
const nbsp = (s: string) => s.replace(/[\xa0\u{202f}]/gu, " ");
const LOCALES: Locale[] = ["en", "fr"];

// Every code the package can raise, listed so that a code added there without a phrase here fails the type-check.
const CODES: Record<MoodleErrorCode, true> = {
  not_a_url: true, not_https: true, has_credentials: true, unreachable: true, timeout: true, redirected: true, not_moodle: true,
  mobile_service_off: true, maintenance: true, token_invalid: true, token_expired: true, access_denied: true, not_accessible: true,
  not_found: true, other_origin: true, too_large: true, not_an_address: true, passport_mismatch: true, moodle_error: true,
};
const CANARY = "CANARY-pasted-text-0123";

// One refusal line per code and language, never the error's own message.
for (const locale of LOCALES) {
  const seen = new Set<string>();
  for (const code of Object.keys(CODES) as MoodleErrorCode[]) {
    const line = moodleErrorMessage(new MoodleError(code, "message with " + CANARY, code === "moodle_error" ? "invalidfoo" : undefined), locale);
    expect(line.length > 30 && !line.includes("{") && !line.includes("}"), `${locale} ${code}: a complete line (got ${line})`);
    expect(!line.includes(CANARY), `${locale} ${code}: the error's message is not shown`);
    seen.add(line);
  }
  expect(seen.size === Object.keys(CODES).length, `${locale}: every code has its own line`);
  const other = moodleErrorMessage(new Error(CANARY), locale);
  expect(!other.includes(CANARY) && other.length > 20, `${locale}: an error of another kind is shown without its message (got ${other})`);
  expect(moodleErrorMessage(new MoodleError("moodle_error", "x", "invalidfoo"), locale).includes("invalidfoo"), `${locale}: Moodle's own errorcode is named`);
}
expect(moodleErrorMessage(new MoodleError("token_expired", "x"), "en").startsWith("Studium could not connect to Moodle:"), "the English line starts with the failure");
expect(nbsp(moodleErrorMessage(new MoodleError("token_expired", "x"), "fr")).startsWith("Studium n'a pas pu se connecter à Moodle :"), "the French line starts with the failure");

// The two catalogues hold the same keys, and no phrase has a place for a token or for what was pasted.
{
  const en = Object.keys(MOODLE_CATALOGUES.en).sort().join();
  const fr = Object.keys(MOODLE_CATALOGUES.fr).sort().join();
  expect(en === fr, "English and French have the same phrases");
  for (const locale of LOCALES) for (const [key, text] of Object.entries(MOODLE_CATALOGUES[locale])) {
    for (const name of [...text.matchAll(/\{([a-z_]+)\}/gi)].map((m) => m[1]!)) {
      expect(["site", "person", "release", "count", "error", "errorcode"].includes(name), `${locale} ${key}: placeholder {${name}} is not one of the allowed`);
    }
  }
}

// The address box: the package's rules, answered in the person's language, never with their input.
for (const locale of LOCALES) {
  expect(validateSiteAddress("https://moodle.example.edu/formation", locale) === undefined, `${locale}: an https address passes`);
  expect(validateSiteAddress("http://127.0.0.1:8080", locale) === undefined, `${locale}: the loopback address passes over http`);
  const plain = validateSiteAddress("http://moodle.example.edu", locale);
  expect(typeof plain === "string" && plain.includes("https://"), `${locale}: http is refused with a reason (got ${plain})`);
  const word = validateSiteAddress("moodle", locale);
  expect(typeof word === "string" && word.length > 20, `${locale}: a bare word is refused (got ${word})`);
  const creds = validateSiteAddress("https://user:" + CANARY + "@moodle.example.edu", locale);
  expect(typeof creds === "string" && !creds.includes(CANARY), `${locale}: an address with a password is refused without echoing it (got ${creds})`);
}

// The prompts.
for (const locale of LOCALES) {
  const prompts = moodlePrompts(locale);
  expect(prompts.addressPrompt.length > 20 && prompts.addressPlaceholder.startsWith("https://") && prompts.tokenPlaceholder.length > 5, `${locale}: the box texts exist`);
  const normal = tokenPrompt(2, locale);
  expect(normal.includes("Click here if the app does not open automatically."), `${locale}: the second box names what to right-click (got ${normal})`);
  expect(tokenPrompt(1, locale).length > normal.length && tokenPrompt(1, locale).startsWith(normal), `${locale}: a site that signs in with a password gets one more line`);
  expect(normal.includes("Cliquez ici si l'app ne s'ouvre pas automatiquement."), `${locale}: the second box also names the link as a Moodle in French shows it (got ${normal})`);
  const passwordSite = tokenPrompt(1, locale);
  expect(passwordSite.includes("Plugin not enabled or configured.") && passwordSite.includes("Plugin inactif ou pas configuré."), `${locale}: the added line names the error such a site may show first, as Moodle writes it in English and in French (got ${passwordSite})`);
  expect(passwordSite.includes("Log in") && passwordSite.includes("Connexion"), `${locale}: and says to sign in from that page, by the name of its link in both languages (got ${passwordSite})`);
  const wrongPaste = moodleErrorMessage(new MoodleError("not_an_address", "x"), locale);
  expect(wrongPaste.includes("Click here if the app does not open automatically.") && wrongPaste.includes("Cliquez ici si l'app ne s'ouvre pas automatiquement."), `${locale}: the refusal of a wrong paste names the link in English and in French (got ${wrongPaste})`);
}

// The success message: the site, the person, the expiry; the plugin and the missing functions only when there are some.
{
  const summary: SiteSummary = {
    siteUrl: "http://127.0.0.1:8080", siteName: "Dockerized_Moodle", fullname: "Tessa Teacher", username: "wsteacher", release: "5.3.1 (Build: 20261112)",
    route: "mobile", plugin: false, missingFunctions: [], connectedAt: "2026-11-28T10:00:00Z",
  };
  const en = connectedMessage(summary, "en");
  expect(en.includes("Dockerized_Moodle") && en.includes("Tessa Teacher") && en.includes("5.3.1") && en.includes("12 weeks"), `the English message names the site, the person, the release and the expiry (got ${en})`);
  expect(!/plugin|does not offer/.test(en), "no plugin line and no missing-function line when there are none");
  const fr = nbsp(connectedMessage(summary, "fr"));
  expect(fr.includes("Dockerized_Moodle") && fr.includes("Tessa Teacher") && fr.includes("12 semaines"), `and the French one (got ${fr})`);
  const more = connectedMessage({ ...summary, plugin: true, missingFunctions: ["mod_assign_get_assignments", "mod_page_get_pages_by_courses"] }, "en");
  expect(more.includes("plugin") && more.includes("2 of the functions"), `the plugin and the missing functions are said (got ${more})`);
  const control = connectedMessage({ ...summary, fullname: "Tessa\u{202e}Teacher\n" }, "en");
  expect(!control.includes("\u{202e}") && !control.includes("\n"), "a name with control characters is cleaned before it is shown");
}

// Lot 2, S6: the plugin route. Its phrases exist in both catalogues, hold no placeholder for a key, and the waiting
// message carries the code the plugin's page shows too.
{
  for (const locale of LOCALES) {
    for (const key of ["plugin_waiting", "connected_publishing"] as const) {
      const text = MOODLE_CATALOGUES[locale][key];
      expect(typeof text === "string" && text.length > 20, `${locale}: the phrase ${key} exists`);
      expect(!/\{(key|token|code|pasted)\}/i.test(text ?? ""), `${locale}: the phrase ${key} has no place for a key or a code`);
    }
    const waiting = nbsp(pluginWaitingMessage("1A2B-3C4D", locale));
    expect(waiting.includes("1A2B-3C4D"), `${locale}: the waiting message carries the code (got ${waiting})`);
    expect(waiting.length > 40 && !waiting.includes("{"), `${locale}: the waiting message is a complete line (got ${waiting})`);
  }
  const plugged: SiteSummary = {
    siteUrl: "http://127.0.0.1:8080", siteName: "Dockerized_Moodle", fullname: "Tessa Teacher", username: "wsteacher", release: "5.3.1 (Build: 20261112)",
    route: "plugin", plugin: true, missingFunctions: [], connectedAt: "2026-11-28T10:00:00Z",
  };
  const en = connectedMessage(plugged, "en");
  expect(en.includes("Dockerized_Moodle") && en.includes("Tessa Teacher") && en.includes("5.3.1"), `the plugin route's message names the site, the person and the release (got ${en})`);
  expect(!/cannot change anything/.test(en) && /hidden/.test(en), `it says what the assistant may now do, and that it stays hidden (got ${en})`);
  expect(!en.includes("12 weeks"), "it does not claim the lot 1 expiry of 12 weeks");
  expect(connectedMessage({ ...plugged, route: "mobile" }, "en").includes("cannot change anything"), "the mobile route's message is unchanged");
}

if (failures.length) {
  console.error(`FAIL — ${failures.length}/${checks} moodle-connect assertions failed:`);
  for (const f of failures) console.error("  - " + f);
  process.exit(1);
}
console.log(`OK — moodle-connect passed all ${checks} assertions.`);

// Review m6 (appended): a plugin-route connection that replaced a saved plugin-route key whose revocation failed says,
// in both languages, that the old key may still be live and how to revoke it by hand; otherwise nothing is added.
void (async () => {
  const later: string[] = [];
  const check = (cond: boolean, msg: string) => { if (!cond) later.push(msg); };
  const { previousKeyNotice } = await import("./moodle-connect.js");
  for (const locale of ["en", "fr"] as const) {
    const notice = nbsp(previousKeyNotice("not_revoked", locale));
    check(notice.length > 60 && !notice.includes("{"), `${locale}: the notice is a complete line (got ${notice})`);
    check(locale === "en" ? /may still be live/.test(notice) && /Security keys/.test(notice) : /peut-être/.test(notice) && /Clés de sécurité/.test(notice),
      `${locale}: it says the old key may still be live and where to revoke it (got ${notice})`);
    for (const outcome of ["none", "revoked", "gone", undefined] as const) {
      check(previousKeyNotice(outcome, locale) === "", `${locale}: nothing is added for ${String(outcome)}`);
    }
  }
  if (later.length) {
    console.error(`FAIL — ${later.length} moodle-connect review assertions failed:`);
    for (const f of later) console.error("  - " + f);
    process.exit(1);
  }
  console.log("OK — moodle-connect review assertions passed.");
})();

// Review m7 (appended): the waiting notice names its own Cancel button, the way to stop waiting when the person does not
// confirm on the Moodle page (Cancel there does not reach Studium).
{
  const en = nbsp(pluginWaitingMessage("1A2B-3C4D", "en"));
  const fr = nbsp(pluginWaitingMessage("1A2B-3C4D", "fr"));
  if (!/Cancel/.test(en) || !/Annuler/.test(fr) || !en.includes("1A2B-3C4D") || !fr.includes("1A2B-3C4D")) {
    console.error(`FAIL — the waiting notice names its Cancel button and keeps the code (got « ${en} » and « ${fr} »)`);
    process.exit(1);
  }
  console.log("OK — the waiting notice names its Cancel button.");
}

// e2e F9 (appended): a site that has the plugin with its connection switch off falls back to the mobile route; the
// person is told in one line, in both languages, that the administrators switched connections off and Studium only reads.
void (async () => {
  const { pluginConnectOffMessage } = await import("./moodle-connect.js");
  const en = nbsp(pluginConnectOffMessage("en"));
  const fr = nbsp(pluginConnectOffMessage("fr"));
  const ok = /Studium plugin/.test(en) && /switched connections off/.test(en) && /reading only/.test(en) && !en.includes("\n")
    && /plugin Studium/.test(fr) && /désactivé les connexions/.test(fr) && /lecture seule/.test(fr) && !fr.includes("\n");
  if (!ok) {
    console.error(`FAIL — the switched-off notice says the plugin is there, connections are off, reading only (got « ${en} » and « ${fr} »)`);
    process.exit(1);
  }
  console.log("OK — the switched-off notice is said in both languages.");
})();

// Docs item b of the e2e repairs (appended): the previous key is revoked by hand on the plugin's page or by an
// administrator, not under Preferences, Security keys, which lists keys only to people allowed to create them.
void (async () => {
  const { previousKeyNotice } = await import("./moodle-connect.js");
  const en = nbsp(previousKeyNotice("not_revoked", "en"));
  const fr = nbsp(previousKeyNotice("not_revoked", "fr"));
  const ok = en.includes("/local/studium/keys.php") && en.includes("Your Studium connections on this site") && en.includes("Manage tokens")
    && !/reset the older key/.test(en)
    && fr.includes("/local/studium/keys.php") && fr.includes("Gérer les jetons")
    && !/réinitialisez la plus ancienne clé/.test(fr);
  if (!ok) {
    console.error(`FAIL — the notice names the plugin page and the administrators' page (got « ${en} » and « ${fr} »)`);
    process.exit(1);
  }
  console.log("OK — the notice names where the previous key is revoked by hand.");
})();
