// moodle-connect.ts — INT-STUDIUM-066, lot 1 (plan 2026-11-28-connecteur-moodle-lot1, task 6): what « Studium: Connect a
// Moodle site… » says, kept apart from VS Code so the driver tests it. extension.ts wires it: the two input boxes, the
// browser, and the call to the connect flow of @studium/moodle-client (beginConnect, finishConnect), the same one the
// terminal command uses. No phrase has a placeholder for a token or for what the person pasted, and an error is shown
// by its code, never by its message.
import { MoodleError, normalizeSiteUrl, type MoodleErrorCode, type PreviousKey, type SiteSummary } from "@studium/moodle-client";
import { shownText } from "@studium/lesson-panel/shown-text";
import { frenchSpacing, type Locale, type PhraseParams } from "./phrases.js";

const EN = {
  address_prompt: "Address of your Moodle site (for example https://moodle.your-university.edu)",
  address_placeholder: "https://moodle.your-university.edu",
  token_prompt: "A browser page opens on your Moodle: sign in if asked, then right-click the link « Click here if the app does not open automatically. » (on a Moodle in French: « Cliquez ici si l'app ne s'ouvre pas automatiquement. »), copy the link address, and paste it here. Nothing you paste is shown or sent to your assistant.",
  token_prompt_password_login: " If the page shows « Plugin not enabled or configured. » instead (in French: « Plugin inactif ou pas configuré. »), sign out of Moodle if you are signed in, then choose Log in (Connexion) at the top right and sign in: Moodle then shows the link. Your password is typed in the browser, never here.",
  token_placeholder: "Paste the copied link here",
  connected: "Studium is connected to {site} as {person} (Moodle {release}). The key is valid until it expires (12 weeks by default). Your assistant can now list your courses and read their content; it cannot change anything in Moodle.",
  connected_plugin: " The Studium plugin is installed on this site.",
  connected_publishing: "Studium is connected to {site} as {person} (Moodle {release}) through the Studium plugin. Your assistant can now list your courses, read their content and, when you ask, put a lesson you approved into a course of yours; what it adds stays hidden until you show it. The key stays on this computer until it expires or the site's administrators revoke it.",
  plugin_waiting: "Studium opened your Moodle in the browser. Sign in if asked, then check that the page shows this code and confirm there. Nothing is typed here. To stop waiting, press Cancel on this notice. Code:",
  plugin_connect_off: "This site has the Studium plugin, but its administrators switched connections off: Studium connects through Moodle's mobile sign-in instead, for reading only.",
  connected_missing: " Moodle does not offer {count} of the functions Studium reads with, so some tools will say what is missing.",
  previous_key_not_revoked: " Studium could not revoke the previous key of this connection at Moodle: it may still be live until it expires. To revoke it by hand, sign in to Moodle and open the plugin's page /local/studium/keys.php on the site, « Your Studium connections on this site »; or ask the site's administrators, who revoke it under Site administration, Server, Web services, Manage tokens. Moodle's Preferences, Security keys page does not list it unless you are allowed to create web service keys.",
  failed: "Studium could not connect to Moodle: {error}",
  error_not_a_url: "that is not a web address. Give the address of your Moodle site, for example https://moodle.your-university.edu.",
  error_not_https: "the address must start with https:// (http:// is accepted only for a site on your own computer, 127.0.0.1).",
  error_has_credentials: "the address must not hold a user name or a password.",
  error_unreachable: "the site did not answer. Check the address and your connection.",
  error_timeout: "the site took too long to answer. Try again later.",
  error_redirected: "the site redirected the request elsewhere, which Studium does not follow. Check that the address is the one of your Moodle itself.",
  error_not_moodle: "the address does not answer like a Moodle site. Check the address.",
  error_mobile_service_off: "this Moodle does not open its mobile service, which Studium connects through (the Moodle app needs it too). Ask the site's administrators to enable it.",
  error_maintenance: "this Moodle is in maintenance mode. Try again once the site is back.",
  error_token_invalid: "Moodle did not accept the key. Start again and copy the link of the page that opens.",
  error_token_expired: "the key has expired. Start again.",
  error_access_denied: "Moodle refused this key access to what Studium needs.",
  error_not_accessible: "Moodle does not give this account access to that.",
  error_not_found: "Moodle did not find what was asked.",
  error_other_origin: "the address points outside the connected site.",
  error_too_large: "the answer is larger than Studium reads.",
  error_not_an_address: "what you pasted is not the link of the Moodle page. Right-click « Click here if the app does not open automatically. » (on a Moodle in French: « Cliquez ici si l'app ne s'ouvre pas automatiquement. »), copy the link address, and paste it.",
  error_passport_mismatch: "what you pasted does not come from the page opened by this attempt. Start again and copy the link of the page that opens.",
  error_moodle_error: "Moodle answered with an error ({errorcode}).",
  error_unknown: "an unexpected error. Try again.",
};

const FR: typeof EN = {
  address_prompt: "Adresse de votre site Moodle (par exemple https://moodle.votre-universite.fr)",
  address_placeholder: "https://moodle.votre-universite.fr",
  token_prompt: "Une page s'ouvre dans votre navigateur, sur votre Moodle : connectez-vous si on vous le demande, faites un clic droit sur le lien « Cliquez ici si l'app ne s'ouvre pas automatiquement. » (sur un Moodle en anglais : « Click here if the app does not open automatically. »), copiez l'adresse du lien, puis collez-la ici. Ce que vous collez n'est ni affiché ni transmis à votre assistant.",
  token_prompt_password_login: " Si la page affiche à la place « Plugin inactif ou pas configuré. » (en anglais : « Plugin not enabled or configured. »), déconnectez-vous de Moodle si une session y est ouverte, puis cliquez sur Connexion (Log in), en haut à droite, et connectez-vous : Moodle affiche alors le lien. Votre mot de passe se tape dans le navigateur, jamais ici.",
  token_placeholder: "Collez ici le lien copié",
  connected: "Studium est connecté à {site} au nom de {person} (Moodle {release}). La clé reste valable jusqu'à son expiration (12 semaines par défaut). Votre assistant peut maintenant lister vos cours et lire leur contenu ; il ne peut rien modifier dans Moodle.",
  connected_plugin: " Le plugin Studium est installé sur ce site.",
  connected_publishing: "Studium est connecté à {site} au nom de {person} (Moodle {release}) par le plugin Studium. Votre assistant peut maintenant lister vos cours, lire leur contenu et, quand vous le demandez, déposer dans un de vos cours une leçon que vous avez approuvée ; ce qu'il ajoute reste masqué tant que vous ne l'affichez pas. La clé reste sur cet ordinateur jusqu'à son expiration ou sa révocation par les administrateurs du site.",
  plugin_waiting: "Studium a ouvert votre Moodle dans le navigateur. Connectez-vous si on vous le demande, vérifiez que la page affiche ce code, puis confirmez-y. Rien ne se tape ici. Pour arrêter d'attendre, cliquez sur Annuler dans cette notification. Code :",
  plugin_connect_off: "Ce site a le plugin Studium, mais ses administrateurs ont désactivé les connexions : Studium se connecte à la place par la connexion mobile de Moodle, en lecture seule.",
  connected_missing: " Moodle n'offre pas {count} des fonctions que Studium lit : certains outils diront ce qui manque.",
  previous_key_not_revoked: " Studium n'a pas pu révoquer à Moodle la clé précédente de cette connexion : elle est peut-être encore valable jusqu'à son expiration. Pour la révoquer vous-même, connectez-vous à Moodle et ouvrez la page du plugin /local/studium/keys.php sur le site ; ou demandez aux administrateurs du site, qui la révoquent sous Administration du site, Serveur, Services web, Gérer les jetons. La page Préférences, Clés de sécurité de Moodle ne la montre que si vous avez le droit de créer des clés de service web.",
  failed: "Studium n'a pas pu se connecter à Moodle : {error}",
  error_not_a_url: "ce n'est pas une adresse web. Donnez l'adresse de votre site Moodle, par exemple https://moodle.votre-universite.fr.",
  error_not_https: "l'adresse doit commencer par https:// (http:// n'est accepté que pour un site sur votre propre ordinateur, 127.0.0.1).",
  error_has_credentials: "l'adresse ne doit contenir ni nom d'utilisateur ni mot de passe.",
  error_unreachable: "le site n'a pas répondu. Vérifiez l'adresse et votre connexion.",
  error_timeout: "le site a mis trop de temps à répondre. Réessayez plus tard.",
  error_redirected: "le site a redirigé la requête ailleurs, ce que Studium ne suit pas. Vérifiez que l'adresse est celle de votre Moodle même.",
  error_not_moodle: "l'adresse ne répond pas comme un site Moodle. Vérifiez l'adresse.",
  error_mobile_service_off: "ce Moodle n'ouvre pas son service mobile, par lequel Studium se connecte (l'application Moodle en a besoin aussi). Demandez aux administrateurs du site de l'activer.",
  error_maintenance: "ce Moodle est en mode maintenance. Réessayez quand le site sera revenu.",
  error_token_invalid: "Moodle n'a pas accepté la clé. Recommencez et copiez le lien de la page qui s'ouvre.",
  error_token_expired: "la clé a expiré. Recommencez.",
  error_access_denied: "Moodle refuse à cette clé l'accès à ce dont Studium a besoin.",
  error_not_accessible: "Moodle ne donne pas à ce compte l'accès à cela.",
  error_not_found: "Moodle n'a pas trouvé ce qui était demandé.",
  error_other_origin: "l'adresse pointe hors du site connecté.",
  error_too_large: "la réponse dépasse ce que Studium lit.",
  error_not_an_address: "ce que vous avez collé n'est pas le lien de la page Moodle. Faites un clic droit sur « Cliquez ici si l'app ne s'ouvre pas automatiquement. » (sur un Moodle en anglais : « Click here if the app does not open automatically. »), copiez l'adresse du lien, puis collez-la.",
  error_passport_mismatch: "ce que vous avez collé ne vient pas de la page ouverte par cette tentative. Recommencez et copiez le lien de la page qui s'ouvre.",
  error_moodle_error: "Moodle a répondu par une erreur ({errorcode}).",
  error_unknown: "une erreur inattendue. Réessayez.",
};

export type MoodlePhraseKey = keyof typeof EN;
const FR_TYPESET = Object.fromEntries(Object.entries(FR).map(([key, text]) => [key, frenchSpacing(text)])) as Record<MoodlePhraseKey, string>;
export const MOODLE_CATALOGUES: Record<Locale, Record<MoodlePhraseKey, string>> = { fr: FR_TYPESET, en: EN };

/** Fill the `{name}` placeholders; an unknown placeholder is left as written. */
export function moodlePhrase(key: MoodlePhraseKey, params: PhraseParams = {}, locale: Locale = "fr"): string {
  return MOODLE_CATALOGUES[locale][key].replace(/\{([a-z_]+)\}/gi, (token, name: string) => {
    const value = params[name];
    return value === undefined ? token : String(value);
  });
}

const CODE_KEYS: Record<MoodleErrorCode, MoodlePhraseKey> = {
  not_a_url: "error_not_a_url", not_https: "error_not_https", has_credentials: "error_has_credentials",
  unreachable: "error_unreachable", timeout: "error_timeout", redirected: "error_redirected", not_moodle: "error_not_moodle",
  mobile_service_off: "error_mobile_service_off", maintenance: "error_maintenance", token_invalid: "error_token_invalid",
  token_expired: "error_token_expired", access_denied: "error_access_denied", not_accessible: "error_not_accessible",
  not_found: "error_not_found", other_origin: "error_other_origin", too_large: "error_too_large",
  not_an_address: "error_not_an_address", passport_mismatch: "error_passport_mismatch", moodle_error: "error_moodle_error",
};

export interface MoodlePrompts { addressPrompt: string; addressPlaceholder: string; tokenPlaceholder: string }

export function moodlePrompts(locale: Locale): MoodlePrompts {
  return {
    addressPrompt: moodlePhrase("address_prompt", {}, locale),
    addressPlaceholder: moodlePhrase("address_placeholder", {}, locale),
    tokenPlaceholder: moodlePhrase("token_placeholder", {}, locale),
  };
}

/** What the second box says: what to right-click and copy; a site that asks for a password in the browser gets one more line, on the error its page shows first and the way past it. */
export function tokenPrompt(typeoflogin: number, locale: Locale): string {
  const note = typeoflogin === 1 ? moodlePhrase("token_prompt_password_login", {}, locale) : "";
  return moodlePhrase("token_prompt", {}, locale) + note;
}

/** The address box's check: undefined when the address is acceptable, else the reason (by code, never the input). */
export function validateSiteAddress(input: string, locale: Locale): string | undefined {
  try { normalizeSiteUrl(input); return undefined; } catch (error) { return reason(error, locale); }
}

function reason(error: unknown, locale: Locale): string {
  if (!(error instanceof MoodleError)) return moodlePhrase("error_unknown", {}, locale);
  // The Moodle errorcode is kept to letters, digits and underscores by the package; the message is never shown.
  return moodlePhrase(CODE_KEYS[error.code], { errorcode: shownText(error.moodleErrorcode ?? "?", 64) }, locale);
}

/** One line that says why the connection failed and what to do. */
export function moodleErrorMessage(error: unknown, locale: Locale): string {
  return moodlePhrase("failed", { error: reason(error, locale) }, locale);
}

/** What the progress notice says while the person confirms in the browser: the phrase, then the code the plugin's page shows
 *  too (appended, so that no phrase has a placeholder for it). */
export function pluginWaitingMessage(code: string, locale: Locale): string {
  return `${moodlePhrase("plugin_waiting", {}, locale)} ${code}`;
}

/** What is said when the site has the plugin but its connection switch is off, so connect falls back to the mobile route (e2e F9). */
export function pluginConnectOffMessage(locale: Locale): string {
  return moodlePhrase("plugin_connect_off", {}, locale);
}

/** What is added to the connected message about the key a plugin-route connection replaced (review m6): only when
 *  Moodle could not revoke it, since it may then still be live. */
export function previousKeyNotice(previousKey: PreviousKey | undefined, locale: Locale): string {
  return previousKey === "not_revoked" ? moodlePhrase("previous_key_not_revoked", {}, locale) : "";
}

/** The information message once the site is connected: the site, the person, the expiry. */
export function connectedMessage(summary: SiteSummary, locale: Locale): string {
  const missing = summary.missingFunctions.length;
  if (summary.route === "plugin") {
    return moodlePhrase("connected_publishing", {
      site: shownText(summary.siteName || summary.siteUrl, 120), person: shownText(summary.fullname || summary.username, 120),
      release: shownText(summary.release, 40),
    }, locale) + (missing > 0 ? moodlePhrase("connected_missing", { count: missing }, locale) : "");
  }
  return moodlePhrase("connected", {
    site: shownText(summary.siteName || summary.siteUrl, 120), person: shownText(summary.fullname || summary.username, 120),
    release: shownText(summary.release, 40),
  }, locale)
    + (summary.plugin ? moodlePhrase("connected_plugin", {}, locale) : "")
    + (missing > 0 ? moodlePhrase("connected_missing", { count: missing }, locale) : "");
}
