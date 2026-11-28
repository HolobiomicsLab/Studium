// packages/moodle-client/src/errors.ts
//
// The one error type of the package. A message names the site's origin and the Moodle function at
// most: never a token, never what the person pasted, never the query of an address (where Moodle
// tools put tokens). Callers branch on `code`; `moodleErrorcode` keeps what Moodle said.

export type MoodleErrorCode =
  | "not_a_url"
  | "not_https"
  | "has_credentials"
  | "unreachable"
  | "timeout"
  | "redirected"
  | "not_moodle"
  | "mobile_service_off"
  | "maintenance"
  | "token_invalid"
  | "token_expired"
  | "access_denied"
  | "not_accessible"
  | "not_found"
  | "other_origin"
  | "too_large"
  | "not_an_address"
  | "passport_mismatch"
  | "moodle_error";

export class MoodleError extends Error {
  readonly code: MoodleErrorCode;
  readonly moodleErrorcode?: string;

  constructor(code: MoodleErrorCode, message: string, moodleErrorcode?: string) {
    super(message);
    this.name = "MoodleError";
    this.code = code;
    if (moodleErrorcode !== undefined) this.moodleErrorcode = moodleErrorcode;
  }
}

/** The code Studium gives to an `errorcode` Moodle answered with. */
export function codeForMoodleErrorcode(errorcode: string): MoodleErrorCode {
  if (errorcode === "invalidtoken") return "token_invalid";
  if (errorcode === "invalidtimedtoken") return "token_expired";
  if (errorcode === "accessexception") return "access_denied";
  if (errorcode === "requireloginerror") return "not_accessible";
  if (errorcode.startsWith("invalidrecord")) return "not_found";
  return "moodle_error";
}

/** An `errorcode` fit for a message: letters, digits and underscores only, at most 64. */
export function safeErrorcode(value: unknown): string {
  return typeof value === "string" ? value.replace(/[^A-Za-z0-9_]/g, "").slice(0, 64) : "";
}
