// INT-STUDIUM-069 task 9: the approval and packing interaction, without VS Code.
//   node_modules/.pnpm/node_modules/.bin/tsx apps/studium-vscode/src/lesson-approve.driver.ts
import {
  AGENT_DRAFT_NOTICE, NON_AGENT_DRAFT_NOTICE, approvalErrorMessage, approvalWarning, packErrorMessage,
  reviewerValidation, runLessonApproval, runLessonPack, type ApprovableLesson, type ApproveLessonOptions,
  type LessonApproveDeps, type ReviewerPrompt,
} from "./lesson-approve.js";

const failures: string[] = [];
let checks = 0;
function expect(condition: boolean, message: string): void {
  checks += 1;
  if (!condition) failures.push(message);
}

const checked = {
  bundle: {
    bundle_id: "orbitales-l1",
    metadata: { title: "Les orbitales", language: "fr", authoring: { mode: "self_study", drafted_by: "agent" } },
    scenes: [{ id: "s1", answer: "x" }, { id: "s2" }, { id: "s3", expected: "y" }],
  },
  lessonBytes: Buffer.from("lesson"), lessonSha256: "ab".repeat(32),
  lint: { errors: 0, warnings: 2 }, findings: [],
} as ApprovableLesson;

const holdsKey = (scene: unknown): boolean => {
  if (typeof scene !== "object" || scene === null) return false;
  return "answer" in scene || "expected" in scene;
};

function harness(overrides: Partial<LessonApproveDeps> = {}) {
  const calls: Array<{ kind: string; value?: unknown }> = [];
  let warningChoice: "review" | "approve" | undefined = "approve";
  let reviewer: string | undefined = "Élise Dumont";
  let finishChoice: "show" | "copy" | undefined;
  const deps: LessonApproveDeps = {
    checkApprovable: async () => checked,
    sceneHoldsKey: holdsKey,
    showApprovalWarning: async (warning) => { calls.push({ kind: "warning", value: warning }); return warningChoice; },
    openLesson: async (path) => { calls.push({ kind: "review", value: path }); },
    askReviewer: async (prompt) => { calls.push({ kind: "reviewer", value: prompt }); return reviewer; },
    rememberReviewer: async (name) => { calls.push({ kind: "remember", value: name }); },
    approveLesson: async (options) => {
      calls.push({ kind: "approve", value: options });
      return {
        lessonPath: options.lessonDir + "/lesson.json", approvalPath: options.lessonDir + "/approval.json",
        lessonSha256: "cd".repeat(32), reviewer: options.reviewer, reviewedAt: "2026-12-01T10:00:00Z",
        lint: { errors: 0, warnings: 2 },
      };
    },
    writeLessonFile: async (options) => {
      calls.push({ kind: "pack", value: options });
      return { path: options.outDir + "/orbitales-l1.studium.zip", fileName: "orbitales-l1.studium.zip", bundleId: "orbitales-l1", lessonSha256: "cd".repeat(32), assetCount: 0 };
    },
    readPackFacts: async () => ({ title: "Les orbitales", reviewer: "Élise Dumont", reviewedAt: "2026-12-01T10:00:00Z", draftedWithAi: true }),
    packInstruction: (args) => { calls.push({ kind: "instruction", value: args }); return `instruction:${args.language}:${args.file}`; },
    showPacked: async (notice) => { calls.push({ kind: "finished", value: notice }); return finishChoice; },
    showFile: async (path) => { calls.push({ kind: "show", value: path }); },
    copyText: async (value) => { calls.push({ kind: "copy", value }); },
    showError: async (message) => { calls.push({ kind: "error", value: message }); },
    makeApprovalResult: (courseId, outcome, decidedAt) => ({ schema: "studium-approval-result/1", course_id: courseId, outcome, decided_at: decidedAt.toISOString() }),
    recordApprovalResult: async (result) => { calls.push({ kind: "result", value: result }); },
    now: () => new Date("2026-12-01T10:05:00Z"),
    ...overrides,
  };
  return {
    calls, deps,
    setWarningChoice: (choice: typeof warningChoice) => { warningChoice = choice; },
    setReviewer: (value: typeof reviewer) => { reviewer = value; },
    setFinishChoice: (choice: typeof finishChoice) => { finishChoice = choice; },
  };
}

async function main(): Promise<void> {

// F3: the notice itself is fixed, distinct for agent and non-agent lessons, and translated.
{
  expect(AGENT_DRAFT_NOTICE.fr === "Cette leçon a été rédigée par un assistant d'IA à partir de vos sources. Prenez le temps de la relire : vous êtes la seule personne à en vérifier les questions et les réponses attendues. Vos étudiants liront : \"Leçon rédigée avec un assistant d'IA, validée par <votre nom>\"." , "the French agent notice is exact");
  expect(AGENT_DRAFT_NOTICE.en === "This lesson was drafted by an AI assistant from your sources. Take the time to review it: you are the only person checking its questions and expected answers. Your students will read: \"Lesson drafted with an AI assistant, validated by <your name>\".", "the English agent notice is exact");
  expect(NON_AGENT_DRAFT_NOTICE.fr === "Prenez le temps de relire cette leçon : vous êtes la seule personne à en vérifier les questions et les réponses attendues. Vos étudiants liront : \"Leçon validée par <votre nom>\".", "the French non-agent notice is exact");
  expect(NON_AGENT_DRAFT_NOTICE.en === "Take the time to review this lesson: you are the only person checking its questions and expected answers. Your students will read: \"Lesson validated by <your name>\".", "the English non-agent notice is exact");
  const warning = approvalWarning(checked, holdsKey, "en");
  expect(warning.title === "Les orbitales" && warning.sceneCount === 3 && warning.answerKeySceneCount === 2 && warning.lintWarningCount === 2,
    `the modal facts come from checkApprovable (got ${JSON.stringify(warning)})`);
  expect(warning.actions[0]?.id === "review" && warning.defaultAction === "review" && warning.actions[1]?.id === "approve", "review is the first and default button");
}

// F5: empty is blocking, @ is informational rather than blocking, and ordinary names are accepted.
{
  expect(reviewerValidation("   ", "en")?.severity === "error", "an empty reviewer is rejected");
  expect(reviewerValidation("teacher@example.org", "en")?.severity === "information", "an address-like reviewer gets information, not an error");
  expect(reviewerValidation("Élise Dumont", "fr") === undefined, "an ordinary reviewer name is accepted");
}

// Review opens the lesson and leaves a request pending: it never approves, packs, or records a result.
{
  const h = harness();
  h.setWarningChoice("review");
  const outcome = await runLessonApproval({ lessonDir: "/library/orbitales-l1", outDir: "/outbox", locale: "fr", toolVersion: "0.10.0", request: { schema: "studium-approval-request/1", course_id: "orbitales-l1", requested_at: "2026-12-01T10:00:00Z" } }, h.deps);
  expect(outcome.status === "pending" && outcome.reason === "review", `review leaves the request pending (got ${JSON.stringify(outcome)})`);
  expect(h.calls.map((call) => call.kind).join(",") === "warning,review", `review does nothing else (got ${h.calls.map((call) => call.kind)})`);
}

// Cancel at the warning or reviewer input declines only a request-driven window, and never writes the lesson folder.
for (const stage of ["warning", "reviewer"] as const) {
  for (const requestDriven of [true, false]) {
    const h = harness();
    if (stage === "warning") h.setWarningChoice(undefined);
    else h.setReviewer(undefined);
    const outcome = await runLessonApproval({ lessonDir: "/library/orbitales-l1", outDir: "/outbox", locale: "en", toolVersion: "0.10.0",
      ...(requestDriven ? { request: { schema: "studium-approval-request/1" as const, course_id: "orbitales-l1", requested_at: "2026-12-01T10:00:00Z" } } : {}) }, h.deps);
    expect(outcome.status === (requestDriven ? "declined" : "cancelled"), `${stage} cancel has the right local outcome`);
    expect(h.calls.some((call) => call.kind === "result") === requestDriven, `${stage} cancel records a decline only for requests`);
    expect(!h.calls.some((call) => call.kind === "approve" || call.kind === "pack"), `${stage} cancel never writes approval or lesson file`);
  }
}

// Successful request: prefill, exact shown SHA, approval then packing then approved result; copy is a final optional action.
{
  const h = harness();
  h.setFinishChoice("copy");
  const outcome = await runLessonApproval({ lessonDir: "/library/orbitales-l1", outDir: "/outbox", locale: "fr", toolVersion: "0.10.0", previousReviewer: "Précédent",
    request: { schema: "studium-approval-request/1", course_id: "orbitales-l1", requested_at: "2026-12-01T10:00:00Z" } }, h.deps);
  expect(outcome.status === "approved", `the successful flow returns approved (got ${JSON.stringify(outcome)})`);
  const reviewerPrompt = h.calls.find((call) => call.kind === "reviewer")?.value as ReviewerPrompt;
  expect(reviewerPrompt.value === "Précédent", "the last reviewer is prefilled");
  const approve = h.calls.find((call) => call.kind === "approve")?.value as ApproveLessonOptions;
  expect(approve.expectedSha256 === checked.lessonSha256, "approveLesson receives the exact SHA shown in the modal");
  expect(h.calls.map((call) => call.kind).join(",") === "warning,reviewer,remember,approve,pack,instruction,result,finished,copy",
    `approval precedes pack and result (got ${h.calls.map((call) => call.kind)})`);
}

// Pack-only never asks for approval; it reads the existing approval facts and offers Show file.
{
  const h = harness();
  h.setFinishChoice("show");
  const outcome = await runLessonPack({ lessonDir: "/library/orbitales-l1", outDir: "/outbox", locale: "en" }, h.deps);
  expect(outcome.status === "packed", `pack-only succeeds (got ${JSON.stringify(outcome)})`);
  expect(h.calls.map((call) => call.kind).join(",") === "pack,instruction,finished,show", `pack-only uses no approval UI (got ${h.calls.map((call) => call.kind)})`);
}

// Changed bytes and every stable refusal code are translated rather than leaking library messages.
{
  const changed = harness({ approveLesson: async () => { throw Object.assign(new Error("raw absolute path"), { name: "LessonApprovalError", code: "changed_since_check" }); } });
  const outcome = await runLessonApproval({ lessonDir: "/library/orbitales-l1", outDir: "/outbox", locale: "en", toolVersion: "0.10.0" }, changed.deps);
  expect(outcome.status === "failed" && /changed since/.test(outcome.message), `changed bytes get the translated refusal (got ${JSON.stringify(outcome)})`);
  const approvalCodes = ["lesson_unreadable", "invalid_json", "invalid_lesson", "placeholders", "lint_errors", "bad_bundle_id", "learner_self_study", "reviewer_empty", "changed_since_check", "write_failed", "restore_failed"] as const;
  const packCodes = ["lesson_unreadable", "lesson_too_large", "invalid_lesson", "approval_missing", "approval_too_large", "approval_stale", "approval_incomplete", "bad_bundle_id", "asset_symlink", "asset_unreadable", "asset_name", "asset_duplicate", "asset_too_large", "too_many_members", "total_too_large", "write_failed"] as const;
  for (const locale of ["fr", "en"] as const) {
    const approvalLines = approvalCodes.map((code) => approvalErrorMessage({ code }, locale));
    const packLines = packCodes.map((code) => packErrorMessage({ code }, locale));
    expect(approvalLines.every((line) => line.startsWith("Studium") && !line.includes("undefined")), `${locale}: every approval code is translated`);
    expect(packLines.every((line) => line.startsWith("Studium") && !line.includes("undefined")), `${locale}: every pack code is translated`);
    expect(new Set(approvalLines).size === approvalCodes.length, `${locale}: approval refusals remain distinguishable`);
    expect(new Set(packLines).size === packCodes.length, `${locale}: pack refusals remain distinguishable`);
  }
}

console.log(failures.length === 0
  ? `OK — lesson-approve passed all ${checks} assertions.`
  : `${failures.length} FAILED of ${checks}:\n  - ${failures.join("\n  - ")}`);
if (failures.length > 0) process.exit(1);
}

void main();
