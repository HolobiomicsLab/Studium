// The approval of a lesson and the writing of its lesson file (INT-STUDIUM-069), re-exported for the VS Code extension,
// which reaches the host's code through this package (as lesson-archive.ts and present.ts do) and never through the host
// package's index. One implementation each, in packages/lesson-session-host/src/.
export * from "../../lesson-session-host/src/lesson-approval.js";
export * from "../../lesson-session-host/src/lesson-pack.js";
export * from "../../lesson-session-host/src/approval-request.js";
export { packInstruction } from "../../lesson-session-host/src/pack-instruction.js";
export { draftedByOf, readApproval } from "../../lesson-session-host/src/authoring.js";
export { sceneHoldsKey } from "../../lesson-session-host/src/review-inbox.js";
