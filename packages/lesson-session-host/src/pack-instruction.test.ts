// packages/lesson-session-host/src/pack-instruction.test.ts
//
// The instruction a teacher pastes next to the lesson file in the course page (route A). The text is the one
// `experience_packet.py` writes at pack time; the same fixture files are read by tools/test_pack_instruction_fixture.py,
// so the two languages of code cannot drift apart.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { packInstruction } from "./pack-instruction.js";

const INPUT = { title: "Les orbitales", reviewer: "Élise Dumont", date: "2026-11-27", fingerprint: "0123456789ab", file: "chem-l1.studium.zip" };
const fixture = (name: string) => readFileSync(new URL("./fixtures/" + name, import.meta.url), "utf8");

describe("packInstruction", () => {
  it("equals the English fixture byte for byte", () => {
    expect(packInstruction({ ...INPUT, language: "en" })).toBe(fixture("pack-instruction.en.txt"));
  });
  it("equals the French fixture byte for byte", () => {
    expect(packInstruction({ ...INPUT, language: "fr" })).toBe(fixture("pack-instruction.fr.txt"));
  });
  it("equals the English AI-assisted fixture byte for byte", () => {
    expect(packInstruction({ ...INPUT, language: "en", draftedWithAi: true })).toBe(fixture("pack-instruction-agent.en.txt"));
  });
  it("equals the French AI-assisted fixture byte for byte", () => {
    expect(packInstruction({ ...INPUT, language: "fr", draftedWithAi: true })).toBe(fixture("pack-instruction-agent.fr.txt"));
  });
});
