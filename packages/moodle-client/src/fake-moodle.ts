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
import { createHash } from "node:crypto";
import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import type { AddressInfo } from "node:net";

export interface FakeMoodle {
  url: string;
  requests: { path: string; wsfunction?: string }[];
  tokenAddress(passport: string, user: "teacher" | "student"): string;
  setToken(state: "valid" | "expired" | "revoked"): void;
  close(): Promise<void>;
}

export interface FakeMoodleOptions {
  token: string;
  studentToken?: string;
  typeoflogin?: number;
  mobileService?: boolean;
  redirectRestTo?: string;
  fileUrlOrigin?: string;
  pdfBytes?: Uint8Array;
}

type User = "teacher" | "student";
interface FakeFile { bytes: Uint8Array; mimetype: string; teacherOnly: boolean }

const USERS = {
  teacher: { username: "wsteacher", fullname: "Tessa Teacher", userid: 7 },
  student: { username: "wsstudent", fullname: "Sam Student", userid: 8 },
} as const;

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
const ASSIGN_HTML = "<p>Write 500 words on <i>photosynthesis</i>.</p>";
const utf8 = (s: string) => new Uint8Array(Buffer.from(s, "utf8"));

function moodleError(exception: string, errorcode: string, message: string) {
  return { exception: `core\\exception\\${exception}`, errorcode, message };
}

export async function startFakeMoodle(opts: FakeMoodleOptions): Promise<FakeMoodle> {
  const requests: FakeMoodle["requests"] = [];
  let tokenState: "valid" | "expired" | "revoked" = "valid";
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
      id: 10, name: "General", visible: 1, summary: "<p>Welcome to the course.</p>", summaryformat: 1, section: 0, hiddenbynumsections: 0, uservisible: true,
      modules: [
        (() => { const m: Record<string, unknown> = mod(103, "label", "Label text: read chapter 2 before Monday.", 1, { description: LABEL_HTML, noviewlink: true }); delete m.url; return m; })(),
        mod(101, "resource", "Lesson text", 1, { contents: [fileEntry("23/mod_resource/content/1/lesson.txt")] }),
        mod(102, "page", "Course page", 1, { contents: [fileEntry("24/mod_page/content/1/index.html")] }),
      ],
    },
    {
      id: 11, name: "Week 1", visible: 1, summary: "", summaryformat: 1, section: 1, hiddenbynumsections: 0, uservisible: true,
      modules: [
        mod(104, "folder", "Notes", 1, { contents: [fileEntry("26/mod_folder/content/0/notes-a.md"), fileEntry("26/mod_folder/content/0/sub/notes-b.txt", "/sub/")] }),
        mod(105, "assign", "Essay", 1, { description: ASSIGN_HTML }),
        mod(106, "resource", "Handout", 1, { contents: [fileEntry("27/mod_resource/content/1/handout.pdf")] }),
        mod(107, "resource", "Diagram", 1, { contents: [fileEntry("28/mod_resource/content/1/diagram.png")] }),
        mod(108, "resource", "Broken text", 1, { contents: [fileEntry("32/mod_resource/content/1/broken.txt")] }),
        mod(109, "resource", "Handout, another year", 1, { contents: [fileEntry("29/mod_resource/content/1/handout.pdf")] }),
        mod(110, "page", "Hidden page", 0, { contents: [fileEntry("30/mod_page/content/1/index.html")] }),
      ],
    },
    {
      id: 12, name: "Teachers only", visible: 0, summary: "<p>Not for students.</p>", summaryformat: 1, section: 2, hiddenbynumsections: 0, uservisible: true,
      modules: [mod(111, "resource", "Teacher notes", 1, { contents: [fileEntry("31/mod_resource/content/1/notes.txt")] })],
    },
  ];

  const pages = () => [
    { id: 2, coursemodule: 102, course: 4, name: "Course page", intro: "<p>Page intro</p>", introformat: 1, content: PAGE_HTML, contentformat: 1, visible: 1 },
    { id: 10, coursemodule: 110, course: 4, name: "Hidden page", intro: "", introformat: 1, content: HIDDEN_PAGE_HTML, contentformat: 1, visible: 0 },
  ];

  const userOf = (token: string | undefined): User | null => {
    if (token === undefined || token === "") return null;
    if (token === opts.token) return "teacher";
    if (opts.studentToken !== undefined && token === opts.studentToken) return "student";
    return null;
  };

  const tokenError = (token: string | undefined) => {
    if (tokenState === "expired") return moodleError("moodle_exception", "invalidtimedtoken", "Invalid token - token expired");
    if (tokenState === "revoked" || userOf(token) === null) return moodleError("moodle_exception", "invalidtoken", "Invalid token - token not found");
    return null;
  };

  const rest = (user: User, fn: string, params: URLSearchParams): unknown => {
    const student = user === "student";
    const courseIds = () => [...params.entries()].filter(([k]) => k.startsWith("courseids[")).map(([, v]) => Number(v));
    switch (fn) {
      case "core_webservice_get_site_info":
        return {
          sitename: "Dockerized_Moodle", ...USERS[user], firstname: "", lastname: "", lang: "en", siteurl: url,
          userpictureurl: `${url}/theme/image.php/boost/core/1/u/f1`,
          functions: [...READ, "tool_mobile_get_config", "core_user_get_users_by_field"].map((name) => ({ name, version: "2026100500" })),
          downloadfiles: 1, uploadfiles: 1, release: "5.3.1 (Build: 20261112)", version: "2026100501", mobilecssurl: "",
          advancedfeatures: [], usercanmanageownfiles: true, userquota: 0, usermaxuploadfilesize: -1, userhomepage: 1,
          userprivateaccesskey: "fake-private-access-key-not-a-token", siteid: 1, sitecalendartype: "gregorian", theme: "boost",
        };
      case "core_enrol_get_users_courses":
        if (!params.has("userid")) return moodleError("invalid_parameter_exception", "invalidparameter", "Invalid parameter value detected");
        return [{ id: 4, shortname: "WSCHK", fullname: "WS Check Course", displayname: "WS Check Course", enrolledusercount: 2, idnumber: "", visible: 1, summary: "", summaryformat: 1, format: "topics", showgrades: true, lang: "", enablecompletion: false, category: 1, progress: null, completed: false, startdate: 1764000000, enddate: 0, marker: 0, lastaccess: null, isfavourite: false, hidden: false, overviewfiles: [] }];
      case "core_course_get_contents": {
        if (params.get("courseid") !== "4") return moodleError("dml_missing_record_exception", "invalidrecordunknown", "Can't find data record in database.");
        const all = sections();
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
        return { labels: [{ id: 3, coursemodule: 103, course: 4, name: "Label text: read chapter 2 before Monday.", intro: LABEL_HTML, introformat: 1 }], warnings: [] };
      case "mod_assign_get_assignments":
        if (!courseIds().includes(4)) return { courses: [], warnings: [] };
        return { courses: [{ id: 4, fullname: "WS Check Course", shortname: "WSCHK", assignments: [{ id: 5, cmid: 105, course: 4, name: "Essay", intro: ASSIGN_HTML, introformat: 1, introattachments: [] }] }], warnings: [] };
      default:
        return moodleError("webservice_access_exception", "accessexception", "Access control exception");
    }
  };

  const readBody = (req: IncomingMessage) =>
    new Promise<string>((resolve, reject) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      req.on("error", reject);
    });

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
    const body = req.method === "POST" ? await readBody(req) : "";

    if (path === "/lib/ajax/service-nologin.php") {
      requests.push({ path, wsfunction: reqUrl.searchParams.get("info") ?? "" });
      const calls = JSON.parse(body || "[]") as { methodname?: string }[];
      if (calls[0]?.methodname !== "tool_mobile_get_public_config") return json(res, [{ error: true, exception: { errorcode: "servicenotavailable" } }]);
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
      return json(res, rest(userOf(token)!, params.get("wsfunction") ?? "", params));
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
      const file = files().get(decodeURIComponent(path.slice("/webservice/pluginfile.php/".length)));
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
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
