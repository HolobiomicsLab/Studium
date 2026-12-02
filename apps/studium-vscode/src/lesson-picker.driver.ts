// lesson-picker.driver.ts — pure course discovery plus the thin node:fs adapter. No VS Code host.
//   node_modules/.pnpm/node_modules/.bin/tsx apps/studium-vscode/src/lesson-picker.driver.ts [bundles-root]
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { approvalLabel, discoverCourses, discoverCoursesInRoot, needsLessonPicker, toLessonPickerChoices } from "./lesson-picker.js";

const failures: string[] = [];
let checks = 0;
function expect(condition: boolean, message: string) { checks++; if (!condition) failures.push(message); }

const bundle = (title: string, target: string, language: string, validatedBy: string, authoring?: Record<string, unknown>) => JSON.stringify({
  metadata: { title, target, language, ...(authoring === undefined ? {} : { authoring }) },
  validated_by: validatedBy,
});

// Pure discovery accepts root JSON and course/lesson.json, rejects unrelated/deep/ignored paths, and sorts refs.
{
  const courses = discoverCourses([
    { ref: "zeta/lesson.json", contents: bundle("Zeta", "M1", "en", "Teacher Z") },
    { ref: "wave-scenes.json", contents: bundle("Wave scenes", "L1", "fr", "Teacher W") },
    { ref: "courses/not-a-lesson.json", contents: bundle("Wrong shape", "L2", "fr", "Teacher X") },
    { ref: "node_modules/hidden/lesson.json", contents: bundle("Hidden", "L3", "en", "Teacher H") },
    { ref: "broken.json", contents: "not json" },
  ]);
  expect(courses.map((course) => course.ref).join(",") === "wave-scenes.json,zeta/lesson.json", "pure discovery keeps supported refs in deterministic order");
  expect(courses[0]?.title === "Wave scenes" && courses[0]?.approval.state === "none", "pure discovery reads course metadata; a validated_by text alone gives no approval");
  const picks = toLessonPickerChoices(courses, "/courses");
  expect(picks[0]?.description === "L1 · fr" && picks[0]?.detail === "wave-scenes.json · aucune approbation enregistrée", "picker items expose target, language, ref, and the approval state (not validated_by)");
  expect(picks.at(-1)?.action === "folder" && picks.at(-1)?.detail === "/courses", "picker always offers another bundles-root folder");
  expect(!picks.some((pick) => pick.action === "demo"), "without the shipped demo, the picker offers none");
  // 2026-11-25: the demo shipped with Studium, labelled as such, after the courses and before the folder action.
  const withDemo = toLessonPickerChoices(courses, "/courses", "en", { demo: true });
  const demo = withDemo.at(-2);
  expect(demo?.action === "demo" && withDemo.length === picks.length + 1, "with the shipped demo, the picker offers it just before the folder action");
  expect(/Discover Studium/.test(demo?.label ?? "") && /shipped with Studium/.test(demo?.description ?? ""), "the demo choice is named and says it ships with Studium (en)");
  // Changed: 2026-11-25, the demo carries an approval record now: its choice says who drafted it and claims nothing about a
  // teacher, so it stays true whether the record matches, is stale or is missing.
  expect(/^Drafted by an AI agent from Studium's documentation\./.test(demo?.detail ?? "") && !/teacher/.test(demo?.detail ?? ""),
    `the demo choice says who drafted it and claims nothing about a teacher (en; got ${demo?.detail})`);
  const demoFr = toLessonPickerChoices([], "/courses", "fr", { demo: true });
  expect(demoFr[0]?.action === "demo" && /Découvrir Studium/.test(demoFr[0]?.label ?? "") && /livrée avec Studium/.test(demoFr[0]?.description ?? ""),
    "an empty folder still offers the demo first (fr)");
  expect(/^Rédigée par l'IA à partir de la documentation de Studium\./.test(demoFr[0]?.detail ?? "") && !/enseignant/.test(demoFr[0]?.detail ?? ""),
    `the demo choice says who drafted it and claims nothing about a teacher (fr; got ${demoFr[0]?.detail})`);
  // Route A, lot 1: « Import a lesson file… » (a .studium.zip from a course page), after the courses, before the demo
  // (which stays just before the folder action).
  const withImport = toLessonPickerChoices(courses, "/courses", "en", { demo: true, importFile: true });
  const importChoice = withImport.at(-3);
  expect(withImport.map((c) => c.action).join(",") === "course,course,import,demo,folder",
    `the import action sits after the courses and before the demo (got ${withImport.map((c) => c.action).join(",")})`);
  expect(/Import a lesson file…/.test(importChoice?.label ?? "") && /\.studium\.zip/.test(importChoice?.description ?? ""), `the import choice is named and says which file (en; got ${importChoice?.label} / ${importChoice?.description})`);
  const importFr = toLessonPickerChoices([], "/courses", "fr", { importFile: true }).find((c) => c.action === "import");
  expect(/Importer un fichier de leçon…/.test(importFr?.label ?? ""), `and in French (got ${importFr?.label})`);
}

// Review 2026-11-27, item 3: a dot folder (a leftover .studium-import-* of an interrupted import) is never entered, as
// the server's catalog does not.
{
  const root = mkdtempSync(join(tmpdir(), "studium-picker-dot-"));
  try {
    for (const dir of ["visible", ".studium-import-abc/new", ".hidden"]) mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, "visible", "lesson.json"), bundle("Visible", "L1", "fr", "T"));
    writeFileSync(join(root, ".studium-import-abc", "new", "lesson.json"), bundle("Leftover", "L1", "fr", "T"));
    writeFileSync(join(root, ".hidden", "lesson.json"), bundle("Hidden", "L1", "fr", "T"));
    const refs = discoverCoursesInRoot(root).map((course) => course.ref);
    expect(JSON.stringify(refs) === JSON.stringify(["visible/lesson.json"]), `dot folders are not listed (got ${JSON.stringify(refs)})`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// Approval state comes from approval.json bound to the bytes of the lesson; validated_by text never shows.
{
  const lesson = bundle("Signed", "L1", "fr", "Teacher Z");
  const sha = createHash("sha256").update(lesson, "utf8").digest("hex");
  const rec = (over: Record<string, unknown> = {}) => JSON.stringify({ schema: "studium-approval/1", bundle_sha256: sha, reviewer: "Dr Roux", ...over });
  const detailOf = (approvalText: string | undefined, locale: "fr" | "en" = "fr") => {
    const c = discoverCourses([{ ref: "s/lesson.json", contents: lesson, ...(approvalText === undefined ? {} : { approvalText }) }]);
    const d = toLessonPickerChoices(c, "/r", locale)[0]!.detail;
    return { state: c[0]?.approval.state, detail: d };
  };
  const m = detailOf(rec());
  expect(m.state === "approved" && m.detail === "s/lesson.json · validée par Dr Roux", "a matching record names the reviewer from the record (fr)");
  expect(detailOf(rec(), "en").detail === "s/lesson.json · validated by Dr Roux", "a matching record names the reviewer (en)");
  expect(detailOf(rec({ bundle_sha256: "0".repeat(64) })).detail === "s/lesson.json · modifiée depuis sa validation", "a stale record reads changed since approval (fr)");
  expect(detailOf(rec({ bundle_sha256: "0".repeat(64) }), "en").detail === "s/lesson.json · changed since its approval", "a stale record reads changed (en)");
  expect(detailOf(undefined).detail === "s/lesson.json · aucune approbation enregistrée", "no record reads no approval recorded (fr)");
  expect(detailOf(undefined, "en").detail === "s/lesson.json · no approval recorded", "no record reads no approval recorded (en)");
  for (const [name, text] of [
    ["unparsable", "{nope"], ["array", "[]"], ["other schema", rec({ schema: "x/1" })], ["numeric digest", rec({ bundle_sha256: 7 })],
    ["empty reviewer", rec({ reviewer: "  " })], ["numeric reviewer", rec({ reviewer: 3 })], ["over 64 KiB", rec({ pad: "x".repeat(70000) })],
  ] as const) {
    expect(detailOf(text).state === "none", `a malformed record (${name}) reads as no record`);
  }
  expect(!detailOf(undefined).detail.includes("Teacher Z"), "a validated_by text alone never shows in the picker");
}

// INT-STUDIUM-069 F9: only an agent-drafted teacher lesson with a matching approval carries the shorter disclosure.
{
  const detailOf = (mode: string, draftedBy: string, approvalMatches = true, locale: "fr" | "en" = "fr") => {
    const lesson = bundle("Signed", "L1", "fr", "Teacher Z", { mode, drafted_by: draftedBy });
    const approvalText = JSON.stringify({
      schema: "studium-approval/1",
      bundle_sha256: approvalMatches ? createHash("sha256").update(lesson, "utf8").digest("hex") : "0".repeat(64),
      reviewer: "Dr Roux",
    });
    return toLessonPickerChoices(discoverCourses([{ ref: "s/lesson.json", contents: lesson, approvalText }]), "/r", locale)[0]!.detail;
  };
  expect(detailOf("teacher", "agent", true, "en") === "s/lesson.json · drafted with an AI assistant, validated by Dr Roux",
    "an approved teacher lesson drafted by an agent carries the English disclosure");
  expect(detailOf("teacher", "agent") === "s/lesson.json · rédigée avec un assistant d'IA, validée par Dr Roux",
    "an approved teacher lesson drafted by an agent carries the French disclosure");
  expect(detailOf("self_study", "agent") === "s/lesson.json · validée par Dr Roux",
    "an agent-drafted self-study lesson keeps the ordinary approval line");
  expect(detailOf("teacher", "learner") === "s/lesson.json · validée par Dr Roux",
    "a non-agent teacher lesson keeps the ordinary approval line");
  expect(detailOf("teacher", "agent", false) === "s/lesson.json · modifiée depuis sa validation",
    "an agent-drafted lesson changed since approval never carries the disclosure");
}

// First-run/missing-ref routing is pure: absent and missing refs pick; an existing configured ref opens.
{
  const exists = (ref: string) => ref === "alpha/lesson.json";
  expect(needsLessonPicker(undefined, exists), "first run without bundleRef opens the picker");
  expect(needsLessonPicker("missing/lesson.json", exists), "a missing configured bundleRef opens the picker");
  expect(!needsLessonPicker("alpha/lesson.json", exists), "an existing configured bundleRef opens directly");
}

// Filesystem adapter: two fake courses are found; ignored and over-depth trees are not traversed.
const root = mkdtempSync(join(tmpdir(), "studium-lesson-picker-"));
try {
  for (const dir of ["alpha", "beta", "node_modules/ignored", "dist/ignored", ".git/ignored", "one/two/three"]) {
    mkdirSync(join(root, dir), { recursive: true });
  }
  writeFileSync(join(root, "alpha", "lesson.json"), bundle("Alpha", "L1", "fr", "Teacher A"));
  writeFileSync(join(root, "beta", "lesson.json"), bundle("Beta", "L2", "en", "Teacher B"));
  writeFileSync(join(root, "node_modules", "ignored", "lesson.json"), bundle("Ignored node_modules", "L3", "en", "Nobody"));
  writeFileSync(join(root, "dist", "ignored", "lesson.json"), bundle("Ignored dist", "L3", "en", "Nobody"));
  writeFileSync(join(root, ".git", "ignored", "lesson.json"), bundle("Ignored git", "L3", "en", "Nobody"));
  writeFileSync(join(root, "one", "two", "three", "lesson.json"), bundle("Too deep", "L3", "en", "Nobody"));
  const alphaText = bundle("Alpha", "L1", "fr", "Teacher A");
  writeFileSync(join(root, "alpha", "approval.json"), JSON.stringify({ schema: "studium-approval/1", bundle_sha256: createHash("sha256").update(alphaText).digest("hex"), reviewer: "Prof. Alpha" }));
  writeFileSync(join(root, "beta", "approval.json"), JSON.stringify({ schema: "studium-approval/1", bundle_sha256: "0".repeat(64), reviewer: "Prof. Beta" }));
  const courses = discoverCoursesInRoot(root);
  expect(courses[0]?.approval.state === "approved" && courses[1]?.approval.state === "changed", "the filesystem adapter hashes the file bytes and reads the sibling approval.json");
  expect(courses.map((course) => course.ref).join(",") === "alpha/lesson.json,beta/lesson.json", "filesystem adapter discovers exactly the two fake courses");
} finally {
  rmSync(root, { recursive: true, force: true });
}

const requestedRoot = process.argv[2];
if (requestedRoot) {
  const courses = discoverCoursesInRoot(requestedRoot);
  console.log(`DISCOVERED ${courses.length} courses in ${requestedRoot}`);
  for (const course of courses) console.log(`${course.ref}\t${course.title}\t${course.target} · ${course.language}\t${approvalLabel(course.approval, "en")}`);
}

if (failures.length) {
  console.error(`FAIL — ${failures.length}/${checks} lesson-picker assertions failed:`);
  for (const failure of failures) console.error("  - " + failure);
  process.exit(1);
}
console.log(`OK — lesson-picker (course discovery) passed all ${checks} assertions.`);
