// packages/moodle-client/src/course.ts
//
// What Studium reads of a course, through the mobile service's functions only. Moodle decides what a
// person sees: a teacher gets hidden items marked not visible, a student does not get them at all,
// and Studium adds and removes nothing (spec F3).
import type { MoodleClient } from "./client.js";
import { MoodleError } from "./errors.js";
import { decodeEntities, htmlToText } from "./html-text.js";

export const READ_FUNCTIONS: readonly string[] = [
  "core_webservice_get_site_info",
  "core_enrol_get_users_courses",
  "core_course_get_contents",
  "mod_page_get_pages_by_courses",
  "mod_label_get_labels_by_courses",
  "mod_assign_get_assignments",
];

export interface SiteInfo {
  siteUrl: string;
  siteName: string;
  username: string;
  fullname: string;
  userid: number;
  release: string;
  version: string;
  downloadfiles: boolean;
  functions: string[];
}

export interface CourseSummary { id: number; shortname: string; fullname: string; visible: boolean }
/** path = filepath + filename, as Moodle gives them ("/lesson.txt", "/sub/notes-b.txt"). */
export interface CourseFile { path: string; size: number; mimetype: string | null; fileUrl: string }
/** url: the module's view.php, or <site>/course/view.php?id=<course>#module-<cmid> for a module with none (a Label). */
/** sectionNumber: on a module of type subsection only, the number of the section it stands for (trial report point 4). */
export interface CourseModule { cmid: number; name: string; modname: string; url: string; visible: boolean; hasText: boolean; files: CourseFile[]; sectionNumber?: number }
/** parentSection and subsectionCmid: on a section that is a subsection only (Moodle 4.5+, component mod_subsection), the
 *  number of the section that holds it and the cmid of the subsection module there. */
export interface CourseSection { number: number; name: string; visible: boolean; summaryText: string; modules: CourseModule[]; parentSection?: number; subsectionCmid?: number }

const TEXT_MODULES = new Set(["page", "label", "assign"]);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" ? v : Number(v));
/** Moodle says 1/0, sometimes true/false; absent means shown. */
const shown = (v: unknown): boolean => v === undefined || v === null || v === true || Number(v) === 1;

/** Decision 4: a whitelist. userprivateaccesskey, among others, is never kept. */
export async function getSiteInfo(client: MoodleClient): Promise<SiteInfo> {
  const raw = await client.call<Record<string, unknown>>("core_webservice_get_site_info");
  const functions = Array.isArray(raw.functions) ? raw.functions.map((f) => str((f as { name?: unknown }).name)).filter((n) => n !== "") : [];
  return {
    siteUrl: str(raw.siteurl),
    siteName: str(raw.sitename),
    username: str(raw.username),
    fullname: str(raw.fullname),
    userid: num(raw.userid),
    release: str(raw.release),
    version: str(raw.version),
    downloadfiles: Number(raw.downloadfiles) === 1,
    functions,
  };
}

export async function listCourses(client: MoodleClient, userid: number): Promise<CourseSummary[]> {
  const raw = await client.call<Record<string, unknown>[]>("core_enrol_get_users_courses", { userid });
  return (Array.isArray(raw) ? raw : []).map((c) => ({ id: num(c.id), shortname: str(c.shortname), fullname: str(c.fullname), visible: shown(c.visible) }));
}

/** Whether Moodle shows the course itself to students (trial report point 8): core_course_get_contents does not say,
 *  core_enrol_get_users_courses does (one request). undefined when the course is not in the person's list: never guessed. */
export async function courseVisible(client: MoodleClient, userid: number, courseId: number): Promise<boolean | undefined> {
  return (await listCourses(client, userid)).find((c) => c.id === courseId)?.visible;
}

/** A subsection is listed twice by core_course_get_contents: a module of type subsection in the section that holds it, and
 *  a section of its own (component mod_subsection, itemid the module's instance: mod_subsection's lib.php). Each gets
 *  the other's number; a section whose module this person does not get (hidden from a student) stays unlinked. */
function linkSubsections(sections: CourseSection[], raw: Record<string, unknown>[]): CourseSection[] {
  const holder = new Map<number, { section: number; module: CourseModule }>();
  sections.forEach((s, i) => {
    const mods = Array.isArray(raw[i]?.modules) ? (raw[i]!.modules as Record<string, unknown>[]) : [];
    s.modules.forEach((m, j) => { if (m.modname === "subsection") holder.set(num(mods[j]?.instance), { section: s.number, module: m }); });
  });
  sections.forEach((s, i) => {
    if (str(raw[i]?.component) !== "mod_subsection") return;
    const found = holder.get(num(raw[i]!.itemid));
    if (found === undefined) return;
    s.parentSection = found.section;
    s.subsectionCmid = found.module.cmid;
    found.module.sectionNumber = s.number;
  });
  return sections;
}

export async function courseContent(client: MoodleClient, courseId: number): Promise<CourseSection[]> {
  const result = await client.call<Record<string, unknown>[]>("core_course_get_contents", { courseid: courseId });
  const raw = Array.isArray(result) ? result : [];
  return linkSubsections(raw.map((s) => ({
    number: num(s.section),
    name: decodeEntities(str(s.name)),
    visible: shown(s.visible),
    summaryText: htmlToText(str(s.summary)),
    modules: (Array.isArray(s.modules) ? (s.modules as Record<string, unknown>[]) : []).map((m) => {
      const cmid = num(m.id);
      const modname = str(m.modname);
      const contents = Array.isArray(m.contents) ? (m.contents as Record<string, unknown>[]) : [];
      return {
        cmid,
        name: decodeEntities(str(m.name)),
        modname,
        url: str(m.url) || `${client.siteUrl}/course/view.php?id=${courseId}#module-${cmid}`,
        visible: shown(m.visible),
        hasText: TEXT_MODULES.has(modname),
        files: contents
          .filter((c) => c.type === "file")
          .map((c) => ({ path: `${str(c.filepath) || "/"}${str(c.filename)}`, size: num(c.filesize), mimetype: str(c.mimetype) || null, fileUrl: str(c.fileurl) })),
      };
    }),
  })), raw);
}

/** The HTML of a Page (content), a Label (intro) or an Assignment (intro); not_found for any other module. */
export async function moduleHtml(client: MoodleClient, courseId: number, module: CourseModule): Promise<string> {
  const notFound = () => new MoodleError("not_found", `${new URL(client.siteUrl).origin}: module ${module.cmid} has no text Studium reads (${module.modname || "unknown"}).`);
  if (module.modname === "page") {
    const raw = await client.call<{ pages?: Record<string, unknown>[] }>("mod_page_get_pages_by_courses", { courseids: [courseId] });
    const page = raw.pages?.find((p) => num(p.coursemodule) === module.cmid);
    if (page === undefined) throw notFound();
    return str(page.content);
  }
  if (module.modname === "label") {
    const raw = await client.call<{ labels?: Record<string, unknown>[] }>("mod_label_get_labels_by_courses", { courseids: [courseId] });
    const label = raw.labels?.find((l) => num(l.coursemodule) === module.cmid);
    if (label === undefined) throw notFound();
    return str(label.intro);
  }
  if (module.modname === "assign") {
    const raw = await client.call<{ courses?: { assignments?: Record<string, unknown>[] }[] }>("mod_assign_get_assignments", { courseids: [courseId] });
    const assignment = (raw.courses ?? []).flatMap((c) => c.assignments ?? []).find((a) => num(a.cmid) === module.cmid);
    if (assignment === undefined) throw notFound();
    return str(assignment.intro);
  }
  throw notFound();
}
