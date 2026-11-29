// packages/moodle-client/src/index.ts — everything but the fake Moodle, which tests import from
// "@studium/moodle-client/fake-moodle".
export { MoodleError, codeForMoodleErrorcode } from "./errors.js";
export type { MoodleErrorCode } from "./errors.js";
export { normalizeSiteUrl, siteKey } from "./site-url.js";
export { htmlToText } from "./html-text.js";
export { DEFAULT_TIMEOUT_MS, DOWNLOAD_TIMEOUT_MS, MAX_REST_BYTES, MoodleClient, getPublicConfig } from "./client.js";
export {
  PLUGIN_ERRORCODES, PLUGIN_FUNCTIONS, PLUGIN_SERVICE, addLessonFile, addQuiz, getPluginInfo, getPluginPublicInfo, moodleText, replaceLessonFile, revokeToken,
} from "./plugin.js";
export type { CourseRights, PluginInfo, PluginPublicInfo, Published, PublishedItem, QuizQuestion } from "./plugin.js";
export type { PublicConfig } from "./client.js";
export { MOBILE_SERVICE, launchAddress, newPassport, readTokenAddress } from "./launch.js";
export { READ_FUNCTIONS, courseContent, courseVisible, getSiteInfo, listCourses, moduleHtml } from "./course.js";
export type { CourseFile, CourseModule, CourseSection, CourseSummary, SiteInfo } from "./course.js";
export { MoodleSiteStore, PLUGIN_FUNCTION, SITE_SCHEMA, moodleStoreRoot } from "./site-store.js";
export type { Route, SiteSummary } from "./site-store.js";
export { PLUGIN_CONNECT_TIMEOUT_MS, beginConnect, finishConnect, finishPluginConnect } from "./connect.js";
export type { ConnectStart, MobileStart, PluginStart, PreviousKey } from "./connect.js";
export { CALLBACK_PATH, listenForCode } from "./loopback.js";
export type { CodeListener } from "./loopback.js";
export { fetchItems, fileTake } from "./sources.js";
export { NOTEBOOK_NOTE, notebookText } from "./notebook-text.js";
export type { FetchOptions, FetchedItem } from "./sources.js";
