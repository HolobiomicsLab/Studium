// Trial report of 2026-11-29, point 13 (owner's decision of 29 Nov 2026: align the guide on the checker). The guide said
// one quiz per prerequisite was enough, while tools/bundle_lint.mjs warns, in a lesson with two concepts or more, for each
// concept with fewer than two recall questions (concept_few_recall_questions) and for a concept a gate or a contest can
// ask only once (concept_not_recheckable).
import { describe, expect, it } from "vitest";
import { authoringGuide } from "./guide.js";

describe.each(["fr", "en"] as const)("the authoring guide agrees with the checker (%s)", (language) => {
  const fr = language === "fr";
  it.each(["self_study", "teacher"] as const)("asks for two recall questions per concept in a lesson with two concepts or more (%s)", (mode) => {
    const { markdown } = authoringGuide({ language, mode });
    expect(markdown).toMatch(fr
      ? /Avec deux concepts ou plus, donnez à chaque concept deux questions de rappel/
      : /With two concepts or more, give each concept two recall questions/);
    expect(markdown).toContain("verdict_deck: true");
    expect(markdown).not.toMatch(fr ? /Un quiz par prérequis suffit/ : /One quiz per prerequisite is enough/);
  });
});
