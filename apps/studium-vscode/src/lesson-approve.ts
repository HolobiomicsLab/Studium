// INT-STUDIUM-069 task 9: VS-Code-free approval and packing interaction.
// extension.ts supplies the UI, shared host operations and result-file writer.
import { join } from "node:path";
import { shownText } from "@studium/lesson-panel/shown-text";
import type { Locale } from "./phrases.js";

/** Structural views let extension.ts inject the shared host APIs without a package dependency. */
export interface ApprovableLesson {
  bundle: {
    metadata: { title: string; authoring?: { drafted_by?: string } };
    scenes: unknown[];
  };
  lessonSha256: string;
  lint: { errors: number; warnings: number };
}

export interface ApprovalRequest {
  schema: "studium-approval-request/1";
  course_id: string;
  requested_at: string;
}

export interface ApprovalResult {
  schema: "studium-approval-result/1";
  course_id: string;
  outcome: "approved" | "declined";
  decided_at: string;
}

export interface ApproveLessonOptions {
  lessonDir: string;
  reviewer: string;
  expectedSha256: string;
  toolVersion: string;
}

export interface ApprovedLesson {
  lessonPath: string;
  approvalPath: string;
  lessonSha256: string;
  reviewer: string;
  reviewedAt: string;
  lint: { errors: number; warnings: number };
}

export interface WriteLessonFileOptions { lessonDir: string; outDir: string }
export interface WrittenLessonFile {
  path: string; fileName: string; bundleId: string; lessonSha256: string; assetCount: number;
}

export type LessonApprovalErrorCode =
  | "lesson_unreadable" | "invalid_json" | "invalid_lesson" | "placeholders" | "lint_errors"
  | "bad_bundle_id" | "learner_self_study" | "reviewer_empty" | "changed_since_check"
  | "write_failed" | "restore_failed";

export type LessonPackErrorCode =
  | "lesson_unreadable" | "lesson_too_large" | "invalid_lesson" | "approval_missing"
  | "approval_too_large" | "approval_stale" | "approval_incomplete" | "bad_bundle_id"
  | "asset_symlink" | "asset_unreadable" | "asset_name" | "asset_duplicate" | "asset_too_large"
  | "too_many_members" | "total_too_large" | "write_failed";

export const AGENT_DRAFT_NOTICE: Record<Locale, string> = {
  fr: "Cette leçon a été rédigée par un assistant d'IA à partir de vos sources. Prenez le temps de la relire : vous êtes la seule personne à en vérifier les questions et les réponses attendues. Vos étudiants liront : \"Leçon rédigée avec un assistant d'IA, validée par <votre nom>\".",
  en: "This lesson was drafted by an AI assistant from your sources. Take the time to review it: you are the only person checking its questions and expected answers. Your students will read: \"Lesson drafted with an AI assistant, validated by <your name>\".",
};

export const NON_AGENT_DRAFT_NOTICE: Record<Locale, string> = {
  fr: "Prenez le temps de relire cette leçon : vous êtes la seule personne à en vérifier les questions et les réponses attendues. Vos étudiants liront : \"Leçon validée par <votre nom>\".",
  en: "Take the time to review this lesson: you are the only person checking its questions and expected answers. Your students will read: \"Lesson validated by <your name>\".",
};

export interface ApprovalWarning {
  message: string;
  detail: string;
  title: string;
  sceneCount: number;
  answerKeySceneCount: number;
  lintWarningCount: number;
  modal: true;
  actions: readonly [
    { id: "review"; label: string },
    { id: "approve"; label: string },
  ];
  defaultAction: "review";
}

export type ApprovalWarningChoice = "review" | "approve" | undefined;

/** Build the modal solely from the checked lesson, never from an approval request. */
export function approvalWarning(
  checked: ApprovableLesson,
  sceneHoldsKey: LessonApproveDeps["sceneHoldsKey"],
  locale: Locale,
): ApprovalWarning {
  const rawTitle = checked.bundle.metadata.title;
  const title = shownText(rawTitle);
  const sceneCount = checked.bundle.scenes.length;
  const answerKeySceneCount = checked.bundle.scenes.filter(sceneHoldsKey).length;
  const draftedWithAi = checked.bundle.metadata.authoring?.drafted_by === "agent";
  const facts = locale === "fr"
    ? `${sceneCount} ${sceneCount === 1 ? "étape" : "étapes"}, dont ${answerKeySceneCount} ${answerKeySceneCount === 1 ? "contient" : "contiennent"} une clé de réponse. ${checked.lint.warnings} ${checked.lint.warnings === 1 ? "avertissement" : "avertissements"} du contrôle de la leçon.`
    : `${sceneCount} ${sceneCount === 1 ? "step" : "steps"}, ${answerKeySceneCount} ${answerKeySceneCount === 1 ? "with an answer key" : "with answer keys"}. ${checked.lint.warnings} lesson-check ${checked.lint.warnings === 1 ? "warning" : "warnings"}.`;
  return {
    message: locale === "fr" ? `Approuver « ${title} » pour vos étudiants ?` : `Approve “${title}” for your students?`,
    detail: `${draftedWithAi ? AGENT_DRAFT_NOTICE[locale] : NON_AGENT_DRAFT_NOTICE[locale]}\n\n${facts}`,
    title: rawTitle,
    sceneCount,
    answerKeySceneCount,
    lintWarningCount: checked.lint.warnings,
    modal: true,
    actions: locale === "fr"
      ? [{ id: "review", label: "Relire la leçon" }, { id: "approve", label: "Approuver…" }]
      : [{ id: "review", label: "Review the lesson" }, { id: "approve", label: "Approve…" }],
    defaultAction: "review",
  };
}

export interface ReviewerValidation {
  message: string;
  severity: "error" | "information";
}

/** Validate the displayed reviewer name; an address is allowed but explicitly disclosed. */
export function reviewerValidation(value: string, locale: Locale): ReviewerValidation | undefined {
  if (!value.trim()) {
    return {
      message: locale === "fr" ? "Saisissez votre nom : il sera montré aux étudiants." : "Enter your name: it will be shown to students.",
      severity: "error",
    };
  }
  if (value.includes("@")) {
    return {
      message: locale === "fr" ? "Cette adresse sera montrée aux étudiants comme nom de validation." : "This address will be shown to students as the validation name.",
      severity: "information",
    };
  }
  return undefined;
}

export interface ReviewerPrompt {
  title: string;
  prompt: string;
  value: string;
  validateInput: (value: string) => ReviewerValidation | undefined;
}

export interface PackFacts {
  title: string;
  reviewer: string;
  reviewedAt: string;
  draftedWithAi: boolean;
}

export interface PackInstructionInput {
  title: string;
  reviewer: string;
  date: string;
  fingerprint: string;
  file: string;
  language: "en" | "fr";
  draftedWithAi?: boolean;
}

export interface PackedNotice {
  message: string;
  detail: string;
  path: string;
  actions: readonly [
    { id: "show"; label: string },
    { id: "copy"; label: string },
  ];
}

export interface LessonApproveDeps {
  checkApprovable: (lessonDir: string) => Promise<ApprovableLesson>;
  sceneHoldsKey: (scene: unknown) => boolean;
  showApprovalWarning: (warning: ApprovalWarning) => Promise<ApprovalWarningChoice>;
  openLesson: (lessonPath: string) => PromiseLike<void> | void;
  askReviewer: (prompt: ReviewerPrompt) => Promise<string | undefined>;
  rememberReviewer: (reviewer: string) => PromiseLike<void> | void;
  approveLesson: (options: ApproveLessonOptions) => Promise<ApprovedLesson>;
  writeLessonFile: (options: WriteLessonFileOptions) => Promise<WrittenLessonFile>;
  readPackFacts: (lessonDir: string) => Promise<PackFacts>;
  packInstruction: (input: PackInstructionInput) => string;
  showPacked: (notice: PackedNotice) => Promise<"show" | "copy" | undefined>;
  showFile: (path: string) => PromiseLike<void> | void;
  copyText: (value: string) => PromiseLike<void> | void;
  showError: (message: string) => PromiseLike<void> | void;
  makeApprovalResult: (courseId: string, outcome: ApprovalResult["outcome"], decidedAt: Date) => ApprovalResult;
  recordApprovalResult: (result: ApprovalResult) => PromiseLike<void> | void;
  now: () => Date;
}

export interface LessonApprovalRunInput {
  lessonDir: string;
  outDir: string;
  locale: Locale;
  toolVersion: string;
  previousReviewer?: string;
  request?: ApprovalRequest;
}

export interface LessonPackRunInput {
  lessonDir: string;
  outDir: string;
  locale: Locale;
}

export type LessonApprovalRunOutcome =
  | { status: "approved"; path: string; instruction: string }
  | { status: "declined" }
  | { status: "cancelled" }
  | { status: "pending"; reason: "review" }
  | { status: "failed"; message: string };

export type LessonPackRunOutcome =
  | { status: "packed"; path: string; instruction: string }
  | { status: "failed"; message: string };

const APPROVAL_ERRORS: Record<LessonApprovalErrorCode, Record<Locale, string>> = {
  lesson_unreadable: { fr: "Studium : le fichier lesson.json ne peut pas être lu ; rien n'a été écrit.", en: "Studium: lesson.json cannot be read; nothing was written." },
  invalid_json: { fr: "Studium : lesson.json n'est pas un fichier JSON valide ; rien n'a été écrit.", en: "Studium: lesson.json is not valid JSON; nothing was written." },
  invalid_lesson: { fr: "Studium : la leçon ne respecte pas le schéma Studium ; rien n'a été écrit.", en: "Studium: the lesson does not match the Studium schema; nothing was written." },
  placeholders: { fr: "Studium : la leçon contient encore des champs à compléter ; rien n'a été écrit.", en: "Studium: the lesson still contains fields to complete; nothing was written." },
  lint_errors: { fr: "Studium : le contrôle de la leçon signale au moins une erreur ; rien n'a été écrit.", en: "Studium: the lesson check reports at least one error; nothing was written." },
  bad_bundle_id: { fr: "Studium : l'identifiant de la leçon ne peut pas nommer un fichier ; rien n'a été écrit.", en: "Studium: the lesson identifier cannot name a file; nothing was written." },
  learner_self_study: { fr: "Studium : une leçon d'auto-apprentissage rédigée par l'apprenant ne peut pas être approuvée pour des étudiants.", en: "Studium: a learner-written self-study lesson cannot be approved for students." },
  reviewer_empty: { fr: "Studium : saisissez le nom qui sera montré aux étudiants ; rien n'a été écrit.", en: "Studium: enter the name that will be shown to students; nothing was written." },
  changed_since_check: { fr: "Studium : la leçon a changé depuis l'ouverture de la fenêtre ; rien n'a été écrit. Relisez-la puis recommencez.", en: "Studium: the lesson changed since the window opened; nothing was written. Review it and try again." },
  write_failed: { fr: "Studium : l'approbation n'a pas pu être écrite ; la leçon précédente a été gardée.", en: "Studium: the approval could not be written; the previous lesson was kept." },
  restore_failed: { fr: "Studium : l'écriture a échoué et lesson.json n'a pas pu être remis automatiquement. N'essayez pas à nouveau avant d'avoir vérifié le dossier de la leçon.", en: "Studium: writing failed and lesson.json could not be restored automatically. Do not retry before checking the lesson folder." },
};

const PACK_ERRORS: Record<LessonPackErrorCode, Record<Locale, string>> = {
  lesson_unreadable: { fr: "Studium : lesson.json ne peut pas être lu ; aucun fichier de leçon n'a été écrit.", en: "Studium: lesson.json cannot be read; no lesson file was written." },
  lesson_too_large: { fr: "Studium : lesson.json dépasse la taille permise ; aucun fichier de leçon n'a été écrit.", en: "Studium: lesson.json exceeds the allowed size; no lesson file was written." },
  invalid_lesson: { fr: "Studium : lesson.json n'est pas une leçon lisible ; aucun fichier de leçon n'a été écrit.", en: "Studium: lesson.json is not a readable lesson; no lesson file was written." },
  approval_missing: { fr: "Studium : cette leçon n'est pas encore approuvée ; approuvez-la avant de créer son fichier.", en: "Studium: this lesson is not approved yet; approve it before creating its file." },
  approval_too_large: { fr: "Studium : approval.json dépasse la taille permise ; aucun fichier de leçon n'a été écrit.", en: "Studium: approval.json exceeds the allowed size; no lesson file was written." },
  approval_stale: { fr: "Studium : l'approbation ne correspond plus aux octets de la leçon ; approuvez à nouveau la leçon.", en: "Studium: the approval no longer matches the lesson bytes; approve the lesson again." },
  approval_incomplete: { fr: "Studium : l'approbation ne porte pas de nom ou de date ; approuvez à nouveau la leçon.", en: "Studium: the approval has no reviewer name or date; approve the lesson again." },
  bad_bundle_id: { fr: "Studium : l'identifiant de la leçon ne peut pas nommer son fichier ; aucun fichier n'a été écrit.", en: "Studium: the lesson identifier cannot name its file; no file was written." },
  asset_symlink: { fr: "Studium : la leçon contient un lien symbolique, que son fichier ne peut pas inclure ; rien n'a été écrit.", en: "Studium: the lesson contains a symbolic link, which its file cannot include; nothing was written." },
  asset_unreadable: { fr: "Studium : une figure ou une ressource de la leçon ne peut pas être lue ; rien n'a été écrit.", en: "Studium: a lesson figure or asset cannot be read; nothing was written." },
  asset_name: { fr: "Studium : une ressource porte un nom non portable ; rien n'a été écrit.", en: "Studium: an asset has a non-portable name; nothing was written." },
  asset_duplicate: { fr: "Studium : deux ressources ont des noms qui entrent en conflit ; rien n'a été écrit.", en: "Studium: two assets have conflicting names; nothing was written." },
  asset_too_large: { fr: "Studium : une ressource dépasse la taille permise ; rien n'a été écrit.", en: "Studium: an asset exceeds the allowed size; nothing was written." },
  too_many_members: { fr: "Studium : la leçon contient trop de fichiers ; aucun fichier de leçon n'a été écrit.", en: "Studium: the lesson contains too many files; no lesson file was written." },
  total_too_large: { fr: "Studium : la leçon dépasse la taille totale permise ; aucun fichier de leçon n'a été écrit.", en: "Studium: the lesson exceeds the total allowed size; no lesson file was written." },
  write_failed: { fr: "Studium : le fichier de leçon n'a pas pu être écrit ; le fichier précédent a été gardé.", en: "Studium: the lesson file could not be written; the previous file was kept." },
};

function stableCode<T extends string>(error: unknown, messages: Record<T, unknown>): T | null {
  if (typeof error !== "object" || error === null || !("code" in error)) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && Object.hasOwn(messages, code) ? code as T : null;
}

/** Translate a stable LessonApprovalError code without exposing paths from its message. */
export function approvalErrorMessage(error: unknown, locale: Locale): string {
  const code = stableCode(error, APPROVAL_ERRORS);
  return code ? APPROVAL_ERRORS[code][locale]
    : locale === "fr" ? "Studium : l'approbation a échoué ; rien n'a été écrit." : "Studium: approval failed; nothing was written.";
}

/** Translate a stable LessonPackError code without exposing paths from its message. */
export function packErrorMessage(error: unknown, locale: Locale): string {
  const code = stableCode(error, PACK_ERRORS);
  return code ? PACK_ERRORS[code][locale]
    : locale === "fr" ? "Studium : le fichier de leçon n'a pas pu être créé." : "Studium: the lesson file could not be created.";
}

function reviewerPrompt(locale: Locale, previousReviewer = ""): ReviewerPrompt {
  return {
    title: locale === "fr" ? "Approuver la leçon" : "Approve the lesson",
    prompt: locale === "fr" ? "Votre nom, tel que les étudiants le liront" : "Your name, as students will see it",
    value: previousReviewer,
    validateInput: (value) => reviewerValidation(value, locale),
  };
}

async function declineRequest(request: ApprovalRequest | undefined, deps: LessonApproveDeps): Promise<"declined" | "cancelled"> {
  if (!request) return "cancelled";
  await deps.recordApprovalResult(deps.makeApprovalResult(request.course_id, "declined", deps.now()));
  return "declined";
}

function packInput(facts: PackFacts, written: WrittenLessonFile, locale: Locale): PackInstructionInput {
  return {
    title: facts.title,
    reviewer: facts.reviewer,
    date: facts.reviewedAt.slice(0, 10),
    fingerprint: written.lessonSha256.slice(0, 12),
    file: written.fileName,
    language: locale,
    draftedWithAi: facts.draftedWithAi,
  };
}

function packedNotice(written: WrittenLessonFile, instruction: string, locale: Locale): PackedNotice {
  return {
    message: locale === "fr" ? `Studium : le fichier ${written.fileName} est prêt.` : `Studium: ${written.fileName} is ready.`,
    detail: instruction,
    path: written.path,
    actions: locale === "fr"
      ? [{ id: "show", label: "Montrer le fichier" }, { id: "copy", label: "Copier la consigne" }]
      : [{ id: "show", label: "Show file" }, { id: "copy", label: "Copy instructions" }],
  };
}

async function finishPack(
  written: WrittenLessonFile,
  facts: PackFacts,
  locale: Locale,
  deps: LessonApproveDeps,
): Promise<string> {
  const instruction = deps.packInstruction(packInput(facts, written, locale));
  const choice = await deps.showPacked(packedNotice(written, instruction, locale));
  if (choice === "show") await deps.showFile(written.path);
  if (choice === "copy") await deps.copyText(instruction);
  return instruction;
}

/** Run one approval window. Only explicit cancellation of a request writes a declined result. */
export async function runLessonApproval(input: LessonApprovalRunInput, deps: LessonApproveDeps): Promise<LessonApprovalRunOutcome> {
  let checked: ApprovableLesson;
  try {
    checked = await deps.checkApprovable(input.lessonDir);
  } catch (error) {
    const message = approvalErrorMessage(error, input.locale);
    await deps.showError(message);
    return { status: "failed", message };
  }
  const choice = await deps.showApprovalWarning(approvalWarning(checked, deps.sceneHoldsKey, input.locale));
  if (choice === "review") {
    await deps.openLesson(join(input.lessonDir, "lesson.json"));
    return { status: "pending", reason: "review" };
  }
  if (choice !== "approve") return { status: await declineRequest(input.request, deps) };

  const entered = await deps.askReviewer(reviewerPrompt(input.locale, input.previousReviewer));
  if (entered === undefined) return { status: await declineRequest(input.request, deps) };
  const reviewer = entered.trim();
  if (!reviewer) {
    const message = APPROVAL_ERRORS.reviewer_empty[input.locale];
    await deps.showError(message);
    return { status: "failed", message };
  }
  await deps.rememberReviewer(reviewer);

  let approved: ApprovedLesson;
  let written: WrittenLessonFile;
  try {
    approved = await deps.approveLesson({
      lessonDir: input.lessonDir,
      reviewer,
      expectedSha256: checked.lessonSha256,
      toolVersion: input.toolVersion,
    });
    written = await deps.writeLessonFile({ lessonDir: input.lessonDir, outDir: input.outDir });
  } catch (error) {
    const isApprovalError = stableCode(error, APPROVAL_ERRORS) !== null;
    const message = isApprovalError ? approvalErrorMessage(error, input.locale) : packErrorMessage(error, input.locale);
    await deps.showError(message);
    return { status: "failed", message };
  }

  const facts: PackFacts = {
    title: checked.bundle.metadata.title,
    reviewer: approved.reviewer,
    reviewedAt: approved.reviewedAt,
    draftedWithAi: checked.bundle.metadata.authoring?.drafted_by === "agent",
  };
  const instruction = deps.packInstruction(packInput(facts, written, input.locale));
  if (input.request) {
    await deps.recordApprovalResult(deps.makeApprovalResult(input.request.course_id, "approved", deps.now()));
  }
  const finalChoice = await deps.showPacked(packedNotice(written, instruction, input.locale));
  if (finalChoice === "show") await deps.showFile(written.path);
  if (finalChoice === "copy") await deps.copyText(instruction);
  return { status: "approved", path: written.path, instruction };
}

/** Create a portable file for a lesson whose current bytes are already approved. */
export async function runLessonPack(input: LessonPackRunInput, deps: LessonApproveDeps): Promise<LessonPackRunOutcome> {
  try {
    const facts = await deps.readPackFacts(input.lessonDir);
    const written = await deps.writeLessonFile({ lessonDir: input.lessonDir, outDir: input.outDir });
    const instruction = await finishPack(written, facts, input.locale, deps);
    return { status: "packed", path: written.path, instruction };
  } catch (error) {
    const message = packErrorMessage(error, input.locale);
    await deps.showError(message);
    return { status: "failed", message };
  }
}
