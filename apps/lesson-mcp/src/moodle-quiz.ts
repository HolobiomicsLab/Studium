// apps/lesson-mcp/src/moodle-quiz.ts
//
// Which scenes of an approved lesson become the questions of a Moodle quiz (INT-STUDIUM-066, lot 3; plan
// 2026-11-28-connecteur-moodle-lots2-3, task S7, spec F11). Pure. A quiz scene becomes one single-choice question:
// its title, question, choices (text and correct only), feedback_correct and feedback_incorrect. Its hints never leave
// Studium. Every other scene is left, and so is a quiz scene the plugin would refuse (a blank title, question or
// choice, not exactly one correct choice, a text over the plugin's caps, beyond its 100 questions), each with its reason, so the tool can say what was not sent.
import type { PublishableLesson } from "@studium/lesson-session-host";
import type { QuizQuestion } from "@studium/moodle-client";

type LessonBundle = PublishableLesson["lesson"];

export interface QuizSelection {
  questions: (QuizQuestion & { sceneId: string })[];
  left: { scene_id: string; type: string; reason: string }[];
}

/** The caps of local_studium_add_quiz (plan, « Architecture »), counted as the fake counts them (UTF-16 units, never
 *  more characters than Moodle counts). */
export const QUIZ_LIMITS = { questions: 100, name: 255, text: 10_000, choice: 1_000, feedback: 5_000 } as const;

interface QuizSceneShape {
  id: string; type: "quiz"; title: string; question: string;
  choices: { text: string; correct: boolean }[]; feedback_correct: string; feedback_incorrect: string;
}

const tooLong = (what: string, cap: number) => `its ${what} is longer than the Moodle plugin takes (${cap} characters at most)`;

/** Why the plugin would refuse this quiz scene, or null. */
function refusal(scene: QuizSceneShape): string | null {
  // quiz_builder::is_valid (plugin f325cc8) refuses the whole quiz for a blank name, text or choice.
  if (scene.title.trim() === "") return "its title is blank, and a Moodle question needs a name";
  if (scene.question.trim() === "") return "its question is blank, and the Moodle plugin takes a question of 1 to 10000 characters";
  if (scene.choices.some((c) => c.text.trim() === "")) return "one of its choices is blank, and the Moodle plugin takes no blank choice";
  const correct = scene.choices.filter((c) => c.correct).length;
  if (correct !== 1) {
    return `a Moodle question from Studium has exactly one correct choice; this scene has ${correct === 0 ? "none" : correct}`;
  }
  if (scene.question.length > QUIZ_LIMITS.text) return tooLong("question", QUIZ_LIMITS.text);
  if (scene.choices.some((c) => c.text.length > QUIZ_LIMITS.choice)) return tooLong("choice", QUIZ_LIMITS.choice);
  if (scene.feedback_correct.length > QUIZ_LIMITS.feedback || scene.feedback_incorrect.length > QUIZ_LIMITS.feedback) {
    return tooLong("feedback", QUIZ_LIMITS.feedback);
  }
  return null;
}

/** The questions a quiz made from this lesson holds, and the scenes left out with their reasons, in lesson order. */
export function quizQuestionsOf(lesson: LessonBundle): QuizSelection {
  const selection: QuizSelection = { questions: [], left: [] };
  for (const scene of lesson.scenes) {
    if (scene.type !== "quiz") {
      selection.left.push({ scene_id: scene.id, type: scene.type, reason: "only quiz scenes become Moodle questions" });
      continue;
    }
    const quiz = scene as unknown as QuizSceneShape;
    const refused = refusal(quiz);
    if (refused !== null) {
      selection.left.push({ scene_id: quiz.id, type: quiz.type, reason: refused });
      continue;
    }
    if (selection.questions.length >= QUIZ_LIMITS.questions) {
      selection.left.push({ scene_id: quiz.id, type: quiz.type, reason: `a Moodle quiz from Studium holds at most ${QUIZ_LIMITS.questions} questions` });
      continue;
    }
    // The name is a label, not content: cut to the cap rather than leave the question (the schema makes it non-empty).
    selection.questions.push({
      sceneId: quiz.id,
      name: quiz.title.slice(0, QUIZ_LIMITS.name),
      text: quiz.question,
      choices: quiz.choices.map((c) => ({ text: c.text, correct: c.correct })),
      feedbackCorrect: quiz.feedback_correct,
      feedbackIncorrect: quiz.feedback_incorrect,
    });
  }
  return selection;
}
