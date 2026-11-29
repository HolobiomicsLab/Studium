// packages/moodle-client/src/moodle-text.test.ts
//
// Review m1: Moodle's validate_parameters refuses (invalidparameter) a PARAM_TEXT value that clean_param would change.
// PARAM_TEXT is fix_utf8 (drops NUL, U+FFFE and U+FFFF) then strip_tags, unless the text holds Moodle's multilang
// markup. Every row of PHP_CASES was recorded on Moodle 5.3.1 (container studium-moodle-l2-app, PHP's strip_tags) on
// 28 Nov 2026 with: define('CLI_SCRIPT', true); require '/var/www/html/config.php'; echo clean_param($text, PARAM_TEXT);
// The column php is what Moodle made of the text; the text is accepted only when php equals it.
import { describe, expect, it } from "vitest";
import { moodleText } from "./plugin.js";
import { paramTextKeeps } from "./fake-moodle.js";

const C = (code: number) => String.fromCodePoint(code);
const NBSP = C(0xa0);

/** [text, what clean_param(PARAM_TEXT) made of it on Moodle 5.3.1, what moodleText sends]. */
const PHP_CASES: [text: string, php: string, sent: string][] = [
  ["a<b", "a", "a‹b"],
  ["a < b", "a < b", "a < b"],
  ["x <", "x ", "x ‹"],
  ["<", "", "‹"],
  ["a<", "a", "a‹"],
  ["a <", "a ", "a ‹"],
  ["a<" + NBSP + "b", "a", "a‹" + NBSP + "b"],
  ["a<" + C(0x2003) + "b", "a", "a‹" + C(0x2003) + "b"],
  ["a<" + C(0x3000) + "b", "a", "a‹" + C(0x3000) + "b"],
  ["a<" + C(0x200b) + "b", "a", "a‹" + C(0x200b) + "b"],
  ["a<" + C(0x85) + "b", "a", "a‹" + C(0x85) + "b"],
  ["a<\tb", "a<\tb", "a<\tb"],
  ["a<\nb", "a<\nb", "a<\nb"],
  ["a<\rb", "a<\rb", "a<\rb"],
  ["a<\fb", "a<\fb", "a<\fb"],
  ["a<" + C(0x0b) + "b", "a<" + C(0x0b) + "b", "a<" + C(0x0b) + "b"],
  ["a" + C(0) + "b", "ab", "ab"],
  ["a " + C(0) + "<b", "a ", "a ‹b"],
  ["a<" + C(0) + "b", "a", "a‹b"],
  ["a" + C(0xfffe) + "b", "ab", "ab"],
  ["a" + C(0xffff) + "b", "ab", "ab"],
  ["a" + C(0xfffd) + "b", "a" + C(0xfffd) + "b", "a" + C(0xfffd) + "b"],
  ["a" + C(1) + "b", "a" + C(1) + "b", "a" + C(1) + "b"],
  ["a" + C(0x1f) + "b", "a" + C(0x1f) + "b", "a" + C(0x1f) + "b"],
  ["a" + C(0x7f) + "b", "a" + C(0x7f) + "b", "a" + C(0x7f) + "b"],
  ["a" + C(0x85) + "b", "a" + C(0x85) + "b", "a" + C(0x85) + "b"],
  ["a" + C(0x2028) + "b", "a" + C(0x2028) + "b", "a" + C(0x2028) + "b"],
  ["a<<b", "a", "a‹‹b"],
  ["a<>b", "ab", "a‹>b"],
  ["a>b", "a>b", "a>b"],
  ["a < b > c", "a < b > c", "a < b > c"],
  ["a<1", "a", "a‹1"],
  ["a<=b", "a", "a‹=b"],
  ["a<!-- c -->d", "ad", "a‹!-- c -->d"],
  ["a<?php b", "a", "a‹?php b"],
  ["x </lang> y", "x  y", "x ‹/lang> y"],
  ["x < /lang> y", "x < /lang> y", "x < /lang> y"],
  ["plain <b>bold</b>", "plain bold", "plain ‹b>bold‹/b>"],
  ["a‹b", "a‹b", "a‹b"],
  ["a\tb\nc", "a\tb\nc", "a\tb\nc"],
];

/** Moodle's multilang markup, which clean_param keeps (recorded too). The fake refuses it, being stricter there
 *  (see paramTextKeeps); moodleText never sends it, since it leaves no « < » before a « / ». */
const MULTILANG = 'a <span lang="fr" class="multilang">x</span>';

describe("the fake's PARAM_TEXT check", () => {
  it.each(PHP_CASES)("agrees with Moodle on %j", (text, php) => {
    expect(paramTextKeeps(text)).toBe(php === text);
  });

  it("refuses the multilang markup that Moodle keeps: stricter, never more lenient", () => {
    expect(paramTextKeeps(MULTILANG)).toBe(false);
  });
});

describe("moodleText", () => {
  it.each(PHP_CASES)("sends %j as Moodle takes it unchanged", (text, php, sent) => {
    expect(moodleText(text)).toBe(sent);
    expect(paramTextKeeps(moodleText(text))).toBe(true);
    // A text Moodle already keeps is sent as it is.
    if (php === text) expect(moodleText(text)).toBe(text);
  });

  it("changes nothing a second time", () => {
    for (const [text] of PHP_CASES) expect(moodleText(moodleText(text))).toBe(moodleText(text));
    expect(moodleText(moodleText(MULTILANG))).toBe(moodleText(MULTILANG));
  });

  it("sends a lone surrogate as the U+FFFD the request would carry, so what is shown is what is sent", () => {
    const lone = "a" + String.fromCharCode(0xd800) + "b";
    expect(moodleText(lone)).toBe("a" + C(0xfffd) + "b");
    expect(moodleText("a" + C(0x1f600) + "b")).toBe("a" + C(0x1f600) + "b");
  });
});
