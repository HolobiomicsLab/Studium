// quizQuestionsOf (INT-STUDIUM-066, lot 3; plan 2026-11-28-connecteur-moodle-lots2-3, task S7): which scenes of an
// approved lesson become the questions of a Moodle quiz, and why the others are left. Pure: no file, no network.
import { describe, expect, it } from "vitest";
import type { PublishableLesson } from "@studium/lesson-session-host";
import { quizQuestionsOf } from "./moodle-quiz.js";

type LessonBundle = PublishableLesson["lesson"];
const base = { objective_refs: [], concept_refs: ["c1"], estimated_seconds: 30, adaptation_hooks: [] };

function quizScene(id: string, over: Record<string, unknown> = {}) {
  return {
    ...base, id, type: "quiz", title: `Question ${id}`, question: `What is ${id}?`,
    choices: [{ id: "a", text: `right ${id}`, correct: true }, { id: "b", text: `wrong ${id}`, correct: false }],
    feedback_correct: `Yes, ${id}.`, feedback_incorrect: `No, ${id}.`, hints: [`HINT-${id}-one`, `HINT-${id}-two`],
    ...over,
  };
}

function lessonOf(scenes: unknown[]): LessonBundle {
  return {
    schema_version: "1.4", bundle_id: "chem-l1", source_plan_id: "p",
    metadata: { title: "Les orbitales", target: "L1", duration_minutes: 5, language: "fr", discipline: "chimie" },
    concepts: [{ id: "c1", title: "Concept", description: "d", bloom_level_target: "understand" }],
    scenes, rules: [], validated_by: "teacher", validated_at: "2026-06-10T08:00:00Z",
  } as unknown as LessonBundle;
}

describe("quizQuestionsOf", () => {
  it("turns quiz scenes into questions, in order, without their hints, and names every other scene it leaves", () => {
    const lesson = lessonOf([
      { ...base, id: "s-intro", type: "intro", title: "Intro", markdown: "hi" },
      quizScene("q1"),
      { ...base, id: "s-concept", type: "concept", title: "Concept", markdown: "body" },
      quizScene("q2"),
      quizScene("q3", { choices: [{ id: "x", text: "one", correct: false }, { id: "y", text: "two", correct: false }, { id: "z", text: "three", correct: true }] }),
    ]);
    const { questions, left } = quizQuestionsOf(lesson);
    expect(questions.map((q) => q.sceneId)).toEqual(["q1", "q2", "q3"]);
    expect(questions[0]).toEqual({
      sceneId: "q1", name: "Question q1", text: "What is q1?",
      choices: [{ text: "right q1", correct: true }, { text: "wrong q1", correct: false }],
      feedbackCorrect: "Yes, q1.", feedbackIncorrect: "No, q1.",
    });
    expect(questions[2]!.choices).toEqual([{ text: "one", correct: false }, { text: "two", correct: false }, { text: "three", correct: true }]);
    expect(JSON.stringify(questions)).not.toContain("HINT-");
    expect(left).toEqual([
      { scene_id: "s-intro", type: "intro", reason: expect.stringContaining("only quiz scenes") },
      { scene_id: "s-concept", type: "concept", reason: expect.stringContaining("only quiz scenes") },
    ]);
  });

  it("leaves a quiz scene with two correct choices, or none, with that reason", () => {
    const { questions, left } = quizQuestionsOf(lessonOf([
      quizScene("two", { choices: [{ id: "a", text: "a", correct: true }, { id: "b", text: "b", correct: true }, { id: "c", text: "c", correct: false }] }),
      quizScene("none", { choices: [{ id: "a", text: "a", correct: false }, { id: "b", text: "b", correct: false }] }),
      quizScene("fine"),
    ]));
    expect(questions.map((q) => q.sceneId)).toEqual(["fine"]);
    expect(left).toEqual([
      { scene_id: "two", type: "quiz", reason: expect.stringMatching(/exactly one correct choice.*2/) },
      { scene_id: "none", type: "quiz", reason: expect.stringMatching(/exactly one correct choice.*none/) },
    ]);
  });

  it("leaves a quiz scene whose texts are longer than the plugin takes", () => {
    const { questions, left } = quizQuestionsOf(lessonOf([
      quizScene("long-choice", { choices: [{ id: "a", text: "x".repeat(1_001), correct: true }, { id: "b", text: "b", correct: false }] }),
      quizScene("long-question", { question: "q".repeat(10_001) }),
      quizScene("long-feedback", { feedback_incorrect: "f".repeat(5_001) }),
      quizScene("at-the-caps", {
        question: "q".repeat(10_000), feedback_correct: "f".repeat(5_000),
        choices: [{ id: "a", text: "x".repeat(1_000), correct: true }, { id: "b", text: "b", correct: false }],
      }),
    ]));
    expect(questions.map((q) => q.sceneId)).toEqual(["at-the-caps"]);
    expect(left.map((l) => l.scene_id)).toEqual(["long-choice", "long-question", "long-feedback"]);
    expect(left[0]!.reason).toContain("1000");
    expect(left[1]!.reason).toContain("10000");
    expect(left[2]!.reason).toContain("5000");
  });

  it("names a question by its scene's title, cut to 255 characters", () => {
    const { questions } = quizQuestionsOf(lessonOf([quizScene("t", { title: "T".repeat(300) })]));
    expect(questions[0]!.name).toBe("T".repeat(255));
  });

  it("sends a question's text as the lesson wrote it: nothing is added to a stem, and an authored stem is not cut", () => {
    // The Moodle preview of the shipped lesson showed a paragraph on the confidence row of Studium's player. It is part of
    // that lesson's own question (a lesson about Studium); the tool adds nothing of the kind to any question.
    const authored = "Who gives the answer?\n\nBefore you answer, you may say how confident you are, from 0 to 4.";
    const { questions } = quizQuestionsOf(lessonOf([quizScene("plain"), quizScene("authored", { question: authored })]));
    expect(questions[0]!.text).toBe("What is plain?");
    expect(questions[1]!.text).toBe(authored);
    expect(JSON.stringify(questions[0])).not.toMatch(/confiden/i);
  });

  it("sends at most 100 questions and leaves the rest with that reason", () => {
    const { questions, left } = quizQuestionsOf(lessonOf(Array.from({ length: 102 }, (_, i) => quizScene(`q${i}`))));
    expect(questions).toHaveLength(100);
    expect(left).toEqual([
      { scene_id: "q100", type: "quiz", reason: expect.stringContaining("100") },
      { scene_id: "q101", type: "quiz", reason: expect.stringContaining("100") },
    ]);
  });

  it("a lesson without quiz scenes gives no question", () => {
    const { questions, left } = quizQuestionsOf(lessonOf([{ ...base, id: "s0", type: "intro", title: "Intro", markdown: "hi" }]));
    expect(questions).toEqual([]);
    expect(left).toHaveLength(1);
  });
});
