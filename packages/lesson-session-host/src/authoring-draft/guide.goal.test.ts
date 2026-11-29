// Trial report of 2026-11-29, point 14: the guide said nothing of a learner who gives no goal. The assistant proposes one,
// in one sentence drawn from the sources, shows it in the sketch and passes it as goal.
import { describe, expect, it } from "vitest";
import { authoringGuide } from "./guide.js";

const stepOf = (markdown: string, n: number) => markdown.split("\n").find((line) => line.startsWith(`${n}. `)) ?? "";

describe.each(["fr", "en"] as const)("the authoring guide, when the learner gives no goal (%s)", (language) => {
  it.each(["self_study", "teacher"] as const)("says to propose one drawn from the sources, show it and pass it (%s)", (mode) => {
    const step = stepOf(authoringGuide({ language, mode }).markdown, 1);
    expect(step).toMatch(language === "fr"
      ? /S'il n'en donne pas, proposez-en un en une phrase tirée des sources, montrez-le dans l'esquisse et passez-le comme `goal`/
      : /If they give none, propose one in one sentence drawn from the sources, show it in the sketch and pass it as `goal`/);
  });
});
