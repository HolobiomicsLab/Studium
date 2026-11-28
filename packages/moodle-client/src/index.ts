// packages/moodle-client/src/index.ts — everything but the fake Moodle, which tests import from
// "@studium/moodle-client/fake-moodle".
export { MoodleError, codeForMoodleErrorcode } from "./errors.js";
export type { MoodleErrorCode } from "./errors.js";
export { normalizeSiteUrl, siteKey } from "./site-url.js";
export { htmlToText } from "./html-text.js";
export { DEFAULT_TIMEOUT_MS, DOWNLOAD_TIMEOUT_MS, MAX_REST_BYTES, MoodleClient, getPublicConfig } from "./client.js";
export {
  PLUGIN_ERRORCODES, PLUGIN_FUNCTIONS, PLUGIN_SERVICE, addLessonFile, addQuiz, getPluginInfo, getPluginPublicInfo, replaceLessonFile, revokeToken,
} from "./plugin.js";
export type { CourseRights, PluginInfo, PluginPublicInfo, Published, PublishedItem, QuizQuestion } from "./plugin.js";
export type { PublicConfig } from "./client.js";
export { MOBILE_SERVICE, launchAddress, newPassport, readTokenAddress } from "./launch.js";
export { READ_FUNCTIONS, courseContent, getSiteInfo, listCourses, moduleHtml } from "./course.js";
export type { CourseFile, CourseModule, CourseSection, CourseSummary, SiteInfo } from "./course.js";
export { MoodleSiteStore, PLUGIN_FUNCTION, SITE_SCHEMA, moodleStoreRoot } from "./site-store.js";
export type { SiteSummary } from "./site-store.js";
export { beginConnect, finishConnect } from "./connect.js";
export type { ConnectStart } from "./connect.js";
export { fetchItems, fileTake } from "./sources.js";
export type { FetchOptions, FetchedItem } from "./sources.js";
