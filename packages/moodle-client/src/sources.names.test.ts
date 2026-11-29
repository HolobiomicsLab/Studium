// File names from Moodle (review finding 4): at most 200 bytes of UTF-8, never cut inside a character, the extension
// kept; no Windows reserved name (CON, NUL, COM1..., with or without an extension); no trailing dot or space.
import { describe, expect, it } from "vitest";
import { MAX_FILE_NAME_BYTES, safeFileName } from "./sources.js";

const bytes = (s: string) => Buffer.byteLength(s, "utf8");
/** No lone surrogate: every code point of the name is a whole character. */
const wellFormed = (s: string) => [...s].every((ch) => { const c = ch.codePointAt(0)!; return c < 0xd800 || c > 0xdfff; });

describe("safeFileName", () => {
  it("allows 200 bytes", () => {
    expect(MAX_FILE_NAME_BYTES).toBe(200);
  });

  it("keeps an ordinary name", () => {
    expect(safeFileName("handout.pdf", 7)).toBe("handout.pdf");
  });

  it("cuts a 150-character CJK name by bytes, keeping the extension", () => {
    const name = `${"文".repeat(150)}.pdf`;
    const got = safeFileName(name, 7);
    expect(bytes(got)).toBeLessThanOrEqual(200);
    expect(got.endsWith(".pdf")).toBe(true);
    expect(wellFormed(got)).toBe(true);
    expect(name.startsWith(got.slice(0, -4))).toBe(true);
    expect(got).toBe(`${"文".repeat(65)}.pdf`);
  });

  it("never cuts inside an emoji", () => {
    const name = `${"a".repeat(194)}😀😀.pdf`;
    const got = safeFileName(name, 7);
    expect(bytes(got)).toBeLessThanOrEqual(200);
    expect(wellFormed(got)).toBe(true);
    expect(got).toBe(`${"a".repeat(194)}.pdf`);
  });

  it.each(["CON.pdf", "con", "NUL.txt", "Com1.docx", "lpt9", "aux.tar.gz", "PRN.", "CON .pdf"])("does not give the reserved name %s", (name) => {
    const got = safeFileName(name, 7);
    expect(got).not.toMatch(/^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\s*\.|\s*$)/i);
    expect(got.length).toBeGreaterThan(0);
  });

  it("keeps the extension of a reserved name", () => {
    expect(safeFileName("CON.pdf", 7)).toMatch(/\.pdf$/);
  });

  it.each([["a. ", "a"], ["notes.pdf. . ", "notes.pdf"], ["report .pdf", "report .pdf"]])("drops the trailing dots and spaces of %j", (name, want) => {
    expect(safeFileName(name, 7)).toBe(want);
  });

  it.each(["..", ".", "....", " . . ", ""])("names %j after the module", (name) => {
    expect(safeFileName(name, 7)).toBe("file-7");
  });
});
