import { helpStyles, lessonHelpTemplates, graphHelp } from "./contextual-help.js";
// extension.ts — Studium in VS Code.
//
// The extension host is an MCP client to the lesson-mcp server (the same server VS Code Copilot
// would connect to). A WebviewPanel renders the ARTIFACT PANE (media/artifact-pane.*). The two
// move in lockstep, pair by pair: every time the learner advances, the extension pulls the next
// scene + get_scene_artifacts and posts them to the pane; the pane posts the learner's responses
// back, which the extension feeds to submit_response / request_hint.
import * as vscode from "vscode";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { spawn } from "node:child_process";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import {
  connectLessonMcp, describeServerLaunch, lessonMcpEnv, resolveLogSink, resolveServerLaunch,
  serverBuildWarning, serverInfoLine, setLessonMcpLog, withLessonMcpPaused, type LessonMcp,
} from "./mcp-connect.js";
import { LessonPanelLifecycle, type ActionResult } from "./panel-lifecycle.js";
import { registerStudiumChat } from "./chat.js";
import { registerStudiumMcpServer } from "./mcp-registration.js";
import { setUpVibeConnection } from "./vibe-connection.js";
import { setUpAssistantConnections } from "./assistant-connection.js";
import { toCytoscape, buildStylesheet, egoFilter, type GraphView } from "@studium/typed-graph-lens";
import { registerStudiumNotebook } from "./notebook.js";
import { ClientMsSchema, PanelActionSchema, type PanelView, type PanelBackend } from "@studium/lesson-panel";
import { type ModalityPreference } from "./modality.js";
import { discoverCommunityBundles, toPickItems } from "./community.js";
import { runManifestToTaskSpec, buildRunResult, extractLandmark, workingDirProblem, type RunManifest, type RunResult } from "./run-task.js";
import { StudiumTreeProvider } from "./tree.js";
import { buildLessonTree, type CommunityItem, type TreeNode } from "./lesson-tree.js";
import { discoverCoursesInRoot, needsLessonPicker, toLessonPickerChoices, type LessonCourse, type LessonPickerChoice } from "./lesson-picker.js";
import { browserPhrases, localeFromLanguage, phrase, type Locale } from "./phrases.js";
import { inlineImageAsset } from "./asset-path.js";
import { hostPhrase, lessonReadyMessage } from "./host-phrases.js";
import { inspectLessonArchive, installLessonArchive, type InstallOutcome } from "@studium/lesson-panel/lesson-archive";
import {
  approvalResult, approvalResultPath, approveLesson, checkApprovable, draftedByOf, packInstruction, readApproval,
  sceneHoldsKey, writeLessonFile, LessonPackError, type ApprovalRequest, type ApprovalResult,
} from "@studium/lesson-panel/lesson-approval";
import { alreadyPresentMessage, conflictPrompt, importConfirmation, importDialogOptions, importErrorMessage, refreshedMessage } from "./lesson-import.js";
import {
  runLessonApproval, runLessonPack, type ApprovalWarning, type LessonApproveDeps, type PackedNotice, type ReviewerPrompt,
} from "./lesson-approve.js";
import { MoodleSiteStore, beginConnect, finishConnect, finishPluginConnect, getPluginPublicInfo, moodleStoreRoot } from "@studium/moodle-client";
import {
  connectedMessage, moodleErrorMessage, moodlePrompts, pluginConnectOffMessage, pluginWaitingMessage, previousKeyNotice, tokenPrompt, validateSiteAddress,
} from "./moodle-connect.js";
import { defaultBundlesRoot, demoLessonRef, outboxRoot, shippedLessonsRoot, studiumHome } from "./data-paths.js";
import { isTrusted, runConsent, runFingerprint, withTrusted } from "./run-trust.js";
import { checkLessonPath, parseOpenLessonLink, type OpenLessonResult } from "./lesson-uri.js";
import {
  continueArgs, parseReinforcement, parseStudyProgress, statusBarText, type ProgressSource, type StudyProgress, type StudyStatus,
} from "./study-status.js";
import { readConceptTitles } from "./bundle-titles.js";
import { parseRateRecall } from "./pane-messages.js";
import { sessionLostReason } from "./session-lost.js";
import {
  DEBOUNCE_MS, LibraryWatch, dontShowLessonReadyAgain, lessonReadyMuted, migrateLessonReadyMute, readApprovalRequestFacts, readLessonFacts, readSourceSetFacts,
  type LessonReadySetting, type LibraryWatchAction,
} from "./library-watch.js";

type Json = Record<string, any>;

/** The currently-open lesson, exposed to the top-level "Run reproduction" command so it can drive the
 * run protocol (get_run_manifest → native task → submit_run_result) against the live session. Replaced
 * each openLesson; cleared on panel dispose. */
let activeLesson: {
  call: (name: string, args: Json) => Promise<Json>;
  sid: () => string;
  locale: () => Locale;
  /** Absolute path of the bundle file this lesson was opened from (fingerprinted for the run trust memory). */
  bundlePath: string;
  /** Close the lesson panel (used when the learner erases their data). */
  close: () => void;
  isDisposed: () => boolean;
  advance: (presentation: Json, explanation?: Json, verdict?: Json, extras?: SceneExtras) => Promise<void>;
  done: (transition: Json, message: string) => Promise<void>;
  runExclusive: <TResult>(action: () => Promise<TResult>) => Promise<ActionResult<TResult>>;
  pending: (message: string) => void;
  settled: () => void;
} | null = null;

/** Close functions of every open lesson pane (forgetMyData closes them all, not only the latest). */
const openLessonPanels = new Set<() => void>();

/** What a transition carries for the pane besides the scene: the ONE navigation decision and the C4 request. */
interface SceneExtras { navigation?: Json; self_rating?: Json }

/** The activity-bar sidebar; module-level so pushScene can toggle its "reproduction scene is live" state. */
let treeProvider: StudiumCoursesTreeProvider | undefined;
let extensionLocale: Locale = "fr";
/** The extension context, for globalState (run trust memory, last lesson) and globalStorageUri. */
let extensionContext: vscode.ExtensionContext | undefined;
/** What is due for review (get_next_reinforcement); feeds the status-bar item and the Reviews node. */
let studyStatus: StudyStatus | null = null;
let studyStatusItem: vscode.StatusBarItem | undefined;
/** BN-7: the lesson to continue and each lesson's progress (get_study_plan + list_lessons), or null before the first check. */
let studyProgress: StudyProgress | null = null;
/** INT-STUDIUM-058: the status line of the lesson being played in the pane, or null when none is. */
let lessonStatusLine: string | null = null;
let studyStatusRefreshing = false;
/** BN-1 / BN-4: the library an assistant's server writes lessons to (<STUDIUM_HOME>/library), and what its watchers saw. */
let libraryRoot: string | undefined;
/** Review finding 3: STUDIUM_HOME, resolved once at activation; the Copilot server is given it, so the library it
 * writes is the one watched here. */
let studiumHomeDir: string | undefined;
let libraryWatch: LibraryWatch | undefined;
/** The watcher on the lessons folder (studium.bundlesRoot) when it is not the library: it refreshes the list only. */
let lessonsFolderWatcher: vscode.Disposable | undefined;

const TRUSTED_RUNS_KEY = "studium.trustedRuns";
const LAST_LESSON_KEY = "studium.lastLesson";
/** BN-1: the learner chose « Don't show again » on a lesson-ready notice, before studium.notifyLessonReady existed (or
 * when the user settings could not be written): moved into that setting at start. */
const LESSON_READY_MUTED_KEY = "studium.lessonReadyMuted";
const LAST_APPROVAL_REVIEWER_KEY = "studium.lastApprovalReviewer";
/** Review finding 4: the setting « Don't show again » turns off, so the learner can turn the notices back on. */
const NOTIFY_LESSON_READY = "notifyLessonReady";
/** BN-1: the lesson versions already announced, shared by every window (each runs its own watcher). */
const LESSON_READY_SHOWN_KEY = "studium.lessonReadyShown";
const LESSON_VIEW_TYPE = "studiumLesson";

/** What the restored pane needs to reopen the lesson it showed before a window reload. */
interface LastLesson { bundlesRoot: string; bundleRef: string; rootKind: "lesson" | "community"; }

interface TreeContents {
  courses: LessonCourse[];
  /** BN-7: where `courses` come from, to read their progress: the library when the lessons folder is the library. */
  coursesSource: "bundles" | "library";
  /** BN-1: the library's lessons, listed apart when the lessons folder is another one. */
  library: LessonCourse[];
  currentRef: string;
  community: CommunityItem[];
}

/** Add course-aware root shaping and descriptions without changing the shared thin tree provider. */
class StudiumCoursesTreeProvider extends StudiumTreeProvider {
  private onReproductionScene = false;
  private locale: Locale = extensionLocale;
  private reviews: StudyStatus | null = null;
  private progress: StudyProgress | null = null;

  constructor(private readonly discoverContents: () => TreeContents) {
    super(() => discoverContents().community);
  }

  override setReproductionScene(on: boolean): void {
    this.onReproductionScene = on;
    super.setReproductionScene(on);
  }

  setReviews(reviews: StudyStatus | null, progress: StudyProgress | null = this.progress): void {
    this.reviews = reviews;
    this.progress = progress;
    this.refresh();
  }

  setLocale(locale: Locale): void {
    if (this.locale === locale) return;
    this.locale = locale;
    this.refresh();
  }

  override getTreeItem(node: TreeNode): vscode.TreeItem {
    const item = super.getTreeItem(node);
    item.description = node.description;
    const libraryCourse = node.id.startsWith("library:")
      || (node.id.startsWith("course:") && this.safeDiscoverContents().coursesSource === "library");
    if (libraryCourse) item.contextValue = "studiumLibraryLesson";
    return item;
  }

  override getChildren(node?: TreeNode): TreeNode[] {
    if (node) return node.children ?? [];
    const contents = this.safeDiscoverContents();
    // An empty tree lets the view's welcome content (viewsWelcome) show its buttons.
    return buildLessonTree({
      ...contents, onReproductionScene: this.onReproductionScene, locale: this.locale,
      reviews: this.reviews, emptyAsWelcome: true,
      continueWith: this.progress?.continueWith ?? null, progress: this.progress?.lessons ?? {},
    });
  }

  private safeDiscoverContents(): TreeContents {
    try {
      return this.discoverContents();
    } catch {
      return { courses: [], coursesSource: "bundles", library: [], currentRef: "", community: [] };
    }
  }
}

/** Output channel every lesson-mcp subprocess writes its stderr to (View > Output > this name). */
const MCP_OUTPUT_CHANNEL = "Studium — lesson-mcp";

export function activate(context: vscode.ExtensionContext) {
  extensionContext = context;
  // The interface follows VS Code's display language until a lesson brings its own (VSC-5).
  extensionLocale = localeFromLanguage(vscode.env.language);
  // Every lesson-mcp subprocess pipes its stderr here (lesson panel AND @studium chat), so a server
  // that dies at startup leaves a readable diagnostic instead of vanishing.
  const mcpOutput = vscode.window.createOutputChannel(MCP_OUTPUT_CHANNEL);
  context.subscriptions.push(mcpOutput);
  setLessonMcpLog((line) => mcpOutput.appendLine(line));
  // BN-1: the library where an assistant's server writes the lessons it builds, computed as the server computes it
  // (persistence.ts libraryRoot). Created now if missing: a watcher on a folder that does not exist yet misses the
  // first files written into it, which is the first build of a fresh install.
  studiumHomeDir = studiumHome(process.env, homedir());
  libraryRoot = join(studiumHomeDir, "library");
  try { mkdirSync(libraryRoot, { recursive: true }); } catch { /* an unwritable home: the server will say so when it writes */ }
  treeProvider = new StudiumCoursesTreeProvider(() => discoverForTree(context));
  const lessonsView = vscode.window.createTreeView("studiumLessons", { treeDataProvider: treeProvider });
  context.subscriptions.push(
    lessonsView,
    // In case a watcher outside the workspace stays silent: the list is read again whenever the view is shown.
    lessonsView.onDidChangeVisibility((e) => { if (e.visible) treeProvider?.refresh(); }),
    // The tree's community leaves open a specific bundle by ref; the palette entry opens the default. A leaf of
    // « Your library » opens from the library.
    vscode.commands.registerCommand("studium.openLesson", (ref?: unknown, source?: unknown) => {
      if (typeof ref === "string" && source === "library" && libraryRoot) return openLesson(context, ref, "lesson", { bundlesRoot: libraryRoot });
      // BN-7: Continue on a lesson shipped with Studium (the demo) opens it from the shipped folder, as openDemoLesson does.
      const shipped = typeof ref === "string" && source === "shipped" ? shippedRootOf(context) : null;
      if (shipped) return openLesson(context, ref as string, "lesson", { bundlesRoot: shipped });
      return openLesson(context, typeof ref === "string" ? ref : undefined, source === "community" ? "community" : "lesson");
    }),
    vscode.commands.registerCommand("studium.pickLesson", () => pickLesson(context)),
    vscode.commands.registerCommand("studium.openDemoLesson", () => openDemoLesson(context)),
    vscode.commands.registerCommand("studium.communityContributions", () => openCommunityContribution(context)),
    vscode.commands.registerCommand("studium.runReproduction", () => runReproductionScene()),
    vscode.commands.registerCommand("studium.openWalkthrough", () => openWalkthrough(context)),
    vscode.commands.registerCommand("studium.refreshLessons", () => { treeProvider?.refresh(); void refreshStudyStatus(context); }),
    vscode.commands.registerCommand("studium.openThisLesson", (resource?: unknown) => openThisLesson(context, resource)),
    vscode.commands.registerCommand("studium.forgetMyData", () => forgetMyData(context)),
    // Route A, lot 1: a lesson file (.studium.zip) downloaded from a course page, from the explorer menu or a dialog.
    vscode.commands.registerCommand("studium.importLesson", (resource?: unknown) => importLesson(context, resource)),
    vscode.commands.registerCommand("studium.approveLesson", (item?: unknown) => approveLibraryLesson(context, item)),
    vscode.commands.registerCommand("studium.packLesson", (item?: unknown) => packLibraryLesson(context, item)),
    vscode.commands.registerCommand("studium.connectMoodle", () => connectMoodle()),
    // A harness (Codex, Claude Code) hands a lesson over with `code --open-url vscode://<id>/open?bundle=…`.
    vscode.window.registerUriHandler({ handleUri: (uri) => handleLessonUri(context, uri) }),
    // After a window reload VS Code gives the pane back to us; reopen its lesson and resume (VSC-7).
    vscode.window.registerWebviewPanelSerializer(LESSON_VIEW_TYPE, {
      deserializeWebviewPanel: (panel) => restoreLessonPanel(context, panel),
    }),
  );
  registerStudiumNotebook(context);
  registerStudiumChat(context);
  // INT-STUDIUM-064: Copilot's agent mode gets this extension's own server (no Node, no command). Feature-detected:
  // an editor without the API, or one that throws, leaves one line in the output channel and nothing else.
  try {
    registerStudiumMcpServer(context, {
      locations: () => lessonServerLocations(context, resolveLessonBundlesRoot(context)),
      repoRoot: () => cfg<string>("repoRoot", resolve(context.extensionPath, "..", "..")),
      enabled: () => cfg<boolean>("registerMcpServer", true) !== false,
      learnerId: () => cfg<string>("learnerId", "vscode-learner"),
      studiumHome: studiumHomeDir,
      log: (line) => mcpOutput.appendLine(line),
    });
  } catch (e: any) {
    mcpOutput.appendLine(`[studium] the built-in Studium server was not offered to Copilot: ${e?.message ?? e}`);
  }
  // Spec 2026-11-26-vibe-connect: Mistral Vibe (CLI, VS Code extension, Desktop) gets the same server on the user's click.
  try {
    const connectionDeps = {
      locations: () => lessonServerLocations(context, resolveLessonBundlesRoot(context)),
      learnerId: () => cfg<string>("learnerId", "vscode-learner"),
      studiumHome: studiumHomeDir,
      log: (line: string) => mcpOutput.appendLine(line),
    };
    setUpVibeConnection(context, connectionDeps);
    setUpAssistantConnections(context, connectionDeps);
  } catch (e: any) {
    mcpOutput.appendLine(`[studium] the Mistral Vibe connection was not set up: ${e?.message ?? e}`);
  }
  setUpStudyStatus(context);
  setUpLibraryWatch(context, libraryRoot);
}
export function deactivate() {}

/** Where learner state lives: VS Code's own per-user storage, independent of the telemetry setting (ENG-03). */
function learnerDataDir(context: vscode.ExtensionContext): string {
  return context.globalStorageUri.fsPath;
}

/** Where every lesson-mcp this extension starts keeps things: the lessons folder, learner data in VS Code storage
 * (created here), consent from the setting. Shared by the pane's server and the one offered to Copilot. */
function lessonServerLocations(context: vscode.ExtensionContext, bundlesRoot: string) {
  const storageDir = learnerDataDir(context);
  try { mkdirSync(storageDir, { recursive: true }); } catch { /* the server will report an unwritable dir itself */ }
  return { bundlesRoot, storageDir, telemetryConsent: cfg<boolean>("telemetryConsent", false) };
}

/** Environment for a lesson-mcp subprocess: bundles root, learner data in VS Code storage, consent from the setting. */
function lessonServerEnv(context: vscode.ExtensionContext, bundlesRoot: string): Record<string, string> {
  return lessonMcpEnv({ baseEnv: process.env, ...lessonServerLocations(context, bundlesRoot) });
}

/** The status-bar item "Studium · n à réviser" and the Reviews node, fed by get_next_reinforcement (VSC-6). */
function setUpStudyStatus(context: vscode.ExtensionContext) {
  studyStatusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  studyStatusItem.command = "workbench.view.extension.studium";
  context.subscriptions.push(studyStatusItem);
  // Spawning the server is only worth it for someone who has studied here before: no stored state, no check.
  if (hasLearnerData(context)) void refreshStudyStatus(context);
}

function hasLearnerData(context: vscode.ExtensionContext): boolean {
  try { return readdirSync(learnerDataDir(context)).length > 0; } catch { return false; }
}

/** Whether two paths name the same folder (a symlink such as macOS's /var → /private/var included). */
function sameFolder(a: string, b: string): boolean {
  try { return realpathSync.native(a) === realpathSync.native(b); } catch { return resolve(a) === resolve(b); }
}

/** BN-1 / BN-4: watch the library an assistant's server writes to. A lesson written there refreshes the Lessons view and
 * is announced (library-watch.ts); a source set written by prepare_sources shows « preparing a lesson » in the status
 * bar. Nothing here starts a server: refreshStudyStatus is not called on file events. */
function setUpLibraryWatch(context: vscode.ExtensionContext, library: string) {
  const shownKeys = () => context.globalState.get<string[]>(LESSON_READY_SHOWN_KEY) ?? [];
  // « Don't show again » is the user setting studium.notifyLessonReady; the flag of earlier versions is moved into it now.
  const noticeSetting: LessonReadySetting = {
    enabled: () => cfg<boolean>(NOTIFY_LESSON_READY, true) !== false,
    userValue: () => vscode.workspace.getConfiguration("studium").inspect<boolean>(NOTIFY_LESSON_READY)?.globalValue,
    setUserValue: (on) => vscode.workspace.getConfiguration("studium").update(NOTIFY_LESSON_READY, on, vscode.ConfigurationTarget.Global),
    legacyMuted: () => context.globalState.get<boolean>(LESSON_READY_MUTED_KEY) === true,
    setLegacyMuted: (muted) => context.globalState.update(LESSON_READY_MUTED_KEY, muted ? true : undefined),
  };
  void migrateLessonReadyMute(noticeSetting);
  const watch = new LibraryWatch({
    library,
    readLesson: readLessonFacts,
    readSourceSet: readSourceSetFacts,
    readApprovalRequest: readApprovalRequestFacts,
    now: () => Date.now(),
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    focused: () => vscode.window.state?.focused !== false,
    muted: () => lessonReadyMuted(noticeSetting),
    shown: {
      has: (key) => shownKeys().includes(key),
      add: (key) => { void context.globalState.update(LESSON_READY_SHOWN_KEY, [...shownKeys().filter((k) => k !== key), key].slice(-20)); },
    },
    act: (action) => {
      if (action.kind === "refresh") treeProvider?.refresh();
      else if (action.kind === "status") applyStudyStatus();
      else if (action.kind === "approval_request") void approveLibraryLesson(context, undefined, action.request)
        .finally(() => watch.approvalWindowClosed(action.request.course_id));
      else void announceLesson(context, library, action, noticeSetting);
    },
  });
  libraryWatch = watch;
  // VS Code may report the real path of a folder reached through a symlink: map it back under the library.
  let real = library;
  try { real = realpathSync.native(library); } catch { /* not created: the paths are compared as given */ }
  const underLibrary = (path: string) => (real !== library && path.startsWith(real + sep) ? join(library, path.slice(real.length + 1)) : path);
  const watchLibrary = (pattern: string, handle: (path: string) => void) => {
    const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(library), pattern));
    // An atomic rename over an existing file arrives as a create, a rewrite as a change: both count.
    const on = (uri: vscode.Uri) => handle(underLibrary(uri.fsPath));
    context.subscriptions.push(watcher, watcher.onDidCreate(on), watcher.onDidChange(on));
    return watcher;
  };
  const lessons = watchLibrary("*/lesson.json", (path) => watch.lessonEvent(path));
  context.subscriptions.push(lessons.onDidDelete(() => treeProvider?.refresh()));
  watchLibrary("_sources/*.json", (path) => watch.sourcesEvent(path));
  watchLibrary("_approvals/*.request.json", (path) => watch.approvalRequestEvent(path));
  watchLessonsFolder(context, library);
  context.subscriptions.push(
    { dispose: () => { watch.dispose(); if (libraryWatch === watch) libraryWatch = undefined; lessonsFolderWatcher?.dispose(); } },
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("studium.bundlesRoot") || e.affectsConfiguration("studium.repoRoot")) watchLessonsFolder(context, library);
    }),
    // Critic 3: a notice that arrived while the window was in the background is shown when it comes back; the list is
    // read again too, in case a watcher outside the workspace stayed silent.
    vscode.window.onDidChangeWindowState((state) => {
      if (!state.focused) return;
      treeProvider?.refresh();
      watch.windowFocused();
    }),
  );
}

/** Watch the lessons folder (studium.bundlesRoot) when it is not the library: refresh the list, never announce (a checkout
 * or a pull touching many lessons would announce each one). Re-created when the setting changes. */
function watchLessonsFolder(context: vscode.ExtensionContext, library: string) {
  lessonsFolderWatcher?.dispose();
  lessonsFolderWatcher = undefined;
  const root = resolveLessonBundlesRoot(context);
  if (sameFolder(root, library)) return;
  const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(root), "*/lesson.json"));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const refresh = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = undefined; treeProvider?.refresh(); }, DEBOUNCE_MS);
  };
  const listeners = [watcher.onDidCreate(refresh), watcher.onDidChange(refresh), watcher.onDidDelete(refresh)];
  lessonsFolderWatcher = { dispose: () => { if (timer) clearTimeout(timer); for (const l of listeners) l.dispose(); watcher.dispose(); } };
}

/** BN-1: « Your lesson … is ready »: Open plays it from the library (no setting is written), Later does nothing, Don't
 * show again turns off the user setting studium.notifyLessonReady, which the learner can turn back on. Lessons that
 * landed together share one notice, whose Show opens the Studium view, where they are listed.
 * Changed 2026-11-26 (owner, after a live trial with Mistral Vibe, whose chat shows the vscode:// link as text): one
 * lesson is opened in the pane by itself (studium.openLessonWhenReady, on by default), without taking the focus from
 * the chat, and the notice says so, with one button that turns the setting off. */
async function announceLesson(
  context: vscode.ExtensionContext, library: string, notice: Extract<LibraryWatchAction, { kind: "notify" }>, setting: LessonReadySetting,
) {
  const locale = extensionLocale;
  const [first] = notice.lessons;
  if (!first) return;
  const several = notice.lessons.length > 1;
  if (!several && cfg<boolean>("openLessonWhenReady", true) !== false) {
    void openLesson(context, first.ref, "lesson", { bundlesRoot: library, preserveFocus: true });
    const stop = hostPhrase("lesson_ready_stop_opening", {}, locale);
    const answer = await vscode.window.showInformationMessage(
      `${lessonReadyMessage(notice.lessons, locale)} ${hostPhrase("lesson_ready_opened", {}, locale)}`, stop);
    if (answer === stop) await vscode.workspace.getConfiguration("studium").update("openLessonWhenReady", false, vscode.ConfigurationTarget.Global);
    return;
  }
  const open = hostPhrase(several ? "lessons_ready_show" : "lesson_ready_open", {}, locale);
  const later = hostPhrase("lesson_ready_later", {}, locale);
  const never = hostPhrase("lesson_ready_never", {}, locale);
  const choice = await vscode.window.showInformationMessage(lessonReadyMessage(notice.lessons, locale), open, later, never);
  if (choice === open && several) await vscode.commands.executeCommand("workbench.view.extension.studium");
  else if (choice === open) await openLesson(context, first.ref, "lesson", { bundlesRoot: library });
  else if (choice === never) await dontShowLessonReadyAgain(setting);
}

function applyStudyStatus() {
  treeProvider?.setReviews(studyStatus, studyProgress);
  const continueWith = studyProgress?.continueWith ?? null;
  const shown = statusBarText(studyStatus, extensionLocale, lessonStatusLine, libraryWatch?.preparing() ?? null, continueWith);
  if (!studyStatusItem) return;
  if (!shown) { studyStatusItem.hide(); return; }
  studyStatusItem.text = shown.text;
  studyStatusItem.tooltip = shown.tooltip;
  // BN-7: « continue <lesson> » resumes that lesson; otherwise the item opens the Studium view.
  studyStatusItem.command = shown.resume && continueWith
    ? { command: "studium.openLesson", title: shown.text, arguments: continueArgs(continueWith) }
    : "workbench.view.extension.studium";
  studyStatusItem.show();
}

/** BN-7: a lesson's duration (metadata.duration_minutes), read from the root list_lessons names, for the minutes left. */
function lessonDuration(context: vscode.ExtensionContext, ref: string, source: ProgressSource): number | undefined {
  const root = source === "library" ? libraryRoot : source === "shipped" ? shippedRootOf(context) : resolveLessonBundlesRoot(context);
  if (!root || !bundleExists(root, ref)) return undefined;
  try {
    const duration = (JSON.parse(readFileSync(join(root, ref), "utf8")) as Json)?.["metadata"]?.["duration_minutes"];
    return typeof duration === "number" ? duration : undefined;
  } catch {
    return undefined;
  }
}

/** Ask a short-lived lesson-mcp what is due for this learner. Best-effort: a failure keeps the last status. */
async function refreshStudyStatus(context: vscode.ExtensionContext): Promise<void> {
  if (studyStatusRefreshing) return;
  studyStatusRefreshing = true;
  let mcp: LessonMcp | null = null;
  try {
    const repoRoot = cfg<string>("repoRoot", resolve(context.extensionPath, "..", ".."));
    const launch = resolveServerLaunch(context.extensionPath, repoRoot);
    mcp = await connectLessonMcp({ launch, env: lessonServerEnv(context, resolveLessonBundlesRoot(context)) });
    const learnerId = cfg<string>("learnerId", "vscode-learner");
    const payload = await mcp.call("get_next_reinforcement", { learner_id: learnerId });
    studyStatus = parseReinforcement(payload, reinforcementTitles(context, payload));
    // BN-7: in the same short-lived server, the lesson in progress and each lesson's progress (Continue, n/N, done).
    try {
      const plan = await mcp.call("get_study_plan", { learner_id: learnerId });
      const listing = await mcp.call("list_lessons", { learner_id: learnerId });
      studyProgress = parseStudyProgress(plan, listing, (ref, source) => lessonDuration(context, ref, source));
    } catch (e: any) {
      resolveLogSink()(`[studium] lesson progress unavailable: ${e?.message ?? e}`);
    }
  } catch (e: any) {
    resolveLogSink()(`[studium] review status unavailable: ${e?.message ?? e}`);
  } finally {
    mcp?.close();
    studyStatusRefreshing = false;
  }
  applyStudyStatus();
}

/** UX-06: how the Reviews node names a due concept the payload does not title — from the lesson it was last
 * graded in (bundle_ref, read under the lessons root), else from the last lesson opened. */
function reinforcementTitles(context: vscode.ExtensionContext, payload: Json): (id: string) => string | undefined {
  const root = resolveLessonBundlesRoot(context);
  const refs = new Set<string>();
  for (const group of ["due", "relearn", "unmeasured"]) {
    for (const target of Array.isArray(payload?.[group]) ? payload[group] : []) {
      if (typeof target?.bundle_ref === "string" && bundleExists(root, target.bundle_ref)) refs.add(target.bundle_ref);
    }
  }
  const titles: Record<string, string> = {};
  const last = context.globalState.get<LastLesson>(LAST_LESSON_KEY);
  if (last) Object.assign(titles, readConceptTitles(join(last.bundlesRoot, last.bundleRef)));
  for (const ref of refs) Object.assign(titles, readConceptTitles(join(root, ref)));
  return (id) => titles[id];
}

/** Tell the learner why a lesson path or link was refused. */
function reportLessonPathError(result: Extract<OpenLessonResult, { ok: false }>) {
  vscode.window.showErrorMessage(hostPhrase(result.error.key, { path: result.error.path ?? "" }, extensionLocale));
}

/** vscode://<publisher>.studium-vscode/open?bundle=<path of lesson.json> (C7). */
async function handleLessonUri(context: vscode.ExtensionContext, uri: vscode.Uri): Promise<void> {
  // Route A: vscode://holobiomicslab.studium-vscode/import in a course page opens the import's file dialog. It takes no
  // parameter and ignores any query: a link must never be able to name the file to install.
  if (uri.path === "/import") { await importLesson(context); return; }
  if (uri.path !== "/open") return;
  // D2: VS Code hands over the query decoded once (uri.query); uri.toString() would encode its "=" again.
  const result = parseOpenLessonLink(uri.query ?? "", existsSync, lessonLinkRoots(context));
  if (!result.ok) { reportLessonPathError(result); return; }
  await openLesson(context, result.bundleRef, "lesson", { bundlesRoot: result.bundlesRoot });
}

/** Review finding 7: the folders a lesson link may open a lesson from — the library, studium.bundlesRoot and the lessons
 * shipped with Studium — each as configured and as resolved on disk (a folder reached through a link). */
function lessonLinkRoots(context: vscode.ExtensionContext): string[] {
  const roots = [libraryRoot, resolveLessonBundlesRoot(context), shippedRootOf(context)].filter((root): root is string => !!root);
  return [...new Set(roots.flatMap((root) => { try { return [root, realpathSync(root)]; } catch { return [root]; } }))];
}

/** "Studium : Ouvrir cette leçon" on a lesson.json (explorer or editor tab menu, or the active editor). */
async function openThisLesson(context: vscode.ExtensionContext, resource?: unknown): Promise<void> {
  const uri = resource instanceof vscode.Uri ? resource : vscode.window.activeTextEditor?.document.uri;
  if (!uri || uri.scheme !== "file") {
    vscode.window.showInformationMessage(hostPhrase("open_this_no_file", {}, extensionLocale));
    return;
  }
  const result = checkLessonPath(uri.fsPath, existsSync);
  if (!result.ok) { reportLessonPathError(result); return; }
  await openLesson(context, result.bundleRef, "lesson", { bundlesRoot: result.bundlesRoot });
}

interface LibraryLessonTarget { courseId: string; lessonDir: string; bundleRef: string }

function contextLessonRef(item: unknown, context: vscode.ExtensionContext): string | undefined {
  if (typeof item !== "object" || item === null) return undefined;
  const node = item as { id?: unknown; args?: unknown[] };
  const ref = typeof node.args?.[0] === "string" ? node.args[0] : undefined;
  if (!ref) return undefined;
  if (typeof node.id === "string" && node.id.startsWith("library:")) return ref;
  if (typeof node.id === "string" && node.id.startsWith("course:") && libraryRoot
    && sameFolder(resolveLessonBundlesRoot(context), libraryRoot)) return ref;
  return undefined;
}

/** A palette choice or Lessons-view item, constrained to one direct lesson folder in this person's library. */
async function pickLibraryLesson(context: vscode.ExtensionContext, item?: unknown, courseId?: string): Promise<LibraryLessonTarget | null> {
  const library = libraryRoot;
  if (!library) return null;
  let bundleRef = courseId ? `${courseId}/lesson.json` : contextLessonRef(item, context);
  if (!bundleRef) {
    const lessons = discoverCoursesInRoot(library).filter((lesson) => /^[^/]+\/lesson\.json$/.test(lesson.ref));
    const picked = await vscode.window.showQuickPick(lessons.map((lesson) => ({
      label: lesson.title,
      description: lesson.target,
      detail: lesson.ref,
      ref: lesson.ref,
    })), {
      title: extensionLocale === "fr" ? "Choisir une leçon de votre bibliothèque" : "Choose a lesson from your library",
      placeHolder: extensionLocale === "fr" ? "La leçon à approuver ou empaqueter" : "The lesson to approve or pack",
      matchOnDescription: true,
      matchOnDetail: true,
    });
    bundleRef = picked?.ref;
  }
  const match = /^([a-z0-9][a-z0-9._-]{0,63})\/lesson\.json$/.exec(bundleRef ?? "");
  if (!match) return null;
  const lessonDir = join(library, match[1]!);
  if (!existsSync(join(lessonDir, "lesson.json"))) return null;
  return { courseId: match[1]!, lessonDir, bundleRef: bundleRef! };
}

function lessonLocale(lessonDir: string): Locale {
  try {
    const raw = JSON.parse(readFileSync(join(lessonDir, "lesson.json"), "utf8")) as Json;
    return localeFromLanguage(raw?.metadata?.language === "fr" ? "fr" : raw?.metadata?.language === "en" ? "en" : extensionLocale);
  } catch {
    return extensionLocale;
  }
}

function writeApprovalOutcome(library: string, result: ApprovalResult): void {
  const path = approvalResultPath(library, result.course_id);
  const temp = `${path}.${randomBytes(8).toString("hex")}.tmp`;
  mkdirSync(join(library, "_approvals"), { recursive: true });
  try {
    writeFileSync(temp, JSON.stringify(result) + "\n", { flag: "wx" });
    renameSync(temp, path);
  } finally {
    rmSync(temp, { force: true });
  }
}

async function packFacts(lessonDir: string) {
  const checked = await checkApprovable(lessonDir);
  const approval = await readApproval(lessonDir, checked.lessonSha256);
  if (!approval.recorded) throw new LessonPackError("approval_missing", "approval.json is missing");
  if (!approval.matches) throw new LessonPackError("approval_stale", "approval.json does not match lesson.json");
  if (!approval.reviewer || !approval.reviewed_at) {
    throw new LessonPackError("approval_incomplete", "approval.json has no reviewer or review date");
  }
  return {
    title: checked.bundle.metadata.title,
    reviewer: approval.reviewer,
    reviewedAt: approval.reviewed_at,
    draftedWithAi: draftedByOf(checked.bundle.metadata) === "agent",
  };
}

function approvalDeps(context: vscode.ExtensionContext, library: string): LessonApproveDeps {
  return {
    checkApprovable,
    sceneHoldsKey,
    showApprovalWarning: async (warning: ApprovalWarning) => {
      const labels = warning.actions.map((action) => action.label) as [string, string];
      const chosen = await vscode.window.showWarningMessage(warning.message, { modal: true, detail: warning.detail }, ...labels);
      return warning.actions.find((action) => action.label === chosen)?.id;
    },
    openLesson: async (lessonPath) => {
      const ref = relative(library, lessonPath).split(sep).join("/");
      await openLesson(context, ref, "lesson", { bundlesRoot: library });
    },
    askReviewer: async (prompt: ReviewerPrompt) => vscode.window.showInputBox({
      title: prompt.title,
      prompt: prompt.prompt,
      value: prompt.value,
      ignoreFocusOut: true,
      validateInput: (value) => {
        const validation = prompt.validateInput(value);
        if (!validation) return undefined;
        return {
          message: validation.message,
          severity: validation.severity === "information"
            ? vscode.InputBoxValidationSeverity.Info
            : vscode.InputBoxValidationSeverity.Error,
        };
      },
    }),
    rememberReviewer: (reviewer) => context.globalState.update(LAST_APPROVAL_REVIEWER_KEY, reviewer),
    approveLesson: async (options) => {
      libraryWatch?.markOwn(join(options.lessonDir, "lesson.json"));
      return approveLesson(options);
    },
    writeLessonFile,
    readPackFacts: packFacts,
    packInstruction,
    showPacked: async (notice: PackedNotice) => {
      const labels = notice.actions.map((action) => action.label) as [string, string];
      const chosen = await vscode.window.showInformationMessage(notice.message, { detail: notice.detail }, ...labels);
      return notice.actions.find((action) => action.label === chosen)?.id;
    },
    showFile: (path) => vscode.commands.executeCommand("revealFileInOS", vscode.Uri.file(path)),
    copyText: (value) => vscode.env.clipboard.writeText(value),
    showError: async (message) => { await vscode.window.showErrorMessage(message); },
    makeApprovalResult: (courseId, outcome, decidedAt) => approvalResult(courseId, outcome, decidedAt),
    recordApprovalResult: (result) => writeApprovalOutcome(library, result as ApprovalResult),
    now: () => new Date(),
  };
}

async function approveLibraryLesson(context: vscode.ExtensionContext, item?: unknown, request?: ApprovalRequest): Promise<void> {
  const library = libraryRoot;
  if (!library) return;
  const target = await pickLibraryLesson(context, item, request?.course_id);
  if (!target) return;
  const locale = lessonLocale(target.lessonDir);
  try {
    const outcome = await runLessonApproval({
      lessonDir: target.lessonDir,
      outDir: outboxRoot(studiumHomeDir ?? studiumHome(process.env, homedir())),
      locale,
      toolVersion: String(context.extension.packageJSON?.version ?? "unknown"),
      previousReviewer: context.globalState.get<string>(LAST_APPROVAL_REVIEWER_KEY) ?? "",
      ...(request ? { request } : {}),
    }, approvalDeps(context, library));
    if (outcome.status === "approved") treeProvider?.refresh();
  } catch (error) {
    void vscode.window.showErrorMessage(locale === "fr"
      ? "Studium : le résultat de l'approbation n'a pas pu être enregistré."
      : "Studium: the approval result could not be recorded.");
    resolveLogSink()(`[studium] approval result failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function packLibraryLesson(context: vscode.ExtensionContext, item?: unknown): Promise<void> {
  const library = libraryRoot;
  if (!library) return;
  const target = await pickLibraryLesson(context, item);
  if (!target) return;
  const outcome = await runLessonPack({
    lessonDir: target.lessonDir,
    outDir: outboxRoot(studiumHomeDir ?? studiumHome(process.env, homedir())),
    locale: lessonLocale(target.lessonDir),
  }, approvalDeps(context, library));
  if (outcome.status === "packed") treeProvider?.refresh();
}

/**
 * « Studium: Import a lesson… » (route A, lot 1): a lesson file a teacher packed, given as the explorer's file or chosen
 * in a dialog that starts in Downloads. The archive is checked first (nothing written), the learner confirms from what
 * it holds, then it is installed into the library and opened. A different lesson under the same identifier is replaced
 * only on a second confirmation, which says what happens to the learner's progress.
 */
async function importLesson(context: vscode.ExtensionContext, resource?: unknown): Promise<void> {
  // Before the archive is inspected the editor's language speaks (the dialog, a refusal of the file itself); after, every
  // message is about that lesson and speaks its language, whatever language the last lesson left behind.
  let locale = extensionLocale;
  let archive = resource instanceof vscode.Uri && resource.scheme === "file" ? resource.fsPath : undefined;
  if (!archive) {
    const { defaultPath, ...dialog } = importDialogOptions(homedir(), existsSync, locale);
    const picked = await vscode.window.showOpenDialog({ ...dialog, ...(defaultPath ? { defaultUri: vscode.Uri.file(defaultPath) } : {}) });
    archive = picked?.[0]?.fsPath;
    if (!archive) return;
  }
  const library = libraryRoot;
  if (!library) return;
  try {
    const summary = await inspectLessonArchive(archive);
    const lessonLanguage = summary.language?.trim().slice(0, 2).toLowerCase();
    if (lessonLanguage === "en" || lessonLanguage === "fr") locale = localeFromLanguage(lessonLanguage);
    const confirmation = importConfirmation(summary, locale);
    const confirmed = await vscode.window.showInformationMessage(confirmation.message, { modal: true, detail: confirmation.detail }, confirmation.action);
    if (confirmed !== confirmation.action) return;
    // BN-1: the lesson the learner imports here is not announced as ready a moment later.
    const lessonPath = join(library, summary.bundleId, "lesson.json");
    libraryWatch?.markOwn(lessonPath);
    // The file the student confirmed, byte for byte: a file swapped since is refused (changed_since_check).
    const expectedArchiveSha256 = summary.archiveSha256;
    let outcome: InstallOutcome = await installLessonArchive(archive, library, { expectedArchiveSha256 });
    // Replace only what the prompt showed: when the library changed meanwhile, the install answers conflict again and the
    // student is asked about what is there now.
    for (let asked = 0; outcome.status === "conflict" && asked < 3; asked++) {
      const conflict = conflictPrompt(outcome.summary, locale, outcome.existingSha256, outcome.carriesCommunity);
      const replace = await vscode.window.showWarningMessage(conflict.message, { modal: true, detail: conflict.detail }, conflict.replace);
      if (replace !== conflict.replace) return;
      libraryWatch?.markOwn(lessonPath); // the answer may have taken longer than the ownership window
      outcome = await installLessonArchive(archive, library, { replace: true, expectedArchiveSha256, expectedExistingSha256: outcome.existingSha256 });
    }
    if (outcome.status === "conflict") return;
    treeProvider?.refresh();
    if (outcome.status === "already_present") void vscode.window.showInformationMessage(alreadyPresentMessage(outcome.summary, locale));
    if (outcome.status === "refreshed") void vscode.window.showInformationMessage(refreshedMessage(outcome.summary, locale));
    await openLesson(context, outcome.bundleRef, "lesson", { bundlesRoot: library });
  } catch (error) {
    vscode.window.showErrorMessage(importErrorMessage(error, locale));
  }
}

/**
 * « Studium: Connect a Moodle site… » (INT-STUDIUM-066, lots 1 and 2): the address in a box, then one of two routes of
 * the package's connect flow, the one the terminal command runs. On a site with the Studium plugin (and not in a remote
 * window, where the browser is not on this machine's loopback) the person confirms on the plugin's page, which shows the
 * code the notification here shows too, and nothing is pasted; otherwise lot 1's route: the site's page in the browser
 * and the copied link pasted in a hidden box. The key reaches the token file (<STUDIUM_HOME>/moodle) and nothing else:
 * no message, log line or address built here holds it, and an error is shown by its code. Cancelling a box or the
 * notification leaves nothing behind and says nothing.
 */
async function connectMoodle(): Promise<void> {
  const locale = extensionLocale;
  const home = studiumHomeDir;
  if (!home) return;
  const prompts = moodlePrompts(locale);
  try {
    const address = await vscode.window.showInputBox({
      prompt: prompts.addressPrompt, placeHolder: prompts.addressPlaceholder, ignoreFocusOut: true,
      validateInput: (value) => validateSiteAddress(value, locale),
    });
    if (!address) return;
    const route = vscode.env.remoteName === undefined ? "auto" : "mobile";
    const start = await beginConnect(address, undefined, { route });
    if (start.route === "plugin") {
      const store = new MoodleSiteStore(moodleStoreRoot(home));
      const outcome = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: pluginWaitingMessage(start.code, locale), cancellable: true },
        async (_progress, cancellation) => {
          const abort = new AbortController();
          const listening = cancellation.onCancellationRequested(() => abort.abort());
          try {
            return await finishPluginConnect(start, store, { open: async (url) => { await vscode.env.openExternal(vscode.Uri.parse(url)); }, signal: abort.signal });
          } catch (error) {
            if (error instanceof Error && error.name === "AbortError") return undefined;
            throw error;
          } finally {
            listening.dispose();
          }
        },
      );
      if (outcome) void vscode.window.showInformationMessage(connectedMessage(outcome.summary, locale) + previousKeyNotice(outcome.previousKey, locale));
      return;
    }
    // e2e F9: the site has the plugin with « Allow Studium to connect » off; read again, best effort.
    if (route === "auto") {
      const plugin = await getPluginPublicInfo(start.siteUrl).catch(() => null);
      if (plugin !== null && !plugin.connectEnabled) void vscode.window.showInformationMessage(pluginConnectOffMessage(locale));
    }
    await vscode.env.openExternal(vscode.Uri.parse(start.launch));
    const pasted = await vscode.window.showInputBox({
      prompt: tokenPrompt(start.config.typeoflogin, locale), placeHolder: prompts.tokenPlaceholder, password: true, ignoreFocusOut: true,
    });
    if (!pasted) return;
    const { summary } = await finishConnect(start, pasted, new MoodleSiteStore(moodleStoreRoot(home)));
    void vscode.window.showInformationMessage(connectedMessage(summary, locale));
  } catch (error) {
    void vscode.window.showErrorMessage(moodleErrorMessage(error, locale));
  }
}

/** Reopen the lesson a restored pane was showing and resume it (the learner id picks the saved progress up). */
async function restoreLessonPanel(context: vscode.ExtensionContext, panel: vscode.WebviewPanel): Promise<void> {
  const last = context.globalState.get<LastLesson>(LAST_LESSON_KEY);
  if (!last || !existsSync(join(last.bundlesRoot, last.bundleRef))) { panel.dispose(); return; }
  await openLesson(context, last.bundleRef, last.rootKind, { bundlesRoot: last.bundlesRoot, panel });
}

/** "Studium : Oublier mes données": erase what THIS extension keeps (its VS Code storage, the run trust memory and
 * the last lesson), after a confirmation that names where an assistant's Studium data lives
 * (<STUDIUM_HOME>/data, written by lesson-mcp under Claude Code or Codex), which it does not touch. */
async function forgetMyData(context: vscode.ExtensionContext): Promise<void> {
  const locale = extensionLocale;
  const action = hostPhrase("forget_data_action", {}, locale);
  const harnessData = join(studiumHomeDir ?? studiumHome(process.env, homedir()), "data");
  const choice = await vscode.window.showWarningMessage(
    hostPhrase("forget_data_prompt", { harness_data: harnessData }, locale), { modal: true }, action);
  if (choice !== action) return;
  try {
    // SEC-4: every lesson-mcp the extension owns (each lesson pane, the @studium chat, notebook sessions, a status
    // refresh in flight) would write its state straight back: close them all, and keep new ones waiting, until the
    // storage is gone.
    for (const close of [...openLessonPanels]) close();
    await withLessonMcpPaused(() => rmSync(learnerDataDir(context), { recursive: true, force: true }));
    await context.globalState.update(TRUSTED_RUNS_KEY, undefined);
    await context.globalState.update(LAST_LESSON_KEY, undefined);
  } catch (e: any) {
    vscode.window.showErrorMessage(hostPhrase("forget_data_failed", { error: e?.message ?? String(e) }, locale));
    return;
  }
  studyStatus = null;
  studyProgress = null;
  applyStudyStatus();
  vscode.window.showInformationMessage(hostPhrase("forget_data_done", {}, locale));
}

/** Open the Getting-Started walkthrough. Its id is `${extensionId}#${walkthroughId}`; deriving the extension
 *  id from context.extension.id is correct whether unpublished (undefined_publisher.studium-vscode) or
 *  published (publisher.studium-vscode) — a hardcoded string would silently open nothing in one of those. */
function openWalkthrough(context: vscode.ExtensionContext) {
  vscode.commands.executeCommand("workbench.action.openWalkthrough", `${context.extension.id}#studium.gettingStarted`, false);
}

/** Courses and community bundles shown in the sidebar, discovered from their configured roots. */
function discoverForTree(context: vscode.ExtensionContext): TreeContents {
  const lessonRoot = resolveLessonBundlesRoot(context);
  const communityRoot = resolveCommunityBundlesRoot(context);
  const canonicalRef = cfg<string>("bundleRef", "atomistique-l1/lesson.json");
  const currentRef = configuredValue<string>("bundleRef")?.trim() ?? "";
  const community = toPickItems(discoverCommunityBundles(communityRoot, canonicalRef))
    .map((pick) => ({ ref: pick.ref, label: pick.label }));
  // BN-1: the library is listed apart only when the lessons folder is another one (a checkout's fixtures/, a folder
  // the learner chose); by default the two are the same folder.
  const library = libraryRoot && !sameFolder(libraryRoot, lessonRoot) ? discoverCoursesInRoot(libraryRoot) : [];
  const coursesSource = libraryRoot && sameFolder(libraryRoot, lessonRoot) ? "library" : "bundles";
  return { courses: discoverCoursesInRoot(lessonRoot), coursesSource, library, currentRef, community };
}

// The `.studium-session/` FILE channel (packages/lesson-session-host/src/session-workspace.ts): the
// universal operator protocol Studium already ingests run results from. When the MCP submit fails, the
// run is parked here instead of being thrown away with the error toast.
const SESSION_DIR = ".studium-session";
const RUN_RESULT_FILE = "run_result.json";

/** Park an assembled RunResult on the file channel so a failed submit_run_result does not lose the run.
 *  Inputs: the workspace folder and the result. Output: true when the file was written. Atomic
 *  (tmp + rename), matching writeRunResult — a reader never sees a half-written file. */
function parkRunResult(wsFolder: string, result: RunResult): boolean {
  const target = join(wsFolder, SESSION_DIR, RUN_RESULT_FILE);
  try {
    mkdirSync(join(wsFolder, SESSION_DIR), { recursive: true });
    writeFileSync(`${target}.tmp`, JSON.stringify(result), "utf8");
    renameSync(`${target}.tmp`, target);
    return true;
  } catch {
    return false; // read-only workspace: the toast below says the run was not saved
  }
}

/** Submit the assembled run to lesson-mcp; if the submit itself fails, PARK it on the file channel so the
 *  learner's completed run is not lost with the error toast (it is ingested without re-running the capsule).
 *  Inputs: the live lesson, the workspace folder, the result. Output: the server's reply, or null when the
 *  submit failed (the learner has already been told where the result went). */
async function submitRunOrPark(lesson: NonNullable<typeof activeLesson>, wsFolder: string, result: RunResult): Promise<Json | null> {
  try {
    return await lesson.call("submit_run_result", { session_id: lesson.sid(), run_result: result });
  } catch (e: any) {
    const locale = lesson.locale();
    const isParked = parkRunResult(wsFolder, result);
    const rescue = isParked
      ? phrase("extension_saved_run", { path: `${SESSION_DIR}/${RUN_RESULT_FILE}` }, locale)
      : phrase("extension_unsaved_run", {}, locale);
    vscode.window.showErrorMessage(phrase("extension_run_submit_failed", { error: e.message, rescue }, locale));
    return null;
  }
}

/** Toggle the live reproduction-scene state on the sidebar + the `when`-clause context key. */
function setReproductionContext(on: boolean) {
  treeProvider?.setReproductionScene(on);
  vscode.commands.executeCommand("setContext", "studium.onReproductionScene", on);
}

/**
 * Surface the learner-time RUN manifest of the current scene as a NATIVE VS Code task. The run protocol
 * is pure delegation — Studium NEVER executes; the OPERATOR's environment does. In VS Code the operator
 * is the user's workspace: get_run_manifest → a shell task that provisions + runs the capsule in the
 * integrated terminal → buildRunResult from the produced outputs → submit_run_result (the host gates
 * advance on ran && passed). This is "let VS Code handle the environment and install" made literal.
 */
async function runReproductionScene() {
  if (!activeLesson || activeLesson.isDisposed()) {
    vscode.window.showInformationMessage(phrase("extension_open_lesson_first", {}, extensionLocale));
    return;
  }
  const lesson = activeLesson;
  const result = await lesson.runExclusive(async () => {
    lesson.pending(phrase("extension_running", {}, lesson.locale()));
    try { await runReproductionForLesson(lesson); }
    finally { lesson.settled(); }
  });
  if (result.status === "busy") {
    vscode.window.showInformationMessage(phrase("extension_action_busy", {}, lesson.locale()));
  }
}

/** Read the bundle file for fingerprinting; null when it is missing or unreasonably large. */
function readBundleBytes(path: string): Buffer | null {
  try {
    if (statSync(path).size > 64 * 1024 * 1024) return null;
    return readFileSync(path);
  } catch { return null; }
}

/** The run confirmation (ENG-02): a modal with the exact command, packages and folder. A bundle the learner
 * chose to trust is remembered by fingerprint, so the same bundle does not ask twice. Returns whether to run. */
async function confirmRun(lesson: NonNullable<typeof activeLesson>, manifest: RunManifest, spec: ReturnType<typeof runManifestToTaskSpec>, cwd: string): Promise<boolean> {
  const locale = lesson.locale();
  const fingerprint = runFingerprint(readBundleBytes(lesson.bundlePath), manifest);
  const trusted = extensionContext?.globalState.get<string[]>(TRUSTED_RUNS_KEY, []) ?? [];
  if (isTrusted(trusted, fingerprint)) return true;
  const consent = runConsent(manifest, spec, cwd, locale);
  const choice = await vscode.window.showWarningMessage(consent.message, { modal: true, detail: consent.detail }, consent.runLabel, consent.trustLabel);
  if (choice === consent.trustLabel) {
    await extensionContext?.globalState.update(TRUSTED_RUNS_KEY, withTrusted(trusted, fingerprint));
    return true;
  }
  if (choice === consent.runLabel) return true;
  vscode.window.showInformationMessage(hostPhrase("run_declined", {}, locale));
  return false;
}

/** Execute one reproduction after the caller has acquired the lesson panel's exclusive gate. */
async function runReproductionForLesson(lesson: NonNullable<typeof activeLesson>) {
  const locale = lesson.locale();
  let manifest: RunManifest | null;
  try {
    manifest = ((await lesson.call("get_run_manifest", { session_id: lesson.sid() })).run_manifest as RunManifest | null) ?? null;
  } catch (e: any) { vscode.window.showErrorMessage(`Studium: ${e.message}`); return; }
  if (!manifest) {
    vscode.window.showInformationMessage(phrase("extension_no_capsule", {}, locale));
    return;
  }
  const wsFolder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!wsFolder) { vscode.window.showErrorMessage(phrase("extension_open_workspace", {}, locale)); return; }

  // ENG-02: the bundle chose this command, package list and folder. Refuse a folder outside the workspace,
  // then show exactly what will run and wait for the learner's go-ahead before anything starts.
  const dirProblem = workingDirProblem(manifest.working_dir);
  if (dirProblem) {
    vscode.window.showErrorMessage(hostPhrase(dirProblem === "absolute" ? "run_refused_absolute" : "run_refused_parent",
      { dir: manifest.working_dir ?? "" }, locale));
    return;
  }
  const spec = runManifestToTaskSpec(manifest);
  const cwd = join(wsFolder, spec.cwd);
  if (!(await confirmRun(lesson, manifest, spec, cwd))) return;
  // A CustomExecution backed by a Pseudoterminal so we CAPTURE the run's stdout (a plain ShellExecution
  // hands us only the exit code). The learner's OWN landmark is parsed from that stdout — without it the
  // run has landmark=null and attestation quarantines it, so the judgment falls back to a canned number
  // instead of grounding on the value the learner actually produced. Studium's BRAIN still never executes:
  // the extension is the operator's harness (VS Code = the operator's environment), and lesson-mcp only
  // ever receives the finished run_result. Capture is in-process (child_process) → cross-platform, no
  // workspace-polluting `tee`.
  const { pty, done } = spawnCapturingPty(spec.command, cwd, manifest.timeout_s);
  const task = new vscode.Task(
    { type: "studium-run", capsule: manifest.capsule_ref },
    vscode.TaskScope.Workspace, spec.name, "studium",
    new vscode.CustomExecution(async () => pty),
  );
  try { await vscode.tasks.executeTask(task); }
  catch (e: any) { vscode.window.showErrorMessage(phrase("extension_task_failed", { error: e.message }, locale)); return; }

  // When the captured process ends, parse the learner's landmark, assemble run_result.json, submit it.
  const { exitCode, stdout } = await done;
  if (lesson.isDisposed()) return;
  const landmark = extractLandmark(stdout, manifest.landmark_pattern);
  // Pass the FULL stdout — buildRunResult evaluates verify_checks against all of it (an early
  // `stdout contains:` marker must not be missed) and stores only a bounded tail on the wire.
  const result = buildRunResult(manifest, {
    exitCode,
    fileExists: (p) => existsSync(join(wsFolder, p)),
    landmark,
    stdout,
  });
  const r = await submitRunOrPark(lesson, wsFolder, result);
  if (!r || lesson.isDisposed()) return;
  try {
    if (r.status === "ran" && r.transition) {
      // ATTESTATION (D5) made legible: a `ran` run always advances (pure-delegation gate), but only an
      // ATTESTED run grounds the next judgment on the learner's OWN result. Surface which happened —
      // "attested = internally consistent with the manifest", NOT "verified genuine" (attestation is
      // structural, brain-only; a perfect forgery still attests — never over-claim the guarantee).
      if (r.attested && r.learner_run_recorded) {
        vscode.window.showInformationMessage(phrase("extension_run_attested", {}, locale));
      } else {
        const why = Array.isArray(r.attestation_reasons) && r.attestation_reasons.length
          ? phrase("extension_attestation_reasons", { reasons: r.attestation_reasons.join(" · ") }, locale) : "";
        vscode.window.showWarningMessage(
          phrase("extension_run_quarantined", { why }, locale),
        );
      }
      if (r.transition.kind === "complete") await lesson.done(r.transition, phrase("extension_lesson_complete", {
        count: r.transition.summary?.scenesCompleted ?? "?",
      }, locale));
      else await lesson.advance(r.transition.presentation, undefined, r.transition.verdict,
        { navigation: r.transition.navigation, self_rating: r.transition.self_rating });
    } else {
      vscode.window.showWarningMessage(phrase("extension_run_rejected", { status: r.status }, locale));
    }
  } catch (e: any) { vscode.window.showErrorMessage(`Studium: ${e.message}`); }
}

/**
 * A vscode.Pseudoterminal that spawns the capsule command in the workspace and CAPTURES its stdout while
 * streaming it to the terminal the learner watches. Returns the pty (for a CustomExecution) plus a `done`
 * promise that resolves with { exitCode, stdout } when the child closes. stderr is echoed to the terminal
 * (no longer silently discarded) but is not parsed for the landmark. Newlines are CRLF-normalized for the
 * terminal. The extension is the OPERATOR's harness here — Studium's brain (lesson-mcp) still never runs.
 */
function spawnCapturingPty(command: string, cwd: string, timeoutS?: number): {
  pty: vscode.Pseudoterminal;
  done: Promise<{ exitCode: number | null; stdout: string }>;
} {
  const writeEmitter = new vscode.EventEmitter<string>();
  const closeEmitter = new vscode.EventEmitter<number>();
  let stdout = "";
  let child: ReturnType<typeof spawn> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settled = false;
  let settle!: (v: { exitCode: number | null; stdout: string }) => void;
  const done = new Promise<{ exitCode: number | null; stdout: string }>((res) => { settle = res; });
  // Settle `done` at most once and always clear the watchdog. Idempotent so 'error' then 'close', a
  // timeout kill, and a terminal-close teardown can all call it without double-resolving or hanging.
  const finish = (exitCode: number | null) => {
    if (timer) { clearTimeout(timer); timer = undefined; }
    if (settled) return;
    settled = true;
    settle({ exitCode, stdout });
  };
  const crlf = (s: string) => s.replace(/\r?\n/g, "\r\n");
  const pty: vscode.Pseudoterminal = {
    onDidWrite: writeEmitter.event,
    onDidClose: closeEmitter.event,
    open: () => {
      writeEmitter.fire(crlf(`$ ${command}\n`));
      try { child = spawn(command, { cwd, shell: true }); }
      catch (e: any) { writeEmitter.fire(crlf(`[studium] spawn error: ${e?.message}\n`)); closeEmitter.fire(1); finish(1); return; }
      // Watchdog: a capsule that never exits (infinite loop, blocked on stdin, network stall) would leave
      // the caller awaiting `done` forever. When the manifest declares a timeout, kill the child at the
      // deadline; its 'close' event then settles `done` (a timed-out run is quarantined, not hung).
      if (timeoutS && timeoutS > 0) {
        timer = setTimeout(() => {
          writeEmitter.fire(crlf(`${phrase("extension_timeout", { seconds: timeoutS }, extensionLocale)}\n`));
          child?.kill();
        }, timeoutS * 1000);
      }
      child.stdout?.on("data", (d: Buffer) => { const s = d.toString(); stdout += s; writeEmitter.fire(crlf(s)); });
      child.stderr?.on("data", (d: Buffer) => { writeEmitter.fire(crlf(d.toString())); });
      child.on("error", (e) => { writeEmitter.fire(crlf(`[studium] ${e.message}\n`)); closeEmitter.fire(1); finish(1); });
      child.on("close", (code) => { closeEmitter.fire(code ?? 0); finish(code); });
    },
    // If the learner closes the terminal before the capsule finishes, KILL the child (it is NOT detached,
    // so it would otherwise be orphaned) and settle `done` (exitCode=null → ran=false) so the awaiting
    // caller resumes instead of hanging. (kill() targets the shell; a deeply-nested grandchild on a hung
    // pipe may outlive it — a known shell:true limitation — but the run protocol is unblocked regardless.)
    close: () => { child?.kill(); finish(null); },
  };
  return { pty, done };
}

function cfg<T>(key: string, fallback: T): T {
  const v = vscode.workspace.getConfiguration("studium").get<T>(key);
  return v === undefined || v === "" ? fallback : v;
}

/** Return only an explicitly stored setting, excluding package defaults. */
function configuredValue<T>(key: string): T | undefined {
  const inspected = vscode.workspace.getConfiguration("studium").inspect<T>(key);
  return inspected?.workspaceFolderValue ?? inspected?.workspaceValue ?? inspected?.globalValue;
}

/** Resolve the lesson BUNDLES_ROOT used by course discovery and canonical lesson opens. */
function resolveLessonBundlesRoot(context: vscode.ExtensionContext): string {
  const repoRoot = cfg<string>("repoRoot", resolve(context.extensionPath, "..", ".."));
  // Unset: a checkout's fixtures/, else the personal library (~/.studium/library), where a lesson an
  // assistant built lands. A packaged VSIX has no checkout, so it must not default to a folder that cannot exist.
  return cfg<string>("bundlesRoot", defaultBundlesRoot({ repoRoot, exists: existsSync, env: process.env, homedir: homedir() }));
}

/** Resolve the optional community root while preserving the lesson root as its fallback. */
function resolveCommunityBundlesRoot(context: vscode.ExtensionContext): string {
  return cfg<string>("communityBundlesRoot", resolveLessonBundlesRoot(context));
}

function bundleExists(bundlesRoot: string, bundleRef: string): boolean {
  const root = resolve(bundlesRoot);
  const candidate = resolve(root, bundleRef);
  const fromRoot = relative(root, candidate);
  if (!fromRoot || isAbsolute(fromRoot) || fromRoot === ".." || fromRoot.startsWith("../") || fromRoot.startsWith("..\\")) return false;
  return existsSync(candidate);
}

/**
 * "Contributions de la classe / Community contributions" — discover the approved, learner-authored
 * community bundles sitting in the bound course's community/ subdir (emitted by the scene-synth
 * decide_item approve path, packages/lesson-session-host/src/community-bundles.ts contract) and let
 * the learner pick one to open. A chosen community bundle opens through the SAME open-lesson path as
 * the canonical bundle (openLesson with the community ref) — the canonical course stays immutable;
 * community items are purely additive. No author identity is ever shown (the emitted bundle is
 * pseudonym-scrubbed; the picker shows only the neutral item id).
 */
async function openCommunityContribution(context: vscode.ExtensionContext) {
  const bundlesRoot = resolveCommunityBundlesRoot(context);
  const canonicalRef = cfg<string>("bundleRef", "atomistique-l1/lesson.json");
  let bundles;
  try {
    bundles = discoverCommunityBundles(bundlesRoot, canonicalRef);
  } catch (e: any) {
    vscode.window.showErrorMessage(hostPhrase("community_scan_failed", { error: e.message }, extensionLocale));
    return;
  }
  if (bundles.length === 0) {
    vscode.window.showInformationMessage(
      phrase("extension_no_community", {}, extensionLocale),
    );
    return;
  }
  const picks = toPickItems(bundles);
  const chosen = await vscode.window.showQuickPick(picks, {
    title: phrase("extension_community_title", {}, extensionLocale),
    placeHolder: phrase("extension_community_placeholder", {}, extensionLocale),
    matchOnDescription: true,
  });
  if (!chosen) return; // dismissed
  // Open the chosen community bundle EXACTLY like the canonical one — reuse openLesson with the
  // community ref as the bundleRef override. resolveBundle / start_lesson_session load it unchanged.
  await openLesson(context, chosen.ref, "community");
}

type LessonRootKind = "lesson" | "community";

/** Let the learner choose a discovered course or another bundles root, persist it, then open it. */
async function pickLesson(context: vscode.ExtensionContext) {
  let bundlesRoot = resolveLessonBundlesRoot(context);
  for (;;) {
    const chosen = await showLessonChoices(bundlesRoot, shippedRootOf(context) !== null);
    if (!chosen) return;
    if (chosen.action === "demo") { await openDemoLesson(context); return; }
    if (chosen.action === "import") { await importLesson(context); return; }
    if (chosen.action === "folder") {
      const selected = await chooseBundlesRoot();
      if (!selected) return;
      bundlesRoot = selected;
      continue;
    }
    if (!chosen.ref) return;
    await saveAndOpenLesson(context, bundlesRoot, chosen.ref);
    return;
  }
}

async function showLessonChoices(bundlesRoot: string, demo: boolean): Promise<LessonPickerChoice | undefined> {
  const courses = discoverCoursesInRoot(bundlesRoot);
  const choices = toLessonPickerChoices(courses, bundlesRoot, extensionLocale, { demo, importFile: true });
  return vscode.window.showQuickPick(choices, {
    title: phrase("picker_title", {}, extensionLocale),
    // BN-3: no course in the folder (the demo and the folder action are always listed): say where the learner's lesson
    // will come from, and to try the demo meanwhile when it ships.
    placeHolder: courses.length === 0
      ? phrase(demo ? "picker_empty_demo" : "picker_empty", {}, extensionLocale)
      : phrase("picker_choose", {}, extensionLocale),
    matchOnDescription: true,
    matchOnDetail: true,
  });
}

async function chooseBundlesRoot(): Promise<string | undefined> {
  const selected = await vscode.window.showOpenDialog({
    title: phrase("picker_folder_title", {}, extensionLocale),
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
  });
  return selected?.[0]?.fsPath;
}

/** The lessons shipped with Studium that the launched server reads (data-paths.ts), or null. */
function shippedRootOf(context: vscode.ExtensionContext): string | null {
  const repoRoot = cfg<string>("repoRoot", resolve(context.extensionPath, "..", ".."));
  return shippedLessonsRoot({ extensionPath: context.extensionPath, repoRoot, exists: existsSync });
}

/** « Try the demo lesson »: « Discover Studium » in VS Code's display language (not the last lesson's), opened from
 * the shipped folder. It is never saved as the learner's course (studium.bundlesRoot and studium.bundleRef stay theirs). */
async function openDemoLesson(context: vscode.ExtensionContext): Promise<void> {
  const root = shippedRootOf(context);
  const ref = demoLessonRef(localeFromLanguage(vscode.env.language));
  if (!root || !existsSync(join(root, ref))) {
    vscode.window.showErrorMessage(hostPhrase("demo_missing", { path: root ? join(root, ref) : ref }, extensionLocale));
    return;
  }
  await openLesson(context, ref, "lesson", { bundlesRoot: root });
}

/** Save the chosen course where the tree, the chat and the notebook read it. A folder or a workspace keeps its own
 * course; with none open (VS Code just installed) there are no workspace settings to write, so it goes to the user's. */
async function saveLessonSelection(bundlesRoot: string, bundleRef: string): Promise<void> {
  const configuration = vscode.workspace.getConfiguration("studium");
  const target = vscode.workspace.workspaceFile || vscode.workspace.workspaceFolders?.length
    ? vscode.ConfigurationTarget.Workspace
    : vscode.ConfigurationTarget.Global;
  await configuration.update("bundlesRoot", bundlesRoot, target);
  await configuration.update("bundleRef", bundleRef, target);
}

/** Save the choice, then open the lesson from the chosen folder. A settings file that cannot be written (read-only,
 * malformed, unsaved changes) costs the saved choice, never the lesson: the learner is told and the lesson opens. */
async function saveAndOpenLesson(context: vscode.ExtensionContext, bundlesRoot: string, bundleRef: string): Promise<void> {
  try {
    await saveLessonSelection(bundlesRoot, bundleRef);
  } catch (error: any) {
    void vscode.window.showWarningMessage(phrase("extension_save_course_failed", { error: error?.message ?? String(error) }, extensionLocale));
  }
  treeProvider?.refresh();
  await openLesson(context, bundleRef, "lesson", { bundlesRoot });
}

/** Where an open comes from when it is not the settings: an explicit bundles root (a link, "Open this lesson",
 * a restored pane) and, for a restored pane, the panel VS Code already created. preserveFocus: the lesson opened by
 * itself (studium.openLessonWhenReady) leaves the focus where it was, in the assistant's chat. */
interface OpenLessonOptions { bundlesRoot?: string; panel?: vscode.WebviewPanel; preserveFocus?: boolean; }

/** The panes open now, by lesson file: opening a lesson already open shows its pane instead of a second one. */
const openLessonPanes = new Map<string, vscode.WebviewPanel>();

async function openLesson(
  context: vscode.ExtensionContext,
  bundleRefOverride?: string,
  rootKind: LessonRootKind = "lesson",
  options: OpenLessonOptions = {},
) {
  // The extension ships inside the monorepo (apps/studium-vscode); default repoRoot = ../../ .
  const repoRoot = cfg<string>("repoRoot", resolve(context.extensionPath, "..", ".."));
  const lessonBundlesRoot = resolveLessonBundlesRoot(context);
  const configuredRef = configuredValue<string>("bundleRef")?.trim();
  if (!bundleRefOverride && needsLessonPicker(configuredRef, (ref) => bundleExists(lessonBundlesRoot, ref))) {
    await pickLesson(context);
    return;
  }
  let serverLaunch;
  try {
    serverLaunch = resolveServerLaunch(context.extensionPath, repoRoot);
  } catch (e: any) {
    const open = phrase("extension_open_settings", {}, extensionLocale);
    vscode.window.showErrorMessage(`Studium: ${e.message}`, open).then((pick) => {
      if (pick === open) vscode.commands.executeCommand("workbench.action.openSettings", "studium.repoRoot");
    });
    return;
  }
  // Default to the repo's own fixtures/ + the atomistique bundle, so it runs zero-config from any
  // clone. Override studium.bundlesRoot / studium.bundleRef to point elsewhere. A community bundle
  // opened via "Contributions de la classe" passes its ref as bundleRefOverride — it loads through
  // this SAME path as the canonical bundle (the course stays immutable; community items are additive).
  // When opening a community bundle, root BUNDLES_ROOT at the SAME root discovery used
  // (resolveCommunityBundlesRoot honours studium.communityBundlesRoot) so the community ref resolves; a
  // canonical open keeps the plain lesson bundlesRoot.
  const bundlesRoot = options.bundlesRoot ?? (rootKind === "community" ? resolveCommunityBundlesRoot(context) : lessonBundlesRoot);
  const bundleRef = bundleRefOverride ?? configuredRef!;
  // BN-1: a lesson the learner opens here is not announced as ready a moment later.
  libraryWatch?.markOwn(join(bundlesRoot, bundleRef));
  const paneKey = join(bundlesRoot, bundleRef);
  const already = options.panel ? undefined : openLessonPanes.get(paneKey);
  if (already) { already.reveal(undefined, options.preserveFocus ?? false); return; }
  const learnerId = cfg<string>("learnerId", "vscode-learner");
  const assets = cfg<"vendor" | "cdn">("assets", "vendor");
  const paneOptions = { enableScripts: true, localResourceRoots: [vscode.Uri.file(join(context.extensionPath, "media")), vscode.Uri.file(join(context.extensionPath, "dist", "panel"))] };
  // A restored pane arrives already created, without its options or content: give it both.
  // Layout (owner, 26 Nov 2026: « les fenêtres sont un peu chaotiques »): the lesson opens as a tab of the editor area
  // the learner was in, at full width, not beside it; the chat stays in its side bar.
  const panel = options.panel ?? vscode.window.createWebviewPanel(
    LESSON_VIEW_TYPE, phrase("extension_lesson_panel", {}, extensionLocale),
    { viewColumn: vscode.ViewColumn.Active, preserveFocus: options.preserveFocus ?? false },
    { ...paneOptions, retainContextWhenHidden: true },
  );
  openLessonPanes.set(paneKey, panel);
  panel.onDidDispose(() => { if (openLessonPanes.get(paneKey) === panel) openLessonPanes.delete(paneKey); });
  if (options.panel) { panel.webview.options = paneOptions; panel.title = phrase("extension_lesson_panel", {}, extensionLocale); }
  panel.webview.html = paneHtml(panel.webview, context.extensionPath, assets, extensionLocale);

  // Register disposal BEFORE the asynchronous connection starts. If the learner closes the pane
  // while the subprocess is still opening, the lifecycle closes the late connection on arrival.
  const lifecycle = new LessonPanelLifecycle<LessonMcp>();
  let panelDisposed = false;
  panel.onDidDispose(() => { panelDisposed = true; lifecycle.dispose(); void refreshStudyStatus(context); });

  // 1) connect to lesson-mcp over stdio
  // Learner state goes to VS Code's own storage whatever the telemetry setting says (ENG-03).
  const env = lessonServerEnv(context, bundlesRoot);
  const mcpLog = resolveLogSink();
  mcpLog(`[studium] lesson-mcp launch: ${describeServerLaunch(serverLaunch)}`);
  let mcp: LessonMcp | null;
  try {
    mcp = await lifecycle.connect(() => connectLessonMcp({ launch: serverLaunch, env }));
  } catch (e: any) {
    if (panelDisposed) return;
    panel.webview.postMessage({
      type: "error",
      message: phrase("extension_connection_failed", { error: e.message }, extensionLocale),
    });
    vscode.window.showErrorMessage(hostPhrase("connect_failed_notification", { error: e.message }, extensionLocale));
    return;
  }
  if (!mcp) return;
  const call = mcp.call;
  panel.webview.postMessage({ type: "loading", message: phrase("extension_service_ready", {}, extensionLocale) });
  // Say which server actually answered (version, bundled-vs-source, build date, git sha) in the
  // output channel, so a stale VSIX or a source checkout is a readable fact rather than a guess
  // (audit 2026-10-29, P11/V2). Best-effort: an older server without get_server_info still runs.
  try {
    const serverInfo = await call("get_server_info", {}) as any;
    mcpLog(serverInfoLine(serverInfo));
    const warning = serverBuildWarning(serverInfo, repoRoot);
    if (warning) mcpLog(warning);
  }
  catch (e: any) { mcpLog(`[studium] get_server_info unavailable: ${e?.message ?? e}`); }
  if (panelDisposed) return;

  let sid = "";
  let locale: Locale = extensionLocale;

  // Companion live GRAPH panel (typed-graph-lens). The extension turns the GraphView from
  // get_workflow_graph into Cytoscape elements + a stylesheet (same package the host used to build
  // it) and posts them; graph-pane.js just lays out + renders. Repainted each turn, in lockstep.
  const showGraph = cfg<boolean>("showGraph", true);
  const graphMode = cfg<"student" | "teacher">("graphView", "student");
  // Live per-concept mastery is a learner-model / teacher signal: showing it to the student during a
  // quiz leaks the answer (click options, watch which raises mastery). Off by default; on for demos.
  const showMastery = cfg<boolean>("showMastery", false);
  // Modality-adaptive rendering (Ciussi, "comment mieux apprendre si je suis visuel"): the learner
  // declares whether they learn better VISUALLY or TEXTUALLY, and the SAME scene's artifacts are
  // reordered + emphasized to lead with that modality. 'balanced' = current behaviour. Content-
  // preserving — selectRenderOrder only permutes + tags, never drops an artifact.
  const modalityPref = cfg<ModalityPreference>("modalityPreference", "balanced");
  let graphPanel: vscode.WebviewPanel | undefined;
  if (showGraph) {
    // The graph is a tab behind the lesson, in the same editor area: one click away, never a third column.
    const gp = vscode.window.createWebviewPanel(
      "studiumGraph", phrase("extension_graph_panel", {}, extensionLocale),
      { viewColumn: panel.viewColumn ?? vscode.ViewColumn.Active, preserveFocus: true },
      { enableScripts: true, localResourceRoots: [vscode.Uri.file(join(context.extensionPath, "media")), vscode.Uri.file(join(context.extensionPath, "dist", "panel"))], retainContextWhenHidden: true },
    );
    gp.webview.html = graphHtml(gp.webview, context.extensionPath, assets, extensionLocale);
    gp.onDidDispose(() => { if (graphPanel === gp) graphPanel = undefined; });
    graphPanel = gp;
    panel.reveal(panel.viewColumn, options.preserveFocus ?? true);
  }
  panel.onDidDispose(() => { try { graphPanel?.dispose(); } catch { /* already gone */ } });
  const pushGraph = async () => {
    if (!graphPanel || !sid) return;
    try {
      const g = (await call("get_workflow_graph", { session_id: sid })).graph as GraphView | null;
      if (!g || !graphPanel) return; // graphPanel may have been disposed during the await
      const view = graphMode === "student" ? egoFilter(g) : g;
      graphPanel.webview.postMessage({
        // VSC-5: graph-pane.js words its chrome from these (its built-in defaults are French).
        type: "graph", locale, strings: browserPhrases(locale), elements: toCytoscape(view), style: buildStylesheet(),
        title: g.title ?? "", legend: g.legend ?? [], focus: g.focus ?? null, mode: graphMode,
      });
    } catch { /* the graph is best-effort; never let it break the lesson */ }
  };

  /** Keep legacy envelopes while the shared renderer consumes the complete view. */
  const postView = async (view: PanelView) => {
    if (panelDisposed || lifecycle.isDisposed()) return;
    sid = view.session_id;
    locale = view.locale;
    extensionLocale = locale;
    treeProvider?.setLocale(locale);
    panel.title = phrase("extension_lesson_panel", {}, locale);
    if (graphPanel) graphPanel.title = phrase("extension_graph_panel", {}, locale);
    panel.webview.postMessage({ ...legacyPanelMessage(view), view });
    // The status bar shows where the lesson stands (a version-2 view says it in one line).
    lessonStatusLine = view.kind === "done" ? null : view.status_line ?? null;
    applyStudyStatus();
    const isReproScene = view.kind === "scene" && view.scene?.type === "reproduction" && !!view.scene.run_manifest;
    setReproductionContext(isReproScene);
    if (isReproScene) vscode.window.showInformationMessage(phrase("extension_reproduction_notice", {}, locale));
    if (view.kind === "scene") await pushGraph();
    if (view.kind === "done" || view.recall_rated) void refreshStudyStatus(context);
  };
  const pushScene = async () => postView((await call("get_panel_view", { session_id: sid })).panel);

  // Expose this lesson to the top-level "Run reproduction" command (it drives get_run_manifest →
  // native task → submit_run_result against this live session). Latest open wins; cleared on dispose.
  // The dispose-clear guards by OBJECT IDENTITY (not sid value) so it can't null a different live
  // lesson during the brief window where two sessions share the empty sentinel sid (pre-start).
  const thisLesson = {
    call,
    sid: () => sid,
    locale: () => locale,
    bundlePath: join(bundlesRoot, bundleRef),
    close: () => { if (!panelDisposed) panel.dispose(); },
    isDisposed: () => panelDisposed || lifecycle.isDisposed(),
    advance: () => pushScene(),
    done: () => pushScene(),
    runExclusive: <TResult>(action: () => Promise<TResult>) => lifecycle.runExclusive(action),
    pending: (message: string) => { if (!panelDisposed) panel.webview.postMessage({ type: "action_pending", message }); },
    settled: () => { if (!panelDisposed) panel.webview.postMessage({ type: "action_settled" }); },
  };
  activeLesson = thisLesson;
  openLessonPanels.add(thisLesson.close);
  panel.onDidDispose(() => {
    openLessonPanels.delete(thisLesson.close);
    if (activeLesson === thisLesson) { activeLesson = null; lessonStatusLine = null; applyStudyStatus(); }
    setReproductionContext(false); // the run action is scene-scoped; clear it when the lesson closes
  });

  // 2) learner actions from the pane → MCP calls → next render (pair by pair)
  panel.webview.onDidReceiveMessage(async (msg: Json) => {
    // Walkthrough 2026-11-07: the pane's « Rouvrir la leçon », offered when the server lost the session. The stale pane
    // closes and the same lesson opens again in a new one (a fresh server, which resumes the learner's progress).
    if (msg?.type === "reopen") {
      if (!panelDisposed) panel.dispose();
      await openLesson(context, bundleRef, rootKind, { bundlesRoot });
      return;
    }
    try {
      const result = await lifecycle.runExclusive(async () => {
        if (msg.type === "run") {
          thisLesson.pending(phrase("extension_running", {}, locale));
          try { await runReproductionForLesson(thisLesson); } finally { thisLesson.settled(); }
          return;
        }
        if (msg.type === "pickCourse") {
          panel.webview.postMessage({ type: "action_settled" });
          void vscode.commands.executeCommand("studium.pickLesson");
          return;
        }
        // The display delay the pane measured travels beside the action, never inside it.
        const { client_ms: reportedDelay, ...sent } = msg;
        const delay = ClientMsSchema.safeParse(reportedDelay);
        if (sent.type === "rateRecall" && !parseRateRecall(sent)) return;
        let action: Json = sent;
        if (msg.type === "end") {
          const ok = await vscode.window.showWarningMessage(phrase("extension_forget_prompt", {}, locale),
            { modal: true }, phrase("extension_forget_action", {}, locale));
          if (ok !== phrase("extension_forget_action", {}, locale)) {
            panel.webview.postMessage({ type: "action_settled" });
            return;
          }
          action = { type: "end", confirmed: true };
        }
        const parsed = PanelActionSchema.safeParse(action);
        if (!parsed.success) return;
        const view: PanelView = (await call("panel_action", {
          session_id: sid, action: parsed.data, ...(delay.success ? { client_ms: delay.data } : {}),
        })).panel;
        if (parsed.data.type === "end" && parsed.data.confirmed) {
          panel.dispose();
          vscode.window.showInformationMessage(phrase("extension_forget_done", {}, locale));
          void refreshStudyStatus(context);
          return;
        }
        await postView(view);
      });
      if (result.status === "busy") {
        // A busy gate must answer, or the pane stays pending.
        if (!panelDisposed) panel.webview.postMessage({ type: "action_error", message: phrase("extension_action_busy", {}, locale) });
        return;
      }
    } catch (e: any) {
      // UX-09: the learner reads a localised, actionable line; the server's own words (tool name, scene ids) go to
      // the output channel. The error names the action it answers, so the pane can drop a stale one.
      resolveLogSink()(`[studium] ${String(msg?.type)} failed: ${e?.message ?? e}`);
      // A session the server no longer knows: its reason goes to the pane, whose renderer says « Séance perdue » and
      // offers to reopen (it reads only the « session not found » prefix and never shows the rest).
      if (!panelDisposed) {
        panel.webview.postMessage({ type: "action_error", action: msg?.type, ...(msg?.type === "rateRecall" ? { sceneId: msg.sceneId } : {}),
          message: sessionLostReason(e) ?? phrase("extension_action_failed", {}, locale) });
      }
    }
  });

  // 3) start
  try {
    // The server cannot detect this webview: the extension says it is a native pane (INT-STUDIUM-058 § 2.4).
    const opened = await call("open_lesson_panel", {
      bundle_ref: bundleRef, learner_id: learnerId, show_mastery: showMastery, modality_preference: modalityPref, surface: "pane",
    });
    sid = opened.panel.session_id;
    // Remember what this pane shows, so a window reload can reopen it (see restoreLessonPanel).
    void context.globalState.update(LAST_LESSON_KEY, { bundlesRoot, bundleRef, rootKind } satisfies LastLesson);
    await postView(opened.panel);
    vscode.window.showInformationMessage(phrase("extension_started", { bundle: bundleRef }, locale));
  } catch (e: any) {
    // Replace the loading placeholder with an in-pane error so the panel is never stuck on "Chargement…".
    if (panelDisposed) return;
    lifecycle.dispose();
    if (activeLesson === thisLesson) activeLesson = null;
    setReproductionContext(false);
    panel.webview.postMessage({ type: "error", message: phrase("extension_start_failed", { error: e.message }, locale) });
    vscode.window.showErrorMessage(phrase("extension_start_failed_notification", { error: e.message }, locale));
  }
}

/** MCP implementation for hosts that compose locally; the extension normally consumes panel tools. */
export function mcpBackend(call: (name: string, args: Json) => Promise<Json>, assets: { bundlesRoot: string }): PanelBackend {
  return {
    getCurrentScene: async id => (await call("get_current_scene", { session_id: id })).presentation,
    getSceneArtifacts: async id => (await call("get_scene_artifacts", { session_id: id })).scene_assets,
    getSessionState: async id => (await call("get_session_state", { session_id: id })).state,
    submitResponse: async (id, input) => (await call("submit_response", { session_id: id, input })).transition,
    submitTurn: (id, text) => call("submit_turn", { session_id: id, text }),
    requestHint: async id => (await call("request_hint", { session_id: id })).hint,
    rateRecall: (id, sceneId, grade) => call("rate_recall", { session_id: id, scene_id: sceneId, grade }),
    startReviewSession: learnerId => call("start_review_session", { learner_id: learnerId }),
    startLessonSession: (bundleRef, learnerId) => call("start_lesson_session", { bundle_ref: bundleRef, learner_id: learnerId }),
    forgetSession: id => call("forget_session", { session_id: id }),
    getNextReinforcement: id => call("get_next_reinforcement", { session_id: id }),
    inlineImage: (asset, bundleRef) => inlineImageAsset(assets.bundlesRoot, bundleRef, asset),
  };
}

/** Translate a shared view into the unchanged webview protocol during P1. */
export function legacyPanelMessage(view: PanelView): Json {
  if (view.recall_rated) return { type: "recall_rated", ...view.recall_rated, ...(view.completion ? { completion: view.completion } : {}) };
  if (view.hint) return { type: "hint", ...view.hint };
  if (view.turn_result) return { type: "turn_result", ...view.turn_result };
  if (view.kind === "notice" || view.kind === "error") return { type: view.kind === "notice" ? "action_notice" : "action_error", message: view.message };
  return { ...view, type: view.kind === "done" ? "done" : "render" };
}

function nonce() { return Array.from({ length: 16 }, () => "abcdef0123456789"[Math.floor(Math.random() * 16)]).join(""); }

function paneHtml(webview: vscode.Webview, extPath: string, assets: "vendor" | "cdn", locale: Locale): string {
  const media = (f: string) => webview.asWebviewUri(vscode.Uri.file(join(extPath, "dist", "panel", f)));
  const n = nonce();
  // Marked + KaTeX + Vega(-Lite/-Embed) + 3Dmol make prose, equations, plots and molecules rich; if they do not
  // load, the renderer degrades to styled code + an inline-SVG bar chart (same code path). `vendor` (the default)
  // ships the libs inside media/vendor: air-gap safe, and the pane loads nothing from the network. `cdn` is the
  // learner's opt-in to network assets: the same files from jsdelivr, pinned to the vendored versions and checked
  // by Subresource Integrity, and only then may remote images load (ENG-10).
  const cdn = assets === "cdn";
  const origin = cdn ? "https://cdn.jsdelivr.net" : "";
  const csp = [
    `default-src 'none'`,
    `img-src ${webview.cspSource} data:${cdn ? " https:" : ""}`,
    `style-src ${webview.cspSource} ${origin} 'unsafe-inline'`,
    `font-src ${webview.cspSource} ${origin}`,
    `script-src 'nonce-${n}' ${origin}`,
  ].join("; ");
  // [jsdelivr path, vendored copy, sha384 of those exact bytes]: the CDN file must be the vendored one.
  type Lib = readonly [cdnPath: string, vendored: string, integrity: string];
  const katexCss: Lib = ["katex@0.16.9/dist/katex.min.css", "vendor/katex/katex.min.css", "sha384-n8MVd4RsNIU0tAv4ct0nTaAbDJwPJzDEaqSD1odI+WdtXRGWt2kTvGFasHpSy3SV"];
  const scripts: Lib[] = [
    ["marked@15.0.12/marked.min.js", "vendor/marked.min.js", "sha384-948ahk4ZmxYVYOc+rxN1H2gM1EJ2Duhp7uHtZ4WSLkV4Vtx5MUqnV+l7u9B+jFv+"],
    ["katex@0.16.9/dist/katex.min.js", "vendor/katex/katex.min.js", "sha384-XjKyOOlGwcjNTAIQHIpgOno0Hl1YQqzUOEleOLALmuqehneUG+vnGctmUb0ZY0l8"],
    ["katex@0.16.9/dist/contrib/mhchem.min.js", "vendor/katex/mhchem.min.js", "sha384-ifpG+NlgMq0kvOSGqGQxW1mJKpjjMDmZdpKGq3tbvD3WPhyshCEEYClriK/wRVU0"],
    ["vega@5.33.1/build/vega.min.js", "vendor/vega.min.js", "sha384-NMXhl2TbCXxcN7o4ROC56Funm78m4AylL8gMg/7Kn4YU+wrm23K9l7cY8lDRXQ9d"],
    ["vega-lite@5.23.0/build/vega-lite.min.js", "vendor/vega-lite.min.js", "sha384-D9LYH0esGjcxQJsBuxOuXtCDJGXRWW1+KhluzWPqi0rLJmiR/ygPChefaD+rFFDQ"],
    ["vega-embed@6.29.0/build/vega-embed.min.js", "vendor/vega-embed.min.js", "sha384-M+Ax7e/WFJpxSOF09HzI+Sj4wg9ottVd/uxmV2ItGGh02fLH28t2FAOJx3TJBap5"],
    ["3dmol@2.5.5/build/3Dmol-min.js", "vendor/3Dmol-min.js", "sha384-OsczYbldvrHgslr9fFp/i4GiLSeuw9l+QIlv99ITw8soOwXcoGeflFMLg+CU/X1d"],
  ];
  const source = ([cdnPath, vendored]: Lib) => (cdn ? `https://cdn.jsdelivr.net/npm/${cdnPath}` : String(media(vendored)));
  const integrity = (lib: Lib) => (cdn ? ` integrity="${lib[2]}" crossorigin="anonymous"` : "");
  const libs = scripts.map((lib) => `<script defer nonce="${n}" src="${source(lib)}"${integrity(lib)}></script>`).join("\n");
  const strings = JSON.stringify(browserPhrases(locale)).replace(/</g, "\\u003c");
  // C8: the design tokens, their components, then the bridge to the editor theme; the pane's own sheet last, so
  // it also repaints the shared contextual help. `st-scope` keeps the host's vscode-* body classes.
  return `<!doctype html><html lang="${locale}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<link rel="stylesheet" href="${media("studium-tokens.css")}">
<link rel="stylesheet" href="${media("studium-components.css")}">
<link rel="stylesheet" href="${media("studium-vscode-bridge.css")}">
<link rel="stylesheet" href="${source(katexCss)}"${integrity(katexCss)}>
${libs}
<style>${helpStyles}</style>
<link rel="stylesheet" href="${media("artifact-pane.css")}">
</head><body class="st-scope" data-remote-images="${cdn ? "allowed" : "blocked"}">${lessonHelpTemplates()}<div id="pane"><div class="loading" role="status"><span class="loading-mark" aria-hidden="true"></span><div><strong>${phrase("pane_opening", {}, locale)}</strong><span>${phrase("extension_loading_lesson", {}, locale)}</span></div></div></div>
<div id="pane-live" class="visually-hidden" role="status" aria-live="polite" aria-atomic="true"></div>
<script type="application/json" id="studium-strings" nonce="${n}">${strings}</script>
<script defer nonce="${n}" src="${media("artifact-pane.js")}"></script>
<script defer nonce="${n}" src="${media("bridge-vscode.js")}"></script>
</body></html>`;
}

// The companion GRAPH webview: Cytoscape + dagre (+ the cytoscape-dagre adapter). The elements and
// stylesheet are computed host-side from the GraphView; graph-pane.js only lays out + renders. It speaks the
// lesson language (VSC-3 lang, VSC-5 strings), paints with the design tokens (C8) and pins CDN files by SRI.
function graphHtml(webview: vscode.Webview, extPath: string, assets: "vendor" | "cdn", locale: Locale): string {
  const media = (f: string) => webview.asWebviewUri(vscode.Uri.file(join(extPath, "dist", "panel", f)));
  const n = nonce();
  const cdn = assets === "cdn";
  const origin = cdn ? "https://cdn.jsdelivr.net" : "";
  const csp = [
    `default-src 'none'`,
    `img-src ${webview.cspSource} data:`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `font-src ${webview.cspSource}`,
    `script-src 'nonce-${n}' ${origin}`,
  ].join("; ");
  // [jsdelivr path, vendored copy, sha384 of those exact bytes] (ENG-10: the CDN file must be the vendored one).
  type Lib = readonly [cdnPath: string, vendored: string, integrity: string];
  const scripts: Lib[] = [
    ["cytoscape@3.34.0/dist/cytoscape.min.js", "vendor/cytoscape.min.js", "sha384-K+k+ywfDuvV9dwg+bwsVE0WGkrTnqFamaER+ydBgMFQTtlI0jdI9no9AjkQHwh/T"],
    ["dagre@0.8.5/dist/dagre.min.js", "vendor/dagre.min.js", "sha384-2IH3T69EIKYC4c+RXZifZRvaH5SRUdacJW7j6HtE5rQbvLhKKdawxq6vpIzJ7j9M"],
    ["cytoscape-dagre@4.0.0/dist/cytoscape-dagre.js", "vendor/cytoscape-dagre.js", "sha384-NF9TNU/y06b6xPvq8ROT3WRFrfmNyut2Z/UZ/TSHCB8I/nbFqO3ZpeGF1ERvj2Sd"],
  ];
  const libs = scripts.map(([cdnPath, vendored, integrity]) => cdn
    ? `<script defer nonce="${n}" src="https://cdn.jsdelivr.net/npm/${cdnPath}" integrity="${integrity}" crossorigin="anonymous"></script>`
    : `<script defer nonce="${n}" src="${media(vendored)}"></script>`).join("\n");
  return `<!doctype html><html lang="${locale}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<link rel="stylesheet" href="${media("studium-tokens.css")}">
<link rel="stylesheet" href="${media("studium-components.css")}">
<link rel="stylesheet" href="${media("studium-vscode-bridge.css")}">
<link rel="stylesheet" href="${media("graph-pane.css")}">
${libs}
<style>${helpStyles}</style>
</head><body class="st-scope">${graphHelp()}<div id="graph"></div><div id="legend"></div>
<script defer nonce="${n}" src="${media("graph-pane.js")}"></script>
<script defer nonce="${n}" src="${media("bridge-vscode.js")}"></script>
</body></html>`;
}
