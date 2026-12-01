// contributes.driver.ts — validates package.json's contribution points so a JSON typo (a missing view,
// a command with no activation, a walkthrough step pointing at a missing file) fails CI, not the tester.
//   node_modules/.pnpm/node_modules/.bin/tsx apps/studium-vscode/src/contributes.driver.ts
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MCP_PROVIDER_ID } from "./mcp-provider.js";

const here = fileURLToPath(new URL(".", import.meta.url)); // apps/studium-vscode/src
const root = resolve(here, "..");
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
const c = pkg.contributes ?? {};

const failures: string[] = [];
let checks = 0;
function expect(cond: boolean, msg: string) { checks++; if (!cond) failures.push(msg); }
const commandIds: string[] = (c.commands ?? []).map((x: any) => x.command);
const hasCmd = (id: string) => commandIds.includes(id);

// 1) the activity-bar container + its tree view exist and agree.
{
  const container = (c.viewsContainers?.activitybar ?? []).find((x: any) => x.id === "studium");
  expect(!!container, "an activity-bar container 'studium' is contributed");
  expect(!!container && existsSync(resolve(root, container.icon)), `the container icon exists on disk (${container?.icon})`);
  const views = c.views?.studium ?? [];
  expect(views.some((v: any) => v.id === "studiumLessons"), "the 'studiumLessons' tree view is contributed under the studium container");
}

// 2) every command the tree/walkthrough invokes is declared AND has an activation event.
{
  for (const id of ["studium.openLesson", "studium.openLessonNotebook", "studium.communityContributions", "studium.runReproduction", "studium.openWalkthrough", "studium.refreshLessons"]) {
    expect(hasCmd(id), `command ${id} is declared`);
  }
  const acts: string[] = pkg.activationEvents ?? [];
  for (const id of ["studium.openLesson", "studium.openWalkthrough"]) {
    expect(acts.includes(`onCommand:${id}`) || acts.includes("*"), `command ${id} has an activation event`);
  }
  expect(acts.includes("onView:studiumLessons"), "the tree view has an onView activation event");
}

// 3) the refresh command is a view-title button and hidden from the palette (it needs a live view).
{
  const titleMenus = c.menus?.["view/title"] ?? [];
  expect(titleMenus.some((m: any) => m.command === "studium.refreshLessons" && /studiumLessons/.test(m.when ?? "")),
    "refreshLessons is a view/title button scoped to studiumLessons");
}

// 4) the getting-started walkthrough exists; every step's media (markdown or light/dark image) is on disk,
// a markdown step has its French companion, and every step can complete.
{
  const wt = (c.walkthroughs ?? []).find((w: any) => w.id === "studium.gettingStarted");
  expect(!!wt, "the studium.gettingStarted walkthrough is contributed");
  const steps = wt?.steps ?? [];
  expect(steps.length >= 5, `the walkthrough has ≥5 steps (got ${steps.length})`);
  const ids: string[] = steps.map((s: any) => s.id);
  for (const id of ["open", "selfStudy", "judge", "run", "review"]) expect(ids.includes(id), `walkthrough step '${id}' exists`);
  for (const s of steps) {
    const md = s.media?.markdown;
    const img = s.media?.image;
    if (md) {
      expect(existsSync(resolve(root, md)), `walkthrough step '${s.id}' markdown exists on disk (${md})`);
      expect(existsSync(resolve(root, md.replace(/\.md$/, ".nls.fr.md"))), `walkthrough step '${s.id}' has a French markdown companion`);
    } else {
      expect(!!img && existsSync(resolve(root, img.light)) && existsSync(resolve(root, img.dark)),
        `walkthrough step '${s.id}' has light and dark images on disk`);
      expect(/^%.+%$/.test(img?.altText ?? ""), `walkthrough step '${s.id}' image alt text is a localized %key%`);
    }
    expect((s.completionEvents ?? []).length > 0, `walkthrough step '${s.id}' declares a completion event`);
  }
}

// 5) the @studium chat participant is contributed with its slash commands + a matching activation event.
{
  const cp = (c.chatParticipants ?? []).find((p: any) => p.id === "studium.tutor");
  expect(!!cp, "the studium.tutor chat participant is contributed");
  expect(!!cp && cp.name === "studium", "the participant is invoked as @studium");
  const cmds: string[] = (cp?.commands ?? []).map((x: any) => x.name);
  for (const name of ["start", "hint", "discuss"]) expect(cmds.includes(name), `chat participant declares the /${name} command`);
  const acts: string[] = pkg.activationEvents ?? [];
  expect(acts.includes("onChatParticipant:studium.tutor"), "the chat participant has an onChatParticipant activation event");
  // the chat API this uses (createChatParticipant) needs a modern engine
  expect(/\^1\.(9[5-9]|\d{3})/.test(pkg.engines?.vscode ?? ""), "engines.vscode is bumped for the chat API (>=1.95)");
}

// 6) VSC-5 / VSC-11: every %key% in package.json resolves in BOTH nls files, the two files carry the same
// keys, and no walkthrough title or description is a hard-coded slash-bilingual literal.
{
  const nlsEn = JSON.parse(readFileSync(resolve(root, "package.nls.json"), "utf8"));
  const nlsFr = JSON.parse(readFileSync(resolve(root, "package.nls.fr.json"), "utf8"));
  const raw = readFileSync(resolve(root, "package.json"), "utf8");
  const used = [...new Set([...raw.matchAll(/"%([^%"]+)%"/g)].map((m) => m[1]!))];
  for (const key of used) {
    expect(key in nlsEn, `nls (en) defines ${key}`);
    expect(key in nlsFr, `nls (fr) defines ${key}`);
  }
  expect(Object.keys(nlsEn).sort().join() === Object.keys(nlsFr).sort().join(), "the English and French nls files carry exactly the same keys");
  const SAME = new Set(["configuration.title", "view.lessons.name.same"]);
  for (const key of Object.keys(nlsEn)) {
    expect(SAME.has(key) || nlsEn[key] !== nlsFr[key], `nls ${key}: French differs from English`);
  }
  const wt = (c.walkthroughs ?? []).find((w: any) => w.id === "studium.gettingStarted");
  for (const text of [wt?.title, wt?.description, ...(wt?.steps ?? []).flatMap((s: any) => [s.title, s.description])]) {
    expect(typeof text === "string" && /^%.+%$/.test(text), `walkthrough text is a localized %key% (${String(text).slice(0, 40)})`);
  }
  expect(!/ \/ /.test(Object.values(nlsFr).join("\n")), "no slash-bilingual label in the French nls");
  // W5 review: an empty bundlesRoot means a checkout's fixtures/, else the personal library (D4, data-paths.ts);
  // an installed VSIX has no checkout, so the description must name the library.
  const rootEn: string = nlsEn["configuration.bundlesRoot.description"] ?? "";
  const rootFr: string = nlsFr["configuration.bundlesRoot.description"] ?? "";
  expect(rootEn.includes("fixtures/") && rootEn.includes("library") && rootEn.includes("STUDIUM_HOME"),
    `the bundlesRoot description (en) names both defaults (got ${rootEn})`);
  expect(rootFr.includes("fixtures/") && rootFr.includes("bibliothèque") && rootFr.includes("STUDIUM_HOME"),
    `the bundlesRoot description (fr) names both defaults (got ${rootFr})`);
}

// 7) VSC-7: link handoff, "open this lesson" on a lesson.json, and restoration of the pane on reload.
{
  const acts: string[] = pkg.activationEvents ?? [];
  expect(acts.includes("onUri"), "an onUri activation event lets a harness open a lesson (code --open-url)");
  expect(acts.includes("onWebviewPanel:studiumLesson"), "the lesson pane is restorable (onWebviewPanel:studiumLesson)");
  for (const id of ["studium.openThisLesson", "studium.forgetMyData"]) {
    expect(hasCmd(id), `command ${id} is declared`);
    expect(acts.includes(`onCommand:${id}`) || acts.includes("*"), `command ${id} has an activation event`);
  }
  const explorer = c.menus?.["explorer/context"] ?? [];
  expect(explorer.some((m: any) => m.command === "studium.openThisLesson" && /resourceFilename == lesson\.json/.test(m.when ?? "")),
    "explorer context menu offers 'Open this lesson' on lesson.json");
}

// 8) VSC-6 / VSC-11: the status bar needs startup activation; an empty sidebar shows welcome content with actions.
{
  const acts: string[] = pkg.activationEvents ?? [];
  expect(acts.includes("onStartupFinished"), "the extension activates after startup so the review count can show");
  const welcome = (c.viewsWelcome ?? []).find((w: any) => w.view === "studiumLessons");
  expect(!!welcome && /^%.+%$/.test(welcome.contents ?? ""), "the lessons view has localized welcome content");
  const nlsEn = JSON.parse(readFileSync(resolve(root, "package.nls.json"), "utf8"));
  const body: string = nlsEn[(welcome?.contents ?? "").replace(/%/g, "")] ?? "";
  for (const id of ["studium.pickLesson", "studium.openWalkthrough"]) expect(body.includes(`command:${id}`), `the welcome content links to ${id}`);
}

// 9) storefront: a real PNG icon (>=128 px), a gallery banner, and no false "nothing to install" claim.
{
  expect(typeof pkg.icon === "string" && pkg.icon.endsWith(".png") && existsSync(resolve(root, pkg.icon)), "package.json declares a PNG icon that exists");
  if (typeof pkg.icon === "string" && existsSync(resolve(root, pkg.icon))) {
    const head = readFileSync(resolve(root, pkg.icon)).subarray(0, 24);
    expect(head.readUInt32BE(16) >= 128 && head.readUInt32BE(20) >= 128, "the icon is at least 128 x 128 px");
    expect(statSync(resolve(root, pkg.icon)).size < 1_000_000, "the icon stays small");
  }
  expect(!!pkg.galleryBanner?.color, "a gallery banner colour is declared");
  // Changed: this read media/walkthrough/01-open.md, a dead file once the open step became an image step (W5);
  // the dead step files are deleted, so the claim is now checked in EVERY walkthrough markdown that ships, and
  // a markdown no step references is itself a failure (it would ship in the VSIX, unread and unmaintained).
  const dir = resolve(root, "media/walkthrough");
  const shipped = readdirSync(dir).filter((f) => f.endsWith(".md"));
  for (const f of shipped) {
    expect(!/Rien à installer|nothing to install/i.test(readFileSync(resolve(dir, f), "utf8")), `${f} does not claim 'nothing to install' (false for a VSIX)`);
  }
  const wtSteps = (c.walkthroughs ?? []).flatMap((w: any) => w.steps ?? []);
  const referenced = new Set<string>(wtSteps.map((s: any) => s.media?.markdown).filter(Boolean)
    .flatMap((m: string) => { const base = m.split("/").pop()!; return [base, base.replace(/\.md$/, ".nls.fr.md")]; }));
  const orphans = shipped.filter((f) => !referenced.has(f));
  expect(orphans.length === 0, `every walkthrough markdown is used by a step (orphans: ${orphans.join(", ")})`);
}

// 10) the listing page: what the Marketplace and Open VSX show is MARKETPLACE.md, written for the person
//     who installs the extension. The developers' README stays out of the VSIX. A registry page cannot
//     follow a relative link or show a relative image, so the listing uses full addresses only.
{
  const listingPath = resolve(root, "MARKETPLACE.md");
  expect(existsSync(listingPath), "MARKETPLACE.md, the page shown by the registries, exists");
  const listing = existsSync(listingPath) ? readFileSync(listingPath, "utf8") : "";
  expect(/--readme-path MARKETPLACE\.md/.test(pkg.scripts?.package ?? ""), "the package script hands MARKETPLACE.md to vsce (--readme-path)");
  const ignore = readFileSync(resolve(root, ".vscodeignore"), "utf8").split(/\r?\n/).map((l) => l.trim());
  for (const f of ["README.md", "README.fr.md"]) expect(ignore.includes(f), `.vscodeignore keeps the developers' ${f} out of the VSIX`);
  const targets = [...listing.matchAll(/\]\(([^)\s]+)[^)]*\)/g)].map((m) => m[1]!);
  const relative = targets.filter((t) => !/^(https:\/\/|#)/.test(t));
  expect(relative.length === 0, `MARKETPLACE.md has no relative link (found: ${relative.join(", ")})`);
  // Changed with 0.6.1: the repository became public, so the page may show an image and link to the
  // documentation. What a registry needs is unchanged: full https addresses, never a relative one. An
  // address of this repository's main branch must name a file of the checkout, so that a renamed page
  // or image fails here and not on the Marketplace.
  const repo = resolve(root, "..", "..");
  const images = [...listing.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  expect(!/<picture|!\[/.test(listing), "MARKETPLACE.md shows images with <img> only (no <picture>, which vsce does not rewrite)");
  for (const img of images) {
    const src = img.match(/\bsrc="([^"]+)"/)?.[1] ?? "";
    const file = src.startsWith("https://raw.githubusercontent.com/HolobiomicsLab/studium/main/") ? src.slice("https://raw.githubusercontent.com/HolobiomicsLab/studium/main/".length) : "";
    expect(file.endsWith(".png") && existsSync(resolve(repo, file)), `the image ${src} is a PNG of this repository's main branch`);
    expect(/\balt="[^"]{20,}"/.test(img), `the image ${src} has an alt text`);
  }
  const pages = targets.filter((t) => t.startsWith("https://github.com/HolobiomicsLab/studium/blob/"));
  for (const t of pages) {
    const file = t.startsWith("https://github.com/HolobiomicsLab/studium/blob/main/") ? t.slice("https://github.com/HolobiomicsLab/studium/blob/main/".length).split("#")[0]! : "";
    expect(file !== "" && existsSync(resolve(repo, file)), `the link ${t} names a file of this repository's main branch`);
  }
  expect(pages.some((t) => t.endsWith(".fr.md")) && pages.some((t) => !t.endsWith(".fr.md")), "MARKETPLACE.md links to the documentation in English and in French");
  expect(!/pnpm |F5\b/.test(listing), "MARKETPLACE.md has no developer command (pnpm, F5)");
  expect(/^# Studium$/m.test(listing) && /^## En français$/m.test(listing), "MARKETPLACE.md has its English page and its French section");
  for (const id of ["studium.pickLesson", "studium.openWalkthrough"]) {
    const title = JSON.parse(readFileSync(resolve(root, "package.nls.json"), "utf8"))[`command.${id.split(".")[1]}.title`];
    expect(typeof title === "string" && listing.includes(title), `MARKETPLACE.md names the command « ${title} » as the palette shows it`);
  }
  const m = listing.match(/VS Code (\d+\.\d+) or later/);
  expect(!!m && pkg.engines.vscode === `^${m[1]}.0`, `MARKETPLACE.md states the VS Code version of engines.vscode (${pkg.engines.vscode})`);
}

// 11) INT-STUDIUM-064: the extension declares the MCP server definition provider it registers (VS Code 1.101+
//     ignores a registration whose id the manifest does not declare), a setting turns it off, and the engine stays
//     where it was: the registration is feature-detected, so older editors and forks still install the extension.
{
  const providers = c.mcpServerDefinitionProviders ?? [];
  expect(providers.length === 1 && providers[0]?.id === MCP_PROVIDER_ID && typeof providers[0]?.label === "string" && providers[0].label.length > 0,
    `contributes.mcpServerDefinitionProviders declares ${MCP_PROVIDER_ID} with a label (got ${JSON.stringify(providers)})`);
  const setting = c.configuration?.properties?.["studium.registerMcpServer"];
  expect(setting?.type === "boolean" && setting?.default === true && /^%.+%$/.test(setting?.description ?? ""),
    "studium.registerMcpServer is a boolean setting, on by default, with a localized description");
  const nlsEn = JSON.parse(readFileSync(resolve(root, "package.nls.json"), "utf8"));
  const nlsFr = JSON.parse(readFileSync(resolve(root, "package.nls.fr.json"), "utf8"));
  const key = (setting?.description ?? "").replace(/%/g, "");
  expect(/Copilot/.test(nlsEn[key] ?? "") && /1\.101/.test(nlsEn[key] ?? "") && /1\.101/.test(nlsFr[key] ?? ""),
    "the setting's description names Copilot and the VS Code version the registration needs");
  expect(pkg.engines?.vscode === "^1.95.0", `engines.vscode is unchanged (^1.95.0): the MCP registration is feature-detected (got ${pkg.engines?.vscode})`);
  const types = String(pkg.devDependencies?.["@types/vscode"] ?? "");
  expect(/^\^1\.(9\d)\./.test(types), `@types/vscode stays at or below engines.vscode, which vsce requires (got ${types})`);
}

// 12) 2026-11-25: the demo lesson shipped with Studium is reachable with zero setup: a declared command with its
//     title in both languages, a button in the empty Lessons view, a link in the first walkthrough step, and the
//     lessons copied into the extension by the build (vendor, which package and build both run).
{
  const id = "studium.openDemoLesson";
  expect(hasCmd(id), `command ${id} is declared`);
  expect((pkg.activationEvents ?? []).includes(`onCommand:${id}`), `command ${id} has an activation event`);
  for (const file of ["package.nls.json", "package.nls.fr.json"]) {
    const nls = JSON.parse(readFileSync(resolve(root, file), "utf8"));
    expect(typeof nls["command.openDemoLesson.title"] === "string", `${file} titles the demo command`);
    expect(String(nls["viewsWelcome.empty"]).includes(`(command:${id})`), `${file}: the empty Lessons view offers the demo`);
    expect(String(nls["walkthrough.step.open.description"]).includes(`(command:${id})`), `${file}: the first walkthrough step offers the demo`);
    // 2026-11-25: the demo carries an approval record now; the empty view says who drafted it and claims nothing
    // about a teacher, so it stays true whether the record matches, is stale or is missing.
    const empty = String(nls["viewsWelcome.empty"]);
    expect(/drafted it from Studium's documentation|l'a rédigée à partir de la documentation de Studium/.test(empty)
      && !/no teacher has checked|aucun enseignant ne l'a encore vérifiée/.test(empty), `${file}: the empty view says who drafted the demo, nothing about a teacher`);
  }
  expect(/shipped-lessons/.test(pkg.scripts?.vendor ?? ""), "the vendor script copies the shipped lessons into dist/shipped-lessons");
}

// 13) BN-3 and the critic's approval point: what a learner waiting for their first lesson reads. The empty Lessons view
//     and the self-study step of the walkthrough say that the lesson the assistant writes appears here when it is
//     ready, after a few minutes, and that the demo can be tried meanwhile; they no longer send the learner to
//     right-click a lesson.json in a folder that is not open. The walkthrough tells a Copilot user to allow Studium's
//     tools for the session at the first prompt (VS Code 1.139 labels), else each tool call waits for a click.
{
  const words = {
    en: { few: /a few minutes/, ready: /appears here when it is ready|appears in the Lessons view/, rightClick: /right-click/i,
      allow: /Allow Tools from Studium in this Session/, always: /Always Allow Tools from Studium/, oldEmpty: /No lesson found yet/ },
    fr: { few: /quelques minutes/, ready: /apparaît ici dès qu'elle est prête|apparaît dans la vue Leçons/, rightClick: /clic droit/i,
      allow: /Autoriser les outils de Studium dans cette session/, always: /Toujours autoriser les outils de Studium/, oldEmpty: /Aucune leçon trouvée/ },
  } as const;
  for (const [file, md, w] of [["package.nls.json", "self-study.md", words.en], ["package.nls.fr.json", "self-study.nls.fr.md", words.fr]] as const) {
    const nls = JSON.parse(readFileSync(resolve(root, file), "utf8"));
    const empty = String(nls["viewsWelcome.empty"]);
    expect(w.few.test(empty) && w.ready.test(empty) && /assistant/.test(empty), `${file}: the empty Lessons view says the assistant's lesson appears there when ready, in a few minutes`);
    expect(!w.oldEmpty.test(empty), `${file}: the empty Lessons view no longer opens with « no lesson found »`);
    const step = String(nls["walkthrough.step.selfStudy.description"]);
    expect(w.few.test(step) && !w.rightClick.test(step), `${file}: the self-study step gives the build time and no right-click advice`);
    expect(w.allow.test(step) && w.always.test(step), `${file}: the self-study step says how to allow Studium's tools at the first prompt`);
    expect(step.includes("(command:studium.openDemoLesson)"), `${file}: the self-study step offers the demo to try while waiting`);
    const page = readFileSync(resolve(root, "media/walkthrough", md), "utf8");
    expect(w.few.test(page) && w.ready.test(page) && !w.rightClick.test(page), `${md}: build time, where the lesson appears, no right-click advice`);
    expect(w.allow.test(page) && w.always.test(page), `${md}: how to allow Studium's tools at the first prompt`);
  }
}

// 14) Review finding 4: « Don't show again » on the lesson-ready notice can be undone. It turns off a setting,
//     studium.notifyLessonReady, on by default, whose description in both languages names that button; it holds in
//     user settings only (application scope), as the choice applies to every window. Every setting the extension
//     contributes is listed in the settings table of docs/start/vscode.md and vscode.fr.md.
{
  const setting = c.configuration?.properties?.["studium.notifyLessonReady"];
  expect(setting?.type === "boolean" && setting?.default === true && setting?.scope === "application" && /^%.+%$/.test(setting?.description ?? ""),
    `studium.notifyLessonReady is a boolean user setting, on by default, with a localized description (got ${JSON.stringify(setting)})`);
  const key = (setting?.description ?? "").replace(/%/g, "");
  const nlsEn = JSON.parse(readFileSync(resolve(root, "package.nls.json"), "utf8"));
  const nlsFr = JSON.parse(readFileSync(resolve(root, "package.nls.fr.json"), "utf8"));
  expect(/Don't show again/.test(nlsEn[key] ?? "") && /Ne plus afficher/.test(nlsFr[key] ?? ""),
    "its description names the button that turns it off, in English and in French");
  const repo = resolve(root, "..", "..");
  for (const page of ["docs/start/vscode.md", "docs/start/vscode.fr.md"]) {
    const text = readFileSync(resolve(repo, page), "utf8");
    for (const name of Object.keys(c.configuration?.properties ?? {})) expect(text.includes(`| \`${name}\` |`), `${page} lists the setting ${name}`);
  }
}

// 15) Route A, lot 1 (plan 2026-11-27-moodle-etagere, task 3): a student imports a lesson file downloaded from a course
//     page. A declared command titled in both languages, with its activation event; a link in the empty Lessons view;
//     « Import » on a *.studium.zip in the explorer.
{
  const id = "studium.importLesson";
  expect(hasCmd(id), `command ${id} is declared`);
  expect((pkg.activationEvents ?? []).includes(`onCommand:${id}`), `command ${id} has an activation event`);
  const command = (c.commands ?? []).find((x: any) => x.command === id);
  expect(command?.title === "%command.importLesson.title%", `its title is localized (got ${command?.title})`);
  const titles = { "package.nls.json": "Studium: Import a lesson…", "package.nls.fr.json": "Studium : Importer une leçon…" } as const;
  for (const [file, title] of Object.entries(titles)) {
    const nls = JSON.parse(readFileSync(resolve(root, file), "utf8"));
    expect(nls["command.importLesson.title"] === title, `${file} titles it « ${title} » (got ${nls["command.importLesson.title"]})`);
    expect(String(nls["viewsWelcome.empty"]).includes(`(command:${id})`), `${file}: the empty Lessons view offers to import a lesson file`);
  }
  const explorer = c.menus?.["explorer/context"] ?? [];
  const importEntry = explorer.find((m: any) => m.command === id);
  const fileRule = /resourceFilename =~ \/(.+)\/([a-z]*)$/.exec(String(importEntry?.when ?? ""));
  expect(fileRule !== null, `the explorer context menu offers the import on a regular expression of the file name (got ${JSON.stringify(importEntry)})`);
  if (fileRule) {
    const nameRule = new RegExp(fileRule[1]!, fileRule[2]);
    for (const name of ["a.studium.zip", "a.studium (1).zip", "a.studium(1).zip", "a.studium-1.zip", "a-1.studium.zip", "A.STUDIUM.ZIP"])
      expect(nameRule.test(name), `the import is offered on a renamed download: ${name}`);
    for (const name of ["a.zip", "a.studium.zip.txt", "studium.zip.md"])
      expect(!nameRule.test(name), `the import is not offered on ${name}`);
  }
}

// 16) INT-STUDIUM-066, lot 1 (plan 2026-11-28-connecteur-moodle-lot1, task 6): « Studium: Connect a Moodle site… ». A
//     declared command titled in both languages, with its activation event; the pure driver and the host driver are run
//     by the package's test script.
{
  const id = "studium.connectMoodle";
  expect(hasCmd(id), `command ${id} is declared`);
  expect((pkg.activationEvents ?? []).includes(`onCommand:${id}`), `command ${id} has an activation event`);
  const command = (c.commands ?? []).find((x: any) => x.command === id);
  expect(command?.title === "%command.connectMoodle.title%", `its title is localized (got ${command?.title})`);
  const titles = { "package.nls.json": "Studium: Connect a Moodle site…", "package.nls.fr.json": "Studium : Connecter un site Moodle…" } as const;
  for (const [file, title] of Object.entries(titles)) {
    const nls = JSON.parse(readFileSync(resolve(root, file), "utf8"));
    expect(nls["command.connectMoodle.title"] === title, `${file} titles it « ${title} » (got ${nls["command.connectMoodle.title"]})`);
  }
  const scripts = String(pkg.scripts?.test ?? "");
  expect(/\bmoodle-connect\b/.test(scripts), "the test script runs the moodle-connect driver");
  expect(pkg.dependencies?.["@studium/moodle-client"] === "workspace:*", "the package depends on @studium/moodle-client");
}

// 17) INT-STUDIUM-069: approval and packing are explicit teacher commands, from the palette and the Lessons view.
{
  const expected = {
    "studium.approveLesson": {
      key: "command.approveLesson.title",
      en: "Studium: Approve a Lesson for My Students…",
      fr: "Studium : Approuver une leçon pour mes étudiants…",
    },
    "studium.packLesson": {
      key: "command.packLesson.title",
      en: "Studium: Create the Lesson File…",
      fr: "Studium : Créer le fichier de leçon…",
    },
  } as const;
  const itemMenu = c.menus?.["view/item/context"] ?? [];
  for (const [id, text] of Object.entries(expected)) {
    expect(hasCmd(id), `command ${id} is declared`);
    expect((pkg.activationEvents ?? []).includes(`onCommand:${id}`), `command ${id} has an activation event`);
    expect((c.commands ?? []).find((x: any) => x.command === id)?.title === `%${text.key}%`, `${id}'s title is localized`);
    expect(itemMenu.some((m: any) => m.command === id
      && m.when === "view == studiumLessons && viewItem == studiumLibraryLesson"
      && String(m.group).startsWith("navigation@")), `${id} is in the context menu of a library lesson only`);
    for (const [file, title] of [["package.nls.json", text.en], ["package.nls.fr.json", text.fr]] as const) {
      const nls = JSON.parse(readFileSync(resolve(root, file), "utf8"));
      expect(nls[text.key] === title, `${file} titles ${id} « ${title} » (got ${nls[text.key]})`);
    }
  }
  expect(String(pkg.scripts?.test ?? "").includes("lesson-approve"), "the VS Code test script runs lesson-approve.driver.ts");
}

if (failures.length) {
  console.error(`FAIL — ${failures.length}/${checks} contributes assertions failed:`);
  for (const f of failures) console.error("  - " + f);
  process.exit(1);
}
console.log(`OK — contributes (package.json manifest) passed all ${checks} assertions.`);
