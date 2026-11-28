// packages/moodle-client/src/index.ts — everything but the fake Moodle, which tests import from
// "@studium/moodle-client/fake-moodle".
export { MoodleError, codeForMoodleErrorcode } from "./errors.js";
export type { MoodleErrorCode } from "./errors.js";
export { normalizeSiteUrl, siteKey } from "./site-url.js";
export { htmlToText } from "./html-text.js";
export { DEFAULT_TIMEOUT_MS, MoodleClient, getPublicConfig } from "./client.js";
export type { PublicConfig } from "./client.js";
export { MOBILE_SERVICE, launchAddress, newPassport, readTokenAddress } from "./launch.js";
export { READ_FUNCTIONS, courseContent, getSiteInfo, listCourses, moduleHtml } from "./course.js";
export type { CourseFile, CourseModule, CourseSection, CourseSummary, SiteInfo } from "./course.js";
