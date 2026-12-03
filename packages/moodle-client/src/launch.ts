// packages/moodle-client/src/launch.ts
//
// The connect flow of Moodle's own mobile app, without the app: the person opens the launch address
// in their browser, signs in there (Studium never sees a password), and copies the
// moodlemobile://token=… address of the « Click here if the app does not open automatically. » link.
// That address is base64 of "md5(wwwroot + passport):::token", with a third part, the private token,
// over https (Moodle's source); the signature proves the address answers this passport, and the
// private token is discarded, never stored.
import { createHash, randomBytes } from "node:crypto";
import type { PublicConfig } from "./client.js";
import { MoodleError } from "./errors.js";

export const MOBILE_SERVICE = "moodle_mobile_app";

export function newPassport(): string {
  return randomBytes(16).toString("hex");
}

export function launchAddress(config: PublicConfig, passport: string): string {
  const url = new URL(config.launchurl);
  url.searchParams.set("service", MOBILE_SERVICE);
  url.searchParams.set("passport", passport);
  url.searchParams.set("urlscheme", "moodlemobile");
  url.searchParams.set("confirmed", "1");
  return url.toString();
}

const NOT_AN_ADDRESS =
  "This is not the address Moodle shows: right-click « Click here if the app does not open automatically. » (on a Moodle in French: « Cliquez ici si l'app ne s'ouvre pas automatiquement. »), copy the link address, and paste it whole.";

export function readTokenAddress(pasted: string, wwwroot: string, passport: string): string {
  const match = /^moodlemobile:\/\/token=(\S+)$/.exec(pasted.trim());
  if (match === null) throw new MoodleError("not_an_address", NOT_AN_ADDRESS);
  let decoded: string;
  try {
    const value = decodeURIComponent(match[1]!);
    if (!/^[A-Za-z0-9+/_-]+=*$/.test(value)) throw new Error("not base64");
    decoded = Buffer.from(value, "base64").toString("utf8");
  } catch {
    throw new MoodleError("not_an_address", NOT_AN_ADDRESS);
  }
  const parts = decoded.split(":::");
  if (parts.length < 2 || parts.length > 3) throw new MoodleError("not_an_address", NOT_AN_ADDRESS);
  const [signature, token] = parts as [string, string];
  if (!/^[A-Za-z0-9]{16,128}$/.test(token) || !/^[0-9a-f]{32}$/i.test(signature)) throw new MoodleError("not_an_address", NOT_AN_ADDRESS);
  if (signature.toLowerCase() !== createHash("md5").update(wwwroot + passport).digest("hex")) {
    throw new MoodleError(
      "passport_mismatch",
      "This address answers another connection attempt (or another site): open the launch address Studium gave this time, and copy the link again.",
    );
  }
  return token;
}
