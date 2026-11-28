// packages/moodle-client/src/plugin.ts
//
// The functions of the Moodle plugin local_studium (lot 2): the public probe read without a token, the rights and the
// items of a course, the hidden File resource made from a draft (MoodleClient.uploadDraft), its replacement, the quiz
// and the revocation of the calling key. Every write the plugin makes is hidden (anti-goal 2): an answer that says
// otherwise is an error. Moodle's errorcodes are kept in MoodleError.moodleErrorcode (MoodleErrorCode is unchanged,
// plan P10); PLUGIN_ERRORCODES lists the plugin's own.
import { callNoLogin, type MoodleClient } from "./client.js";
import { MoodleError } from "./errors.js";
import { normalizeSiteUrl } from "./site-url.js";

export const PLUGIN_SERVICE = "local_studium";
export const PLUGIN_FUNCTIONS = {
  publicInfo: "local_studium_get_public_info",
  exchange: "local_studium_exchange_code",
  info: "local_studium_get_info",
  addLesson: "local_studium_add_lesson_file",
  replaceLesson: "local_studium_replace_lesson_file",
  addQuiz: "local_studium_add_quiz",
  revoke: "local_studium_revoke_token",
} as const;

/** The plugin's errorcodes the tools translate. */
export const PLUGIN_ERRORCODES = [
  "writesdisabled", "nopermissions", "sectionnotfound", "invalidinput", "invaliddraft", "alreadypublished", "notstudiumitem", "invalidquestion",
  // The code exchange's one error (no oracle); only finishPluginConnect meets it.
  "invalidcode",
] as const;

export interface PluginPublicInfo { release: string; version: number; connectEnabled: boolean; connectUrl: string; service: string }
export interface PublishedItem { cmid: number; kind: "lesson" | "quiz"; bundleId: string; lessonSha256: string; visible: boolean }
export interface CourseRights { courseId: number; canPublishLesson: boolean; canPublishQuiz: boolean; missing: string[]; published: PublishedItem[] }
export interface PluginInfo { release: string; version: number; writesEnabled: boolean; course: CourseRights | null }
export interface Published { cmid: number; url: string; courseId: number; section: number; visible: false }
export interface QuizQuestion { name: string; text: string; choices: { text: string; correct: boolean }[]; feedbackCorrect: string; feedbackIncorrect: string }

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" ? v : Number(v));
const bool = (v: unknown): boolean => v === true || Number(v) === 1;

/** A value for a PARAM_TEXT parameter (a name, an intro, a question's name) as Moodle takes it unchanged: its
 *  validate_parameters refuses (invalidparameter) a value that clean_param would change, and PARAM_TEXT drops NUL,
 *  U+FFFE and U+FFFF (fix_utf8) and reads as a tag start every « < » not followed by an ASCII space, tab, line feed,
 *  carriage return, form feed or vertical tab, a « < » at the end included (PHP's strip_tags). So those three characters
 *  are dropped and such a « < » becomes « ‹ » (U+2039); a lone surrogate becomes the U+FFFD the request would carry
 *  anyway. Nothing else changes, so what a preview shows of the result is what Moodle stores. The cases are pinned
 *  against Moodle 5.3.1 in moodle-text.test.ts. */
export function moodleText(value: string): string {
  return value
    .replace(/[\u{D800}-\u{DFFF}]/gu, "\u{FFFD}")
    .split(String.fromCharCode(0)).join("")
    .replace(/[\u{FFFE}\u{FFFF}]/gu, "")
    .replace(/<(?![ \t\n\r\f\v])/g, "‹");
}

/** An address on the site's own origin, https (http for 127.0.0.1 only), without credentials. */
export function onSiteOrigin(address: string, siteUrl: string): boolean {
  try {
    const url = new URL(address);
    return url.origin === new URL(siteUrl).origin && (url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "127.0.0.1")) &&
      url.username === "" && url.password === "";
  } catch {
    return false;
  }
}

/** local_studium_get_public_info, read without a token: null when the site has no plugin (Moodle answers error: true).
 *  A connect address on another origin is other_origin; a network failure is a failure. */
export async function getPluginPublicInfo(siteUrl: string, fetchImpl?: typeof fetch): Promise<PluginPublicInfo | null> {
  const site = normalizeSiteUrl(siteUrl);
  const origin = new URL(site).origin;
  const answer = await callNoLogin(site, PLUGIN_FUNCTIONS.publicInfo, {}, fetchImpl);
  if (!answer.ok) return null;
  const data = answer.data as Record<string, unknown> | null | undefined;
  if (data === null || data === undefined || typeof data !== "object" || data.component !== "local_studium" || typeof data.connecturl !== "string") {
    throw new MoodleError("not_moodle", `${origin} did not answer ${PLUGIN_FUNCTIONS.publicInfo} as the Studium plugin does.`);
  }
  if (!onSiteOrigin(data.connecturl, site)) {
    throw new MoodleError("other_origin", `${origin} gives a Studium connect page that is not on its own address: Studium does not open it. Ask the site's administrators.`);
  }
  return { release: str(data.release), version: num(data.version), connectEnabled: bool(data.connectenabled), connectUrl: data.connecturl, service: str(data.service) };
}

/** The plugin's state on the site and, with a course (courseId > 0), what the person may publish there and what the
 *  plugin already put in it. A course the person cannot enter is not_accessible. */
export async function getPluginInfo(client: MoodleClient, courseId: number): Promise<PluginInfo> {
  const raw = await client.call<Record<string, unknown>>(PLUGIN_FUNCTIONS.info, { courseid: courseId });
  const c = raw.course as Record<string, unknown> | null | undefined;
  const course: CourseRights | null =
    c === null || c === undefined || typeof c !== "object"
      ? null
      : {
          courseId: num(c.courseid),
          canPublishLesson: bool(c.canpublishlesson),
          canPublishQuiz: bool(c.canpublishquiz),
          missing: Array.isArray(c.missing) ? c.missing.map(str).filter((s) => s !== "") : [],
          published: (Array.isArray(c.published) ? (c.published as Record<string, unknown>[]) : []).map((p) => ({
            cmid: num(p.cmid),
            kind: p.kind === "quiz" ? "quiz" : "lesson",
            bundleId: str(p.bundleid),
            lessonSha256: str(p.lessonsha256),
            visible: bool(p.visible),
          })),
        };
  return { release: str(raw.release), version: num(raw.version), writesEnabled: bool(raw.writesenabled), course };
}

function published(client: MoodleClient, wsfunction: string, raw: Record<string, unknown>): Published {
  if (raw.visible !== undefined && bool(raw.visible)) {
    throw new MoodleError("moodle_error", `${new URL(client.siteUrl).origin} answered ${wsfunction} with a shown item; Studium creates hidden items only. Hide it in Moodle.`);
  }
  return { cmid: num(raw.cmid), url: str(raw.url), courseId: num(raw.courseid), section: num(raw.section), visible: false };
}

/** A hidden File resource in a section, from a draft area holding one .studium.zip. */
export async function addLessonFile(
  client: MoodleClient,
  a: { courseId: number; section: number; name: string; intro: string; draftItemId: number; bundleId: string; lessonSha256: string },
): Promise<Published> {
  const raw = await client.call<Record<string, unknown>>(PLUGIN_FUNCTIONS.addLesson, {
    courseid: a.courseId, section: a.section, name: moodleText(a.name), intro: moodleText(a.intro), draftitemid: a.draftItemId, bundleid: a.bundleId,
    lessonsha256: a.lessonSha256,
  });
  return published(client, PLUGIN_FUNCTIONS.addLesson, raw);
}

/** Replaces the file of a resource the plugin created; the plugin hides it again (P6). */
export async function replaceLessonFile(
  client: MoodleClient,
  a: { cmid: number; draftItemId: number; lessonSha256: string; name?: string; intro?: string },
): Promise<Published> {
  const params: Record<string, string | number> = { cmid: a.cmid, draftitemid: a.draftItemId, lessonsha256: a.lessonSha256 };
  if (a.name !== undefined) params.name = moodleText(a.name);
  if (a.intro !== undefined) params.intro = moodleText(a.intro);
  const raw = await client.call<Record<string, unknown>>(PLUGIN_FUNCTIONS.replaceLesson, params);
  return published(client, PLUGIN_FUNCTIONS.replaceLesson, raw);
}

/** A hidden quiz graded by Moodle, its multichoice questions in its own bank (lot 3). */
export async function addQuiz(
  client: MoodleClient,
  a: { courseId: number; section: number; name: string; intro: string; bundleId: string; lessonSha256: string; questions: QuizQuestion[] },
): Promise<Published & { questionCount: number; sumgrades: number; grade: number }> {
  const params: Record<string, string | number> = {
    courseid: a.courseId, section: a.section, name: moodleText(a.name), intro: moodleText(a.intro), bundleid: a.bundleId, lessonsha256: a.lessonSha256,
  };
  a.questions.forEach((q, i) => {
    params[`questions[${i}][name]`] = moodleText(q.name);
    params[`questions[${i}][text]`] = q.text;
    params[`questions[${i}][feedbackcorrect]`] = q.feedbackCorrect;
    params[`questions[${i}][feedbackincorrect]`] = q.feedbackIncorrect;
    q.choices.forEach((c, j) => {
      params[`questions[${i}][choices][${j}][text]`] = c.text;
      params[`questions[${i}][choices][${j}][correct]`] = c.correct ? 1 : 0;
    });
  });
  const raw = await client.call<Record<string, unknown>>(PLUGIN_FUNCTIONS.addQuiz, params);
  return { ...published(client, PLUGIN_FUNCTIONS.addQuiz, raw), questionCount: num(raw.questioncount), sumgrades: num(raw.sumgrades), grade: num(raw.grade) };
}

/** Revokes the key the client holds (only that one, amendment A2); resolves how many keys Moodle deleted (0 or 1). */
export async function revokeToken(client: MoodleClient): Promise<number> {
  const raw = await client.call<Record<string, unknown>>(PLUGIN_FUNCTIONS.revoke);
  return num(raw.revoked);
}
