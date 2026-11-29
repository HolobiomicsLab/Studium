// quizQuestionsOf against what local_studium_add_quiz really refuses (quiz_builder::is_valid, plugin f325cc8): a
// question text must hold 1 to 10 000 characters once trimmed, every choice 1 to 1 000, a name at least one; the
// plugin refuses the whole quiz otherwise (invalidquestion), so such a scene is left with its reason, never sent.
import { describe, expect, it } from "vitest";
import type { PublishableLesson } from "@studium/lesson-session-host";
import { quizQuestionsOf } from "./moodle-quiz.js";

type LessonBundle = PublishableLesson["lesson"];
const base = { objective_refs: [], concept_refs: ["c1"], estimated_seconds: 30, adaptation_hooks: [] };
const quizScene = (id: string, over: Record<string, unknown> = {}) => ({
  ...base, id, type: "quiz", title: `Question ${id}`, question: `What is ${id}?`,
  choices: [{ id: "a", text: `right ${id}`, correct: true }, { id: "b", text: `wrong ${id}`, correct: false }],
  feedback_correct: "Yes.", feedback_incorrect: "No.", hints: [], ...over,
});
const lessonOf = (scenes: unknown[]) => ({
  schema_version: "1.4", bundle_id: "chem-l1", source_plan_id: "p",
  metadata: { title: "Les orbitales", target: "L1", duration_minutes: 5, language: "fr", discipline: "chimie" },
  concepts: [{ id: "c1", title: "Concept", description: "d", bloom_level_target: "understand" }],
  scenes, rules: [], validated_by: "teacher", validated_at: "2026-06-10T08:00:00Z",
}) as unknown as LessonBundle;

describe("quizQuestionsOf leaves what the plugin refuses", () => {
  it("a blank question text, a blank choice and a blank title, each with its reason", () => {
    const { questions, left } = quizQuestionsOf(lessonOf([
      quizScene("empty-text", { question: "" }),
      quizScene("blank-text", { question: "  \n " }),
      quizScene("blank-choice", { choices: [{ id: "a", text: "right", correct: true }, { id: "b", text: "   ", correct: false }] }),
      quizScene("blank-title", { title: "   " }),
      quizScene("fine"),
    ]));
    expect(questions.map((q) => q.sceneId)).toEqual(["fine"]);
    expect(left.map((l) => l.scene_id)).toEqual(["empty-text", "blank-text", "blank-choice", "blank-title"]);
    expect(left[0]!.reason).toContain("question");
    expect(left[1]!.reason).toContain("question");
    expect(left[2]!.reason).toContain("choice");
    expect(left[3]!.reason).toContain("title");
  });
});
