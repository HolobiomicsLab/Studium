// packages/moodle-client/src/index.ts — everything but the fake Moodle, which tests import from
// "@studium/moodle-client/fake-moodle".
export { MoodleError, codeForMoodleErrorcode } from "./errors.js";
export type { MoodleErrorCode } from "./errors.js";
export { normalizeSiteUrl, siteKey } from "./site-url.js";
export { htmlToText } from "./html-text.js";
