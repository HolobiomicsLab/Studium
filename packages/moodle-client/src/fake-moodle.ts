// packages/moodle-client/src/fake-moodle.ts
//
// A fake Moodle 5.3 on 127.0.0.1 for tests only (exported as "@studium/moodle-client/fake-moodle",
// never from index.ts). It answers what the local Moodle 5.3.1 answered when probed (the plan's
// "What Moodle answers"): the public configuration, the REST functions Studium reads, the pluginfile
// downloads and the launch page, with the same shapes and the same errors. Course 4 holds a File
// (lesson.txt), a Page, a Label, a Folder with two text files, an Assignment, a PDF File, an image, a
// text file that is not UTF-8, a second handout.pdf with other bytes, a hidden Page and a hidden
// section; the student token sees neither hidden item, as Moodle filters them.
//
// It refuses a token in the address (the client must send it in the POST body) and records the path
// and the function of each request, never the token.
//
// With the option `plugin` (lot 2) it is also a site with the plugin local_studium: its public function, its connect
// page (an authorisation code with a verifier, the lead's amendment A1: the browser comes back to Studium's loopback
// with a state and a one-time code, and the code is exchanged for a key of the plugin's service through
// service-nologin.php), webservice/upload.php into per-user draft areas, and the plugin's REST functions with its
// checks and errorcodes. Without that option it answers exactly as in lot 1.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import type { AddressInfo } from "node:net";

export interface FakeQuizQuestion { name: string; text: string; choices: { text: string; correct: boolean }[]; feedbackCorrect: string; feedbackIncorrect: string }

/** What the plugin made in a course: a File resource (kind lesson) or a quiz. */
export interface FakeItem {
  cmid: number; kind: "lesson" | "quiz"; courseId: number; section: number; name: string; intro: string; visible: boolean;
  bundleId: string; lessonSha256: string; file?: { filename: string; bytes: Uint8Array }; questions?: FakeQuizQuestion[];
}

export interface FakeMoodle {
  url: string;
  requests: { path: string; wsfunction?: string }[];
  tokenAddress(passport: string, user: "teacher" | "student"): string;
  setToken(state: "valid" | "expired" | "revoked"): void;
  close(): Promise<void>;
  /** What the plugin created, live (a test may set an item's visible to stand for the teacher showing it). */
  published: FakeItem[];
  /** The callback addresses the fake browser was sent to (state and code only, never a key). */
  callbacks: string[];
  /** What the browser does once the person confirms on the connect page: it opens the page, confirms, and follows the
   *  303 to the loopback by GET. Resolves the loopback's HTTP status (or the connect page's, when that refused). */
  approveConnect(connectUrl: string, user: FakeUser, tamper?: { state?: string; code?: string }): Promise<number>;
  /** Makes every pending connect code older than its 120 s. */
  expireConnectCodes(): void;
  setPlugin(p: { writes?: boolean; connect?: boolean }): void;
}

export interface FakeMoodleOptions {
  token: string;
  studentToken?: string;
  typeoflogin?: number;
  mobileService?: boolean;
  redirectRestTo?: string;
  fileUrlOrigin?: string;
  pdfBytes?: Uint8Array;
  /** The plugin local_studium is installed (absent: no plugin, as in lot 1). writes and connect are its two settings
   *  (on by default); mobileMember adds its functions to the mobile service (the fallback); quiz: false is a plugin
   *  release without local_studium_add_quiz (the real plugin's current one): its service lists no such function and
   *  Moodle answers a call to it as a function it does not have. */
  plugin?: { writes?: boolean; connect?: boolean; mobileMember?: boolean; quiz?: boolean };
  /** Keys of the plugin's service, for the teacher (7), the student (8) and a non-editing teacher (9); invented when absent. */
  pluginToken?: string;
  pluginStudentToken?: string;
  noneditingToken?: string;
  /** The Label 103's intro as stored, with filter markup in it, and what Moodle's filters make of it for each person.
   *  Moodle applies filters to a web service answer only when the call asks (moodlewssettingfilter, default off: core's
   *  webservice_base_server::set_web_service_call_settings and \core_external\util::format_text); without the option
   *  the Label holds LABEL_HTML, which no filter changes. The filtered texts are fixture data: the fake does not run any
   *  filter. */
  labelIntro?: { stored: string; filtered: Record<FakeUser, string> };
  /** Course 4 also holds a subsection (Moodle 4.5+): a module of type subsection (cmid 112, instance 12) at the end of
   *  section 1, whose own section comes last in the listing (number 3, component mod_subsection, itemid 12), as
   *  core_course_get_contents gives a delegated section. Its name holds an ampersand, which Moodle's format_string
   *  escapes, as on the trial's site. */
  subsection?: boolean;
  /** Course 4 also holds a hidden PDF (cmid 113, "Hidden handout", hidden.pdf) at the end of section 1, as Moodle 5.1.9
   *  lists a resource the teacher hid (visible 0; trial report of 2026-11-29, point 9). */
  hiddenPdf?: boolean;
  /** The summary (HTML) of section 1, "Week 1", empty otherwise: a real site had one of 4511 characters (point 6). */
  weekSummary?: string;
  /** Course 4 also holds Jupyter notebooks at the end of section 1 (trial report of 2026-11-29, point 7): cmid 114,
   *  "Notebook as text", nb-text.ipynb declared text/plain (as another site's file type settings may declare it), and
   *  cmid 115, "Notebook", nb.ipynb declared application/json (as Moodle 5.1.9 declares it, recorded on a local site on
   *  29 Nov 2026), both the same notebook with a stream output and an image output; cmid 116, "Empty notebook",
   *  empty.ipynb, whose only cell is empty code with an output; cmid 117, "Broken notebook", broken.ipynb, not JSON. */
  notebooks?: boolean;
  /** Course 4 is hidden from students (point 8), as Moodle 5.1.9 gives it (local site, 29 Nov 2026): visible 0 in
   *  core_enrol_get_users_courses for the teachers; absent from a student's list, and core_course_get_contents refuses
   *  the student (errorcoursecontextnotvalid). */
  courseHidden?: boolean;
}

export type FakeUser = "teacher" | "student" | "noneditor";
type User = FakeUser;
interface FakeFile { bytes: Uint8Array; mimetype: string; teacherOnly: boolean }

const USERS = {
  teacher: { username: "wsteacher", fullname: "Tessa Teacher", userid: 7 },
  student: { username: "wsstudent", fullname: "Sam Student", userid: 8 },
  noneditor: { username: "wsnoneditor", fullname: "Nora Noneditor", userid: 9 },
} as const;

const PLUGIN_FUNCTIONS = ["local_studium_get_info", "local_studium_add_lesson_file", "local_studium_replace_lesson_file", "local_studium_add_quiz", "local_studium_revoke_token"];
/** What a teacher needs on a course to publish (check 3 of the plugin's write functions). */
const LESSON_CAPS = ["local/studium:publish", "moodle/course:manageactivities", "mod/resource:addinstance"];
const QUIZ_CAPS = ["local/studium:publish", "moodle/course:manageactivities", "mod/quiz:addinstance", "moodle/question:add"];
const CODE_TTL_MS = 120_000;
const sha256hex = (s: string) => createHash("sha256").update(s).digest("hex");

const READ = [
  "core_webservice_get_site_info",
  "core_enrol_get_users_courses",
  "core_course_get_contents",
  "core_course_get_course_module",
  "mod_page_get_pages_by_courses",
  "mod_label_get_labels_by_courses",
  "mod_assign_get_assignments",
];

const PAGE_HTML = '<p>Page body <b>HTML</b> <a href="vscode://example/open">link</a></p>';
const HIDDEN_PAGE_HTML = "<p>Hidden page body, for teachers.</p>";
const LABEL_HTML = "<p>Label text: read chapter 2 before Monday.</p>";
/** As Moodle's format_string returns "Lab A & B": the ampersand escaped. */
const SUBSECTION_NAME = "Lab A &amp; B";
const ASSIGN_HTML = "<p>Write 500 words on <i>photosynthesis</i>.</p>";
/** A small Jupyter notebook: JSON, with an output encoded in base64 as notebooks carry them. */
const NOTEBOOK = JSON.stringify({
  cells: [
    { cell_type: "markdown", metadata: {}, source: ["# Photosynthesis\n", "Light into chemical energy."] },
    { cell_type: "code", execution_count: 1, metadata: {}, source: ["plot()"], outputs: [
      { output_type: "stream", name: "stdout", text: ["STREAM-OUTPUT: 42 photons\n"] },
      { output_type: "display_data", data: { "image/png": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" }, metadata: {} },
    ] },
  ],
  metadata: {}, nbformat: 4, nbformat_minor: 5,
});
/** A notebook whose only cell is empty code with an output: nothing to read once outputs are left out. */
const EMPTY_NOTEBOOK = JSON.stringify({
  cells: [{ cell_type: "code", execution_count: 1, metadata: {}, source: [], outputs: [{ output_type: "stream", name: "stdout", text: "only an output" }] }],
  metadata: {}, nbformat: 4, nbformat_minor: 5,
});
const utf8 = (s: string) => new Uint8Array(Buffer.from(s, "utf8"));

function moodleError(exception: string, errorcode: string, message: string) {
  return { exception: `core\\exception\\${exception}`, errorcode, message };
}

/** Whether Moodle 5.3.1's validate_parameters keeps a PARAM_TEXT value (it refuses, invalidparameter, one that
 *  clean_param would change). PARAM_TEXT is fix_utf8, which drops NUL, U+FFFE and U+FFFF, then PHP's strip_tags, which
 *  reads a « < » as the start of a tag unless an ASCII space, tab, line feed, carriage return, form feed or vertical tab
 *  follows it (C's isspace), so a « < » at the end of the text, or before a no-break or other Unicode space, starts one
 *  too; nothing else is changed. Evidence: core's param::clean_param_value_text and fix_utf8 (lib/classes/param.php,
 *  lib/moodlelib.php), and clean_param run on the container studium-moodle-l2-app on 28 Nov 2026, recorded case by case
 *  in moodle-text.test.ts. One deliberate narrowing: Moodle keeps well-formed multilang markup (<span lang="…"
 *  class="multilang">, <lang lang="…">), which this check refuses; the client never sends it. Written from Moodle's
 *  rule, not from the client's moodleText. */
export function paramTextKeeps(value: string): boolean {
  if (value.includes(String.fromCharCode(0)) || /[\u{FFFE}\u{FFFF}]/u.test(value)) return false;
  return !/<(?![ \t\n\r\f\v])/.test(value);
}

export async function startFakeMoodle(opts: FakeMoodleOptions): Promise<FakeMoodle> {
  const requests: FakeMoodle["requests"] = [];
  let tokenState: "valid" | "expired" | "revoked" = "valid";
  const plugin = opts.plugin === undefined ? null : {
    writes: opts.plugin.writes !== false, connect: opts.plugin.connect !== false, mobileMember: opts.plugin.mobileMember === true, quiz: opts.plugin.quiz !== false,
  };
  /** The functions of the plugin release installed. */
  const pluginFunctions = plugin === null || plugin.quiz ? PLUGIN_FUNCTIONS : PLUGIN_FUNCTIONS.filter((f) => f !== "local_studium_add_quiz");
  const pluginTokens: Record<User, string> = {
    teacher: opts.pluginToken ?? randomBytes(16).toString("hex"),
    student: opts.pluginStudentToken ?? randomBytes(16).toString("hex"),
    noneditor: opts.noneditingToken ?? randomBytes(16).toString("hex"),
  };
  const revoked = new Set<string>();
  /** Keys issued by later connections: the plugin makes a fresh key per connection (generate_token), so a person who
   *  connects again holds a new key; the first exchange of each person gives the key above, which tests compare. */
  const laterTokens = new Map<string, User>();
  const exchanged = new Set<User>();
  const published: FakeItem[] = [];
  const callbacks: string[] = [];
  const drafts = new Map<number, { userid: number; files: { filename: string; bytes: Uint8Array }[] }>();
  const pendingCodes = new Map<string, { user: User; challenge: string; created: number }>();
  let nextCmid = 200;
  let nextDraft = 400_000_001;
  let url = "";
  const fileOrigin = () => opts.fileUrlOrigin ?? url;

  const files = (): Map<string, FakeFile> => {
    const pdf = opts.pdfBytes ?? utf8("%PDF-1.4\n% fake handout\n1 0 obj << >> endobj\n%%EOF\n");
    return new Map<string, FakeFile>([
      ["23/mod_resource/content/1/lesson.txt", { bytes: utf8("Photosynthesis turns light into chemical energy.\n"), mimetype: "text/plain", teacherOnly: false }],
      ["24/mod_page/content/1/index.html", { bytes: utf8(PAGE_HTML), mimetype: "text/html", teacherOnly: false }],
      ["26/mod_folder/content/0/notes-a.md", { bytes: utf8("# Notes A\n\nChlorophyll absorbs red and blue light.\n"), mimetype: "text/markdown", teacherOnly: false }],
      ["26/mod_folder/content/0/sub/notes-b.txt", { bytes: utf8("Notes B: the Calvin cycle fixes carbon.\n"), mimetype: "text/plain", teacherOnly: false }],
      ["27/mod_resource/content/1/handout.pdf", { bytes: pdf, mimetype: "application/pdf", teacherOnly: false }],
      ["28/mod_resource/content/1/diagram.png", { bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]), mimetype: "image/png", teacherOnly: false }],
      ["32/mod_resource/content/1/broken.txt", { bytes: new Uint8Array([0x48, 0x69, 0x20, 0xff, 0xfe, 0x0a]), mimetype: "text/plain", teacherOnly: false }],
      ["29/mod_resource/content/1/handout.pdf", { bytes: utf8("%PDF-1.4\n% the handout of another year\n%%EOF\n"), mimetype: "application/pdf", teacherOnly: false }],
      ["30/mod_page/content/1/index.html", { bytes: utf8(HIDDEN_PAGE_HTML), mimetype: "text/html", teacherOnly: true }],
      ["31/mod_resource/content/1/notes.txt", { bytes: utf8("Teacher notes: the answers.\n"), mimetype: "text/plain", teacherOnly: true }],
      ["33/mod_resource/content/1/hidden.pdf", { bytes: utf8("%PDF-1.4\n% a handout the teacher hid\n%%EOF\n"), mimetype: "application/pdf", teacherOnly: true }],
      ["34/mod_resource/content/1/nb-text.ipynb", { bytes: utf8(NOTEBOOK), mimetype: "text/plain", teacherOnly: false }],
      ["35/mod_resource/content/1/nb.ipynb", { bytes: utf8(NOTEBOOK), mimetype: "application/json", teacherOnly: false }],
      ["36/mod_resource/content/1/empty.ipynb", { bytes: utf8(EMPTY_NOTEBOOK), mimetype: "application/json", teacherOnly: false }],
      ["37/mod_resource/content/1/broken.ipynb", { bytes: utf8('{"cells": [ {"cell_type": "markdown", '), mimetype: "application/json", teacherOnly: false }],
    ]);
  };

  const fileEntry = (path: string, filepath = "/") => {
    const f = files().get(path)!;
    const filename = path.slice(path.lastIndexOf("/") + 1);
    return {
      type: "file",
      filename,
      filepath,
      filesize: f.mimetype === "text/html" ? 0 : f.bytes.length,
      fileurl: `${fileOrigin()}/webservice/pluginfile.php/${path}?forcedownload=1`,
      timemodified: 1764000000,
      sortorder: 0,
      mimetype: f.mimetype,
      isexternalfile: false,
      userid: 7,
      author: "Tessa Teacher",
      license: "allrightsreserved",
    };
  };

  const mod = (id: number, modname: string, name: string, visible: number, extra: Record<string, unknown> = {}) => ({
    id,
    url: `${url}/mod/${modname}/view.php?id=${id}`,
    name,
    instance: id - 100,
    contextid: id - 70,
    visible,
    uservisible: true,
    visibleoncoursepage: visible,
    modicon: `${url}/theme/image.php/boost/${modname}/1/monologo`,
    modname,
    modplural: `${modname}s`,
    indent: 0,
    onclick: "",
    afterlink: null,
    customdata: "\"\"",
    noviewlink: false,
    completion: 0,
    downloadcontent: 1,
    dates: [],
    groupmode: 0,
    ...extra,
  });

  const sections = () => [
    {
      id: 10, name: "General", visible: 1, summary: "<p>Welcome to the course.</p>", summaryformat: 1, section: 0, hiddenbynumsections: 0, uservisible: true, component: null, itemid: null,
      modules: [
        (() => { const m: Record<string, unknown> = mod(103, "label", "Label text: read chapter 2 before Monday.", 1, { description: LABEL_HTML, noviewlink: true }); delete m.url; return m; })(),
        mod(101, "resource", "Lesson text", 1, { contents: [fileEntry("23/mod_resource/content/1/lesson.txt")] }),
        mod(102, "page", "Course page", 1, { contents: [fileEntry("24/mod_page/content/1/index.html")] }),
      ],
    },
    {
      id: 11, name: "Week 1", visible: 1, summary: opts.weekSummary ?? "", summaryformat: 1, section: 1, hiddenbynumsections: 0, uservisible: true, component: null, itemid: null,
      modules: [
        mod(104, "folder", "Notes", 1, { contents: [fileEntry("26/mod_folder/content/0/notes-a.md"), fileEntry("26/mod_folder/content/0/sub/notes-b.txt", "/sub/")] }),
        mod(105, "assign", "Essay", 1, { description: ASSIGN_HTML }),
        mod(106, "resource", "Handout", 1, { contents: [fileEntry("27/mod_resource/content/1/handout.pdf")] }),
        mod(107, "resource", "Diagram", 1, { contents: [fileEntry("28/mod_resource/content/1/diagram.png")] }),
        mod(108, "resource", "Broken text", 1, { contents: [fileEntry("32/mod_resource/content/1/broken.txt")] }),
        mod(109, "resource", "Handout, another year", 1, { contents: [fileEntry("29/mod_resource/content/1/handout.pdf")] }),
        mod(110, "page", "Hidden page", 0, { contents: [fileEntry("30/mod_page/content/1/index.html")] }),
        // subsection_get_coursemodule_info: the module takes the delegated section's name and customdata sectionid.
        ...(opts.hiddenPdf === true ? [mod(113, "resource", "Hidden handout", 0, { contents: [fileEntry("33/mod_resource/content/1/hidden.pdf")] })] : []),
        ...(opts.notebooks === true ? [
          mod(114, "resource", "Notebook as text", 1, { contents: [fileEntry("34/mod_resource/content/1/nb-text.ipynb")] }),
          mod(115, "resource", "Notebook", 1, { contents: [fileEntry("35/mod_resource/content/1/nb.ipynb")] }),
          mod(116, "resource", "Empty notebook", 1, { contents: [fileEntry("36/mod_resource/content/1/empty.ipynb")] }),
          mod(117, "resource", "Broken notebook", 1, { contents: [fileEntry("37/mod_resource/content/1/broken.ipynb")] }),
        ] : []),
        ...(opts.subsection === true ? [mod(112, "subsection", SUBSECTION_NAME, 1, { customdata: JSON.stringify({ sectionid: 13 }) })] : []),
      ],
    },
    {
      id: 12, name: "Teachers only", visible: 0, summary: "<p>Not for students.</p>", summaryformat: 1, section: 2, hiddenbynumsections: 0, uservisible: true, component: null, itemid: null,
      // Moodle 5.1.9 gives a module of a hidden section visible 0 too (recorded on a local site, 29 Nov 2026).
      modules: [mod(111, "resource", "Teacher notes", 0, { contents: [fileEntry("31/mod_resource/content/1/notes.txt")] })],
    },
    ...(opts.subsection === true ? [{
      id: 13, name: SUBSECTION_NAME, visible: 1, summary: "", summaryformat: 1, section: 3, hiddenbynumsections: 0, uservisible: true,
      component: "mod_subsection", itemid: 12, modules: [] as ReturnType<typeof mod>[],
    }] : []),
  ];

  const pages = () => [
    { id: 2, coursemodule: 102, course: 4, name: "Course page", intro: "<p>Page intro</p>", introformat: 1, content: PAGE_HTML, contentformat: 1, visible: 1 },
    { id: 10, coursemodule: 110, course: 4, name: "Hidden page", intro: "", introformat: 1, content: HIDDEN_PAGE_HTML, contentformat: 1, visible: 0 },
  ];

  /** The key of the plugin's service, when the plugin is installed and the key is not revoked. */
  const pluginUserOf = (token: string): User | null => {
    if (plugin === null || revoked.has(token)) return null;
    return (Object.keys(pluginTokens) as User[]).find((u) => pluginTokens[u] === token) ?? laterTokens.get(token) ?? null;
  };

  const userOf = (token: string | undefined): User | null => {
    if (token === undefined || token === "") return null;
    if (token === opts.token) return "teacher";
    if (opts.studentToken !== undefined && token === opts.studentToken) return "student";
    return pluginUserOf(token);
  };

  const tokenError = (token: string | undefined) => {
    if (tokenState === "expired") return moodleError("moodle_exception", "invalidtimedtoken", "Invalid token - token expired");
    if (tokenState === "revoked" || userOf(token) === null) return moodleError("moodle_exception", "invalidtoken", "Invalid token - token not found");
    return null;
  };

  /** The plugin's functions are open to a key of its service, and to the mobile service's only with mobileMember. */
  const opensPlugin = (token: string): boolean => plugin !== null && (pluginUserOf(token) !== null || plugin.mobileMember);

  const fileOfItem = (item: FakeItem) => ({
    type: "file", filename: item.file!.filename, filepath: "/", filesize: item.file!.bytes.length,
    fileurl: `${fileOrigin()}/webservice/pluginfile.php/${item.cmid - 70}/mod_resource/content/1/${item.file!.filename}?forcedownload=1`,
    timemodified: 1764000000, sortorder: 0, mimetype: "application/zip", isexternalfile: false, userid: 7, author: "Tessa Teacher", license: "allrightsreserved",
  });

  /** The plugin's REST functions (null: not one of them). Checks in the plugin's order: parameters, writes on, the course
   *  (validate_context), the capabilities, the section. */
  const pluginRest = (user: User, token: string, fn: string, params: URLSearchParams): unknown => {
    if (!pluginFunctions.includes(fn)) return null;
    const invalidParameter = () => moodleError("invalid_parameter_exception", "invalidparameter", "Invalid parameter value detected");
    const pluginError = (errorcode: string, message: string) => moodleError("moodle_exception", errorcode, message);
    const editor = user === "teacher";
    const course = (courseId: number) => {
      if (courseId === 5) return moodleError("require_login_exception", "requireloginerror", "Course or activity not accessible. (Not enrolled)");
      if (courseId !== 4) return moodleError("dml_missing_record_exception", "invalidrecord", "Can't find data record in database table course.");
      return null;
    };
    const itemsOf = (courseId: number) => published.filter((i) => i.courseId === courseId);
    const writeChecks = (courseId: number, caps: string[]) => {
      if (!plugin!.writes) return pluginError("writesdisabled", "Adding resources from Studium is switched off on this site.");
      const c = course(courseId);
      if (c !== null) return c;
      if (!editor) return moodleError("required_capability_exception", "nopermissions", `Sorry, but you do not currently have permissions to do that (${caps[0]}).`);
      return null;
    };
    const sectionCheck = (section: number) => ([0, 1, 2].includes(section) ? null : pluginError("sectionnotfound", "This section does not exist in this course."));
    const int = (key: string) => {
      const v = params.get(key);
      return v === null || !/^-?\d+$/.test(v) ? null : Number(v);
    };
    const draftOf = (itemId: number) => {
      const d = drafts.get(itemId);
      if (d === undefined || d.userid !== USERS[user].userid || d.files.length !== 1) return null;
      const f = d.files[0]!;
      return f.filename.endsWith(".studium.zip") && f.bytes.length > 0 ? f : null;
    };
    const created = (item: FakeItem) => ({ cmid: item.cmid, url: `${url}/mod/${item.kind === "lesson" ? "resource" : "quiz"}/view.php?id=${item.cmid}`, courseid: item.courseId, section: item.section, visible: false });
    // validate_parameters refuses (invalidparameter) a value its PARAM type would clean: PARAM_TEXT as paramTextKeeps
    // says; PARAM_ALPHANUM keeps letters and digits only; PARAM_RAW keeps all.
    const paramText = (key: string, fallback?: string) => { const v = params.get(key) ?? fallback ?? null; return v !== null && paramTextKeeps(v) ? v : null; };
    const paramAlnum = (key: string) => { const v = params.get(key); return v !== null && /^[A-Za-z0-9]*$/.test(v) ? v : null; };
    /** checks::require_inputs: the plugin's own shape checks, invalidinput naming the field. */
    const inputs = (fields: Record<string, string>) => {
      for (const [field, v] of Object.entries(fields)) {
        const ok = field === "name" ? v.trim().length >= 1 && [...v].length <= 255
          : field === "intro" ? [...v].length <= 10_000
          : field === "bundleid" ? /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(v)
          : /^[0-9a-f]{64}$/.test(v);
        if (!ok) return pluginError("invalidinput", `The value of « ${field} » is not valid.`);
      }
      return null;
    };

    switch (fn) {
      case "local_studium_get_info": {
        const courseId = int("courseid") ?? 0;
        const base = { release: "0.1.0", version: 2026112800, writesenabled: plugin!.writes };
        if (courseId === 0) return base;
        const c = course(courseId);
        if (c !== null) return c;
        const missingOf = (caps: string[]) => (editor ? [] : caps);
        const missing = [...new Set([...missingOf(LESSON_CAPS), ...missingOf(QUIZ_CAPS)])];
        return {
          ...base,
          course: {
            courseid: courseId, canpublishlesson: editor, canpublishquiz: editor, missing,
            // Only what the caller can see (cm uservisible): a student learns nothing of a hidden module; the teachers,
            // editing or not, see hidden ones (moodle/course:viewhiddenactivities).
            published: itemsOf(courseId).filter((i) => i.visible || user !== "student").map((i) => ({ cmid: i.cmid, kind: i.kind, bundleid: i.bundleId, lessonsha256: i.lessonSha256, visible: i.visible })),
          },
        };
      }
      case "local_studium_add_lesson_file": {
        const courseId = int("courseid"), section = int("section"), draftId = int("draftitemid");
        const name = paramText("name"), intro = paramText("intro"), bundleId = params.get("bundleid"), lessonSha256 = paramAlnum("lessonsha256");
        if (courseId === null || section === null || draftId === null || name === null || intro === null || bundleId === null || lessonSha256 === null) return invalidParameter();
        const refused = writeChecks(courseId, LESSON_CAPS) ?? sectionCheck(section) ?? inputs({ name, intro, bundleid: bundleId, lessonsha256: lessonSha256 });
        if (refused !== null) return refused;
        const file = draftOf(draftId);
        if (file === null) return pluginError("invaliddraft", "The uploaded file is not one Studium lesson file.");
        const already = itemsOf(courseId).find((i) => i.kind === "lesson" && i.bundleId === bundleId);
        if (already !== undefined) return pluginError("alreadypublished", `This lesson is already in this course (cmid ${already.cmid}).`);
        drafts.delete(draftId);
        const item: FakeItem = { cmid: nextCmid++, kind: "lesson", courseId, section, name, intro, visible: false, bundleId, lessonSha256, file: { filename: file.filename, bytes: file.bytes } };
        published.push(item);
        return created(item);
      }
      case "local_studium_replace_lesson_file": {
        // The plugin's order: parameters, writes on, the resource module (get_coursemodule_from_id('resource', ...,
        // MUST_EXIST): invalidrecordunknown), its item, the course and the rights, the inputs (an empty name or intro
        // keeps the old one), the draft.
        const cmid = int("cmid"), draftId = int("draftitemid"), lessonSha256 = paramAlnum("lessonsha256");
        const name = paramText("name", ""), intro = paramText("intro", "");
        if (cmid === null || draftId === null || lessonSha256 === null || name === null || intro === null) return invalidParameter();
        if (!plugin!.writes) return pluginError("writesdisabled", "Adding resources from Studium is switched off on this site.");
        const item = published.find((i) => i.cmid === cmid && i.kind === "lesson");
        const isResource = sections().some((s) => s.modules.some((m) => (m as { id?: unknown }).id === cmid && (m as { modname?: unknown }).modname === "resource"));
        if (item === undefined && !isResource) return moodleError("dml_missing_record_exception", "invalidrecordunknown", "Can't find data record in database.");
        if (item === undefined) return pluginError("notstudiumitem", "This resource was not created by Studium, so Studium does not replace it.");
        const refused = writeChecks(item.courseId, LESSON_CAPS) ?? inputs({ lessonsha256: lessonSha256, ...(name === "" ? {} : { name }), ...(intro === "" ? {} : { intro }) });
        if (refused !== null) return refused;
        const file = draftOf(draftId);
        if (file === null) return pluginError("invaliddraft", "The uploaded file is not one Studium lesson file.");
        drafts.delete(draftId);
        item.file = { filename: file.filename, bytes: file.bytes };
        item.lessonSha256 = lessonSha256;
        if (name !== "") item.name = name;
        if (intro !== "") item.intro = intro;
        item.visible = false;
        return created(item);
      }
      case "local_studium_add_quiz": {
        const courseId = int("courseid"), section = int("section");
        const name = paramText("name"), intro = paramText("intro"), bundleId = params.get("bundleid"), lessonSha256 = paramAlnum("lessonsha256");
        if (courseId === null || section === null || name === null || intro === null || bundleId === null || lessonSha256 === null) return invalidParameter();
        // questions is a required external_multiple_structure: absent, validate_parameters refuses (invalidparameter).
        if (![...params.keys()].some((k) => k.startsWith("questions["))) return invalidParameter();
        const questions: FakeQuizQuestion[] = [];
        for (let i = 0; params.has(`questions[${i}][name]`); i++) {
          const q = (k: string) => params.get(`questions[${i}][${k}]`) ?? "";
          const choices: FakeQuizQuestion["choices"] = [];
          for (let j = 0; params.has(`questions[${i}][choices][${j}][text]`); j++) {
            choices.push({ text: q(`choices][${j}][text`), correct: q(`choices][${j}][correct`) === "1" });
          }
          questions.push({ name: q("name"), text: q("text"), choices, feedbackCorrect: q("feedbackcorrect"), feedbackIncorrect: q("feedbackincorrect") });
        }
        // A question's name is PARAM_TEXT too (add_quiz.php): validate_parameters refuses the whole call before any check.
        if (questions.some((q) => !paramTextKeeps(q.name))) return invalidParameter();
        const refused = writeChecks(courseId, QUIZ_CAPS) ?? sectionCheck(section) ?? inputs({ name, intro, bundleid: bundleId, lessonsha256: lessonSha256 });
        if (refused !== null) return refused;
        // quiz_builder::validate: $a is the 1-based position of the first refused question, 0 for none, 101 for too many.
        const invalidQuestion = (at: number) => pluginError("invalidquestion", `Question ${at} cannot be added to a Moodle quiz (0: no question).`);
        if (questions.length < 1) return invalidQuestion(0);
        if (questions.length > 100) return invalidQuestion(101);
        const len = (s: string) => [...s].length;
        const bad = questions.findIndex((q) =>
          q.name.trim().length < 1 || len(q.name) > 255 || q.text.trim().length < 1 || len(q.text) > 10_000 ||
          len(q.feedbackCorrect) > 5_000 || len(q.feedbackIncorrect) > 5_000 || q.choices.length < 2 || q.choices.length > 6 ||
          q.choices.some((c) => c.text.trim().length < 1 || len(c.text) > 1_000) || q.choices.filter((c) => c.correct).length !== 1);
        if (bad !== -1) return invalidQuestion(bad + 1);
        const item: FakeItem = { cmid: nextCmid++, kind: "quiz", courseId, section, name, intro, visible: false, bundleId, lessonSha256, questions };
        published.push(item);
        return { ...created(item), questioncount: questions.length, sumgrades: questions.length, grade: 10 };
      }
      case "local_studium_revoke_token": {
        // A2: only the calling key, and only when it is a key of the plugin's service.
        if (pluginUserOf(token) === null) return { revoked: 0 };
        revoked.add(token);
        return { revoked: 1 };
      }
    }
    return null;
  };

  const rest = (user: User, fn: string, params: URLSearchParams, token = ""): unknown => {
    if (pluginFunctions.includes(fn) && opensPlugin(token)) return pluginRest(user, token, fn, params);
    // A function the site does not have: external_function_info(MUST_EXIST) in the web service server.
    if (fn.startsWith("local_studium_") && !pluginFunctions.includes(fn) && plugin !== null) {
      return moodleError("dml_missing_record_exception", "invalidrecord", "Can't find data record in database table external_functions.");
    }
    const student = user === "student";
    // PARAM_BOOL, as the web service server reads moodlewssettingfilter.
    const filtered = ["1", "true", "yes", "on"].includes((params.get("moodlewssettingfilter") ?? "").toLowerCase());
    const courseIds = () => [...params.entries()].filter(([k]) => k.startsWith("courseids[")).map(([, v]) => Number(v));
    switch (fn) {
      case "core_webservice_get_site_info":
        return {
          sitename: "Dockerized_Moodle", ...USERS[user], firstname: "", lastname: "", lang: "en", siteurl: url,
          userpictureurl: `${url}/theme/image.php/boost/core/1/u/f1`,
          functions: (pluginUserOf(token) !== null ? [...READ, ...pluginFunctions] : [...READ, "tool_mobile_get_config", "core_user_get_users_by_field", ...(opensPlugin(token) ? pluginFunctions : [])])
            .map((name) => ({ name, version: "2026100500" })),
          downloadfiles: 1, uploadfiles: 1, release: "5.3.1 (Build: 20261112)", version: "2026100501", mobilecssurl: "",
          advancedfeatures: [], usercanmanageownfiles: true, userquota: 0, usermaxuploadfilesize: -1, userhomepage: 1,
          userprivateaccesskey: "fake-private-access-key-not-a-token", siteid: 1, sitecalendartype: "gregorian", theme: "boost",
        };
      case "core_enrol_get_users_courses":
        if (!params.has("userid")) return moodleError("invalid_parameter_exception", "invalidparameter", "Invalid parameter value detected");
        if (opts.courseHidden === true && student) return [];
        return [{ id: 4, shortname: "WSCHK", fullname: "WS Check Course", displayname: "WS Check Course", enrolledusercount: 2, idnumber: "", visible: opts.courseHidden === true ? 0 : 1, summary: "", summaryformat: 1, format: "topics", showgrades: true, lang: "", enablecompletion: false, category: 1, progress: null, completed: false, startdate: 1764000000, enddate: 0, marker: 0, lastaccess: null, isfavourite: false, hidden: false, overviewfiles: [] }];
      case "core_course_get_contents": {
        if (params.get("courseid") !== "4") return moodleError("dml_missing_record_exception", "invalidrecordunknown", "Can't find data record in database.");
        if (opts.courseHidden === true && student) {
          return moodleError("moodle_exception", "errorcoursecontextnotvalid", "You cannot execute functions in the course context (course id:4). The context error message was: Course or activity not accessible.");
        }
        const all = sections().map((s) => {
          const made = published.filter((i) => i.courseId === 4 && i.section === s.section)
            .map((i) => mod(i.cmid, i.kind === "lesson" ? "resource" : "quiz", i.name, i.visible ? 1 : 0, i.file === undefined ? {} : { contents: [fileOfItem(i)] }));
          return made.length === 0 ? s : { ...s, modules: [...s.modules, ...made] };
        });
        if (!student) return all;
        return all.filter((s) => s.visible === 1).map((s) => ({ ...s, modules: s.modules.filter((m) => m.visible === 1) }));
      }
      case "core_course_get_course_module": {
        const cmid = Number(params.get("cmid"));
        const m = sections().flatMap((s) => s.modules.map((mm) => ({ mm, hidden: s.visible === 0 || mm.visible === 0 }))).find((x) => x.mm.id === cmid);
        if (m === undefined) return moodleError("dml_missing_record_exception", "invalidrecord", "Can't find data record in database table course_modules.");
        if (student && m.hidden) return moodleError("require_login_exception", "requireloginerror", "Course or activity not accessible. (Activity is hidden)");
        return { cm: { id: cmid, course: 4, modname: m.mm.modname, name: m.mm.name, visible: m.mm.visible }, warnings: [] };
      }
      case "mod_page_get_pages_by_courses":
        if (!courseIds().includes(4)) return { pages: [], warnings: [] };
        return { pages: pages().filter((p) => !student || p.visible === 1), warnings: [] };
      case "mod_label_get_labels_by_courses":
        if (!courseIds().includes(4)) return { labels: [], warnings: [] };
        {
        const intro = opts.labelIntro === undefined ? LABEL_HTML : filtered ? opts.labelIntro.filtered[user] : opts.labelIntro.stored;
        return { labels: [{ id: 3, coursemodule: 103, course: 4, name: "Label text: read chapter 2 before Monday.", intro, introformat: 1 }], warnings: [] };
      }
      case "mod_assign_get_assignments":
        if (!courseIds().includes(4)) return { courses: [], warnings: [] };
        return { courses: [{ id: 4, fullname: "WS Check Course", shortname: "WSCHK", assignments: [{ id: 5, cmid: 105, course: 4, name: "Essay", intro: ASSIGN_HTML, introformat: 1, introattachments: [] }] }], warnings: [] };
      default:
        return moodleError("webservice_access_exception", "accessexception", "Access control exception");
    }
  };

  const readBody = (req: IncomingMessage) =>
    new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => resolve(Buffer.concat(chunks)));
      req.on("error", reject);
    });

  const page = (res: ServerResponse, status: number, html: string) => {
    res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    res.end(`<html><body>${html}</body></html>`);
  };

  /** The parameters of the connect page, or null: port 1024-65535, state 32 hex, challenge 43 base64url. */
  const connectParams = (p: URLSearchParams) => {
    const port = p.get("port") ?? "", state = p.get("state") ?? "", challenge = p.get("challenge") ?? "";
    if (!/^\d{4,5}$/.test(port) || Number(port) < 1024 || Number(port) > 65535) return null;
    if (!/^[0-9a-f]{32}$/.test(state) || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return null;
    return { port: Number(port), state, challenge };
  };

  /** local_studium_exchange_code: every failure is the one error invalidcode (no oracle). The entry goes first. */
  const exchangeCode = (args: Record<string, unknown>) => {
    const invalid = [{ error: true, exception: { message: "This connection code is not valid: start again from Studium.", errorcode: "invalidcode" } }];
    const code = typeof args.code === "string" ? args.code : "", verifier = typeof args.verifier === "string" ? args.verifier : "";
    if (!/^[0-9a-f]{32}$/.test(code)) return invalid;
    const key = sha256hex(code);
    const entry = pendingCodes.get(key);
    pendingCodes.delete(key);
    if (entry === undefined || Date.now() - entry.created > CODE_TTL_MS || !plugin!.connect) return invalid;
    // token::exchange: the code is spent first, then the verifier must be 64 lowercase hexadecimal characters.
    if (!/^[0-9a-f]{64}$/.test(verifier)) return invalid;
    const computed = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
    const stored = Buffer.from(entry.challenge);
    if (computed.length !== stored.length || !timingSafeEqual(computed, stored)) return invalid;
    let token = pluginTokens[entry.user];
    if (exchanged.has(entry.user)) {
      token = randomBytes(16).toString("hex");
      laterTokens.set(token, entry.user);
    }
    exchanged.add(entry.user);
    return [{ error: false, data: { token } }];
  };

  const json = (res: ServerResponse, body: unknown, status = 200) => {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(body));
  };

  const tokenAddress = (passport: string, user: User): string => {
    const token = user === "teacher" ? opts.token : opts.studentToken;
    if (token === undefined) throw new Error("the fake Moodle has no student token");
    const signature = createHash("md5").update(url + passport).digest("hex");
    return `moodlemobile://token=${Buffer.from(`${signature}:::${token}`).toString("base64")}`;
  };

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const reqUrl = new URL(req.url ?? "/", url);
    const path = reqUrl.pathname;
    const raw = req.method === "POST" ? await readBody(req) : Buffer.alloc(0);
    const body = raw.toString("utf8");

    if (path === "/lib/ajax/service-nologin.php") {
      requests.push({ path, wsfunction: reqUrl.searchParams.get("info") ?? "" });
      const calls = JSON.parse(body || "[]") as { methodname?: string; args?: Record<string, unknown> }[];
      if (plugin !== null && calls[0]?.methodname === "local_studium_get_public_info") {
        return json(res, [{
          error: false,
          data: { component: "local_studium", release: "0.1.0", version: 2026112800, connectenabled: plugin.connect, connecturl: `${url}/local/studium/connect.php`, service: "local_studium" },
        }]);
      }
      if (plugin !== null && calls[0]?.methodname === "local_studium_exchange_code") return json(res, exchangeCode(calls[0].args ?? {}));
      // An unknown function: Moodle 5.3.1 answers HTTP 200 with a bare object, not an array (external_api.php:191 calls
      // external_function_info before its try; checked live on two sites).
      if (calls[0]?.methodname !== "tool_mobile_get_public_config") {
        return json(res, { error: "Can't find data record in database.", errorcode: "invalidrecordunknown", stacktrace: null, debuginfo: null, reproductionlink: null });
      }
      return json(res, [{
        error: false,
        data: {
          wwwroot: url, httpswwwroot: url, sitename: "Dockerized_Moodle", guestlogin: 0, rememberusername: 0, authloginviaemail: 0,
          registerauth: "", forgottenpasswordurl: "", authinstructions: "", authnoneenabled: 0,
          enablewebservices: 1, enablemobilewebservice: opts.mobileService === false ? 0 : 1, maintenanceenabled: 0, maintenancemessage: "",
          typeoflogin: opts.typeoflogin ?? 2, launchurl: `${url}/admin/tool/mobile/launch.php`, mobilecssurl: "", tool_mobile_disabledfeatures: "",
          identityproviders: [], country: "", agedigitalconsentverification: false, supportemail: "", autolang: 1, lang: "en", langmenu: 1,
          langlist: "", locale: "en_AU.UTF-8", tool_mobile_minimumversion: "", tool_mobile_iosappid: "633359593", tool_mobile_androidappid: "com.moodle.moodlemobile",
          tool_mobile_setuplink: "https://download.moodle.org/mobile", warnings: [],
        },
      }]);
    }

    if (path === "/webservice/rest/server.php") {
      const params = new URLSearchParams(body);
      requests.push({ path, wsfunction: params.get("wsfunction") ?? reqUrl.searchParams.get("wsfunction") ?? "" });
      if (reqUrl.searchParams.has("wstoken") || reqUrl.searchParams.has("token")) {
        res.writeHead(400, { "Content-Type": "text/plain" });
        return res.end("The fake Moodle refuses a token in the address.");
      }
      if (req.method !== "POST") {
        res.writeHead(405, { "Content-Type": "text/plain" });
        return res.end("POST only.");
      }
      if (opts.redirectRestTo !== undefined) {
        res.writeHead(303, { Location: `${opts.redirectRestTo}/webservice/rest/server.php?moved=yes` });
        return res.end();
      }
      if (params.get("moodlewsrestformat") !== "json") {
        res.writeHead(200, { "Content-Type": "application/xml" });
        return res.end("<?xml version=\"1.0\"?><EXCEPTION/>");
      }
      const token = params.get("wstoken") ?? undefined;
      const err = tokenError(token);
      if (err !== null) return json(res, err);
      return json(res, rest(userOf(token)!, params.get("wsfunction") ?? "", params, token));
    }

    if (plugin !== null && path === "/webservice/upload.php") {
      requests.push({ path });
      if (reqUrl.searchParams.has("token") || reqUrl.searchParams.has("wstoken")) {
        res.writeHead(400, { "Content-Type": "text/plain" });
        return res.end("The fake Moodle refuses a token in the address.");
      }
      if (req.method !== "POST") {
        res.writeHead(405, { "Content-Type": "text/plain" });
        return res.end("POST only.");
      }
      let form: FormData;
      try {
        form = await new Request(url, { method: "POST", headers: { "Content-Type": req.headers["content-type"] ?? "" }, body: new Uint8Array(raw) }).formData();
      } catch {
        return json(res, { error: "Invalid parameter value detected", errorcode: "invalidparameter", stacktrace: null, debuginfo: null, reproductionlink: null });
      }
      const tokenField = form.get("token");
      const token = typeof tokenField === "string" ? tokenField : undefined;
      const err = tokenError(token);
      if (err !== null) return json(res, { error: err.message, errorcode: err.errorcode, stacktrace: null, debuginfo: null, reproductionlink: null });
      const user = userOf(token)!;
      if (form.get("filearea") !== "draft") return json(res, { error: "Invalid file area", errorcode: "invalidparameter", stacktrace: null, debuginfo: null, reproductionlink: null });
      const asked = Number(form.get("itemid") ?? "0");
      const itemId = asked === 0 ? nextDraft++ : asked;
      const draft = drafts.get(itemId) ?? { userid: USERS[user].userid, files: [] };
      if (draft.userid !== USERS[user].userid) return json(res, { error: "Invalid draft item", errorcode: "invalidparameter", stacktrace: null, debuginfo: null, reproductionlink: null });
      const records: unknown[] = [];
      for (const [, value] of form.entries()) {
        if (typeof value === "string") continue;
        const bytes = new Uint8Array(await value.arrayBuffer());
        draft.files.push({ filename: value.name, bytes });
        records.push({ component: "user", contextid: 5, userid: String(USERS[user].userid), filearea: "draft", filename: value.name, filepath: "/", itemid: itemId, license: "allrightsreserved", author: USERS[user].fullname, source: "" });
      }
      drafts.set(itemId, draft);
      return json(res, records);
    }

    if (plugin !== null && path === "/local/studium/connect.php") {
      requests.push({ path });
      const p = req.method === "POST" ? new URLSearchParams(body) : reqUrl.searchParams;
      const ok = connectParams(p);
      // connect.php's refusals are Moodle pages (HTTP 200, a notification in the person's language) echoing nothing.
      if (ok === null) return page(res, 200, "<p>This connection request is not valid. Start the connection again from Studium.</p>");
      if (!plugin.connect) return page(res, 200, "<p>Connecting Studium is switched off on this site.</p>");
      const shown = `${ok.state.slice(0, 4)}-${ok.state.slice(4, 8)}`.toUpperCase();
      if (req.method !== "POST" || p.get("confirm") !== "1") {
        return page(res, 200, `<p>Studium on this computer asks to connect to your account. Check that your terminal shows the code <b>${shown}</b>.</p>` +
          `<form method="post"><input type="hidden" name="confirm" value="1"><button>Connect</button></form>`);
      }
      const u = p.get("user");
      const user: User = u === "student" || u === "noneditor" ? u : "teacher";
      const code = randomBytes(16).toString("hex");
      pendingCodes.set(sha256hex(code), { user, challenge: ok.challenge, created: Date.now() });
      res.writeHead(303, { Location: `http://127.0.0.1:${ok.port}/studium-callback?state=${ok.state}&code=${code}`, "Cache-Control": "no-store" });
      return res.end();
    }

    if (path.startsWith("/webservice/pluginfile.php/")) {
      requests.push({ path });
      if (reqUrl.searchParams.has("token") || reqUrl.searchParams.has("wstoken")) {
        res.writeHead(400, { "Content-Type": "text/plain" });
        return res.end("The fake Moodle refuses a token in the address.");
      }
      const token = new URLSearchParams(body).get("token") ?? undefined;
      const err = tokenError(token);
      if (err !== null) return json(res, { error: err.message, errorcode: err.errorcode, stacktrace: null, debuginfo: null, reproductionlink: null });
      const filePath = decodeURIComponent(path.slice("/webservice/pluginfile.php/".length));
      const made = published.find((i) => i.file !== undefined && filePath === `${i.cmid - 70}/mod_resource/content/1/${i.file.filename}`);
      const file = made === undefined ? files().get(filePath) : { bytes: made.file!.bytes, mimetype: "application/zip", teacherOnly: !made.visible };
      if (file === undefined) return json(res, { error: "Sorry, the requested file could not be found", errorcode: "filenotfound" });
      if (file.teacherOnly && userOf(token) === "student") {
        return json(res, { error: "Course or activity not accessible. (Activity is hidden)", errorcode: "requireloginerror" });
      }
      res.writeHead(200, { "Content-Type": file.mimetype, "Content-Length": String(file.bytes.length) });
      return res.end(Buffer.from(file.bytes));
    }

    if (path === "/admin/tool/mobile/launch.php") {
      requests.push({ path });
      const passport = reqUrl.searchParams.get("passport") ?? "";
      if (reqUrl.searchParams.get("service") !== "moodle_mobile_app" || passport === "") {
        res.writeHead(200, { "Content-Type": "text/html" });
        return res.end("<html><body><p>Invalid parameter value detected</p></body></html>");
      }
      const address = tokenAddress(passport, "teacher");
      if (reqUrl.searchParams.get("confirmed") !== "1") {
        res.writeHead(302, { Location: address });
        return res.end();
      }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(
        `<html><body><p>Your registration has been confirmed</p><a id="launchapp" href="${address}">Click here if the app does not open automatically.</a>` +
          `<script>document.getElementById("launchapp").click();</script></body></html>`,
      );
    }

    requests.push({ path });
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end("<html><body><h1>Not a Moodle page</h1></body></html>");
  };

  const server = createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500, { "Content-Type": "text/plain" });
      res.end("fake Moodle error");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    url,
    requests,
    tokenAddress,
    setToken(state) {
      tokenState = state;
    },
    published,
    callbacks,
    async approveConnect(connectUrl, user, tamper = {}) {
      const opened = await fetch(connectUrl, { redirect: "manual" });
      await opened.body?.cancel();
      if (opened.status !== 200) return opened.status;
      const form = new URLSearchParams(new URL(connectUrl).searchParams);
      form.set("confirm", "1");
      form.set("user", user);
      const confirmed = await fetch(`${url}/local/studium/connect.php`, { method: "POST", body: form, redirect: "manual" });
      await confirmed.body?.cancel();
      const location = confirmed.headers.get("location");
      if (confirmed.status !== 303 || location === null) return confirmed.status;
      const target = new URL(location);
      if (tamper.state !== undefined) target.searchParams.set("state", tamper.state);
      if (tamper.code !== undefined) target.searchParams.set("code", tamper.code);
      callbacks.push(target.toString());
      const back = await fetch(target, { redirect: "manual" });
      await back.body?.cancel();
      return back.status;
    },
    expireConnectCodes() {
      for (const entry of pendingCodes.values()) entry.created -= CODE_TTL_MS + 1000;
    },
    setPlugin(p) {
      if (plugin === null) throw new Error("the fake Moodle was started without the plugin");
      if (p.writes !== undefined) plugin.writes = p.writes;
      if (p.connect !== undefined) plugin.connect = p.connect;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
