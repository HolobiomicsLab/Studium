import { createHash } from "node:crypto";
import {
  mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { afterEach, describe, expect, it } from "vitest";
import {
  APPROVAL_REQUEST_SCHEMA, APPROVAL_RESULT_SCHEMA,
} from "@studium/lesson-session-host";
import {
  LESSON_APPROVAL_TOOL_NAMES, registerLessonApprovalTools,
} from "./request-lesson-approval-tools.js";

const roots: string[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function lesson(mode: "self_study" | "teacher" = "self_study"): Record<string, unknown> {
  return {
    schema_version: "1.4",
    bundle_id: "equilibres-chimiques",
    source_plan_id: "source-set-1",
    metadata: {
      title: "Équilibres chimiques",
      target: "L1",
      duration_minutes: 5,
      language: "fr-FR",
      discipline: "chimie",
      authoring: { mode, author_is_learner: false, drafted_by: "agent" },
    },
    concepts: [{ id: "c1", title: "Équilibre", description: "Un équilibre", bloom_level_target: "understand" }],
    scenes: [{
      id: "s1", type: "intro", title: "Introduction", objective_refs: [], concept_refs: ["c1"],
      estimated_seconds: 30, adaptation_hooks: [], markdown: "Un équilibre met en jeu deux sens.",
    }],
    rules: [],
    validated_by: mode === "teacher" ? "Élise Dumont" : "SELF-STUDY — not teacher-validated",
    validated_at: "2026-12-01T09:00:00Z",
  };
}

function homeWithLesson(mode: "self_study" | "teacher" = "self_study") {
  const home = mkdtempSync(join(tmpdir(), "mcp-approval-"));
  roots.push(home);
  const library = join(home, "library");
  const lessonDir = join(library, "equilibres-chimiques");
  mkdirSync(lessonDir, { recursive: true });
  const lessonBytes = Buffer.from(JSON.stringify(lesson(mode)));
  writeFileSync(join(lessonDir, "lesson.json"), lessonBytes);
  return { home, library, lessonDir, lessonBytes };
}

async function connected(library: string | null, dates: string[]) {
  let dateIndex = 0;
  const server = new McpServer({ name: "approval-test", version: "0" });
  const names = registerLessonApprovalTools(server, {
    libraryRoot: () => library,
    now: () => new Date(dates[Math.min(dateIndex++, dates.length - 1)]!),
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "harness", version: "1" });
  await client.connect(clientTransport);
  const call = async (courseId = "equilibres-chimiques") => {
    const result = await client.callTool({ name: "request_lesson_approval", arguments: { course_id: courseId } }) as {
      content: Array<{ type: string; text?: string }>;
      isError?: boolean;
    };
    const first = result.content[0];
    if (!first || first.type !== "text" || first.text === undefined) throw new Error("no text content");
    return { body: JSON.parse(first.text) as Record<string, unknown>, isError: result.isError === true };
  };
  return { call, client, names };
}

describe("request_lesson_approval", () => {
  it("registers one explicitly human-gated tool and describes every safety boundary", async () => {
    const { library } = homeWithLesson();
    const { client, names } = await connected(library, ["2026-12-01T10:00:00.000Z"]);
    expect(names).toEqual(["request_lesson_approval"]);
    expect(names).toEqual([...LESSON_APPROVAL_TOOL_NAMES]);
    const tools = (await client.listTools()).tools;
    expect(tools.map((tool) => tool.name)).toEqual(["request_lesson_approval"]);
    const description = tools[0]!.description ?? "";
    expect(description).toMatch(/does not approve/i);
    expect(description).toMatch(/never writes (?:lesson\.json|approval\.json)/i);
    expect(description).toMatch(/person.*confirm.*VS Code/i);
    expect(description).toMatch(/without VS Code open.*Studium extension.*nothing will happen/i);
    expect(description).toMatch(/automatic.*assistant.*does not change/i);
    expect(description).toMatch(/call again to read the outcome/i);
    expect(description).toMatch(/never tell the person.*approved before.*status is approved/i);
    expect(description).toMatch(/declined.*only if the person asks/i);
  });

  it("writes the request once and remains pending until the person decides: a second call opens no second window", async () => {
    const { library, lessonDir, lessonBytes } = homeWithLesson();
    const { call } = await connected(library, ["2026-12-01T10:00:00.000Z", "2026-12-01T10:02:00.000Z"]);
    const first = await call();
    expect(first).toEqual({
      isError: false,
      body: expect.objectContaining({
        status: "pending",
        course_id: "equilibres-chimiques",
        message_for_person: expect.stringMatching(/must confirm.*VS Code/i),
      }),
    });
    const requestPath = join(library, "_approvals", "equilibres-chimiques.request.json");
    expect(JSON.parse(readFileSync(requestPath, "utf8"))).toEqual({
      schema: APPROVAL_REQUEST_SCHEMA,
      course_id: "equilibres-chimiques",
      requested_at: "2026-12-01T10:00:00.000Z",
    });
    expect((await call()).body["status"]).toBe("pending");
    // The request is not written again: the extension opens one window per request, not one per poll.
    expect(JSON.parse(readFileSync(requestPath, "utf8")).requested_at).toBe("2026-12-01T10:00:00.000Z");
    expect(readFileSync(join(lessonDir, "lesson.json"))).toEqual(lessonBytes);
    expect(() => readFileSync(join(lessonDir, "approval.json"))).toThrow();
  });

  it("returns approved only from a matching on-disk approval and reports its existing lesson file", async () => {
    const { home, library, lessonDir, lessonBytes } = homeWithLesson("teacher");
    const digest = createHash("sha256").update(lessonBytes).digest("hex");
    const approvalBytes = Buffer.from(JSON.stringify({
      schema: "studium-approval/1",
      bundle_sha256: digest,
      reviewer: "Élise Dumont",
      reviewed_at: "2026-12-01T09:15:30Z",
    }));
    writeFileSync(join(lessonDir, "approval.json"), approvalBytes);
    const outbox = join(home, "outbox");
    mkdirSync(outbox);
    const lessonFile = join(outbox, "equilibres-chimiques.studium.zip");
    writeFileSync(lessonFile, "archive");
    const { call } = await connected(library, ["2026-12-01T10:00:00.000Z"]);
    const result = await call();
    expect(result.isError).toBe(false);
    expect(result.body).toMatchObject({
      status: "approved",
      course_id: "equilibres-chimiques",
      reviewer: "Élise Dumont",
      reviewed_at: "2026-12-01T09:15:30Z",
      fingerprint: digest.slice(0, 12),
      lesson_file: realpathSync(lessonFile),
    });
    expect(result.body["message_for_person"]).toMatch(/approved.*Élise Dumont/i);
    expect(result.body["instruction"]).toMatch(/Leçon : Équilibres chimiques/);
    expect(result.body["instruction"]).toMatch(/Rédigée avec un assistant d'IA/);
    expect(result.body).not.toHaveProperty("pack_instruction");
    expect(readFileSync(join(lessonDir, "lesson.json"))).toEqual(lessonBytes);
    expect(readFileSync(join(lessonDir, "approval.json"))).toEqual(approvalBytes);
    expect(() => readFileSync(join(library, "_approvals", "equilibres-chimiques.request.json"))).toThrow();
  });

  it("names the file of an approved assistant-created lesson without self-study-", async () => {
    const { home, library, lessonDir } = homeWithLesson("teacher");
    const lessonBytes = Buffer.from(JSON.stringify({ ...lesson("teacher"), bundle_id: "self-study-equilibres-chimiques" }));
    writeFileSync(join(lessonDir, "lesson.json"), lessonBytes);
    const digest = createHash("sha256").update(lessonBytes).digest("hex");
    writeFileSync(join(lessonDir, "approval.json"), JSON.stringify({
      schema: "studium-approval/1", bundle_sha256: digest, reviewer: "Élise Dumont", reviewed_at: "2026-12-01T09:15:30Z",
    }));
    const outbox = join(home, "outbox");
    mkdirSync(outbox);
    const lessonFile = join(outbox, "equilibres-chimiques.studium.zip");
    writeFileSync(lessonFile, "archive");
    writeFileSync(join(outbox, "self-study-equilibres-chimiques.studium.zip"), "older name");
    const { call } = await connected(library, ["2026-12-01T10:00:00.000Z"]);
    const result = await call();
    expect(result.body).toMatchObject({ status: "approved", lesson_file: realpathSync(lessonFile) });
    expect(result.body["instruction"]).toContain("equilibres-chimiques.studium.zip");
    expect(result.body["instruction"]).not.toContain("self-study-");
  });

  it("returns null for an absent packed file", async () => {
    const { library, lessonDir, lessonBytes } = homeWithLesson("teacher");
    const digest = createHash("sha256").update(lessonBytes).digest("hex");
    writeFileSync(join(lessonDir, "approval.json"), JSON.stringify({
      schema: "studium-approval/1", bundle_sha256: digest, reviewer: "Reviewer", reviewed_at: "2026-12-01T09:15:30Z",
    }));
    const { call } = await connected(library, ["2026-12-01T10:00:00.000Z"]);
    expect((await call()).body["lesson_file"]).toBeNull();
  });

  it("returns declined only for a valid result newer than its request", async () => {
    const { library } = homeWithLesson();
    const { call } = await connected(library, ["2026-12-01T10:00:00.000Z", "2026-12-01T10:02:00.000Z"]);
    expect((await call()).body["status"]).toBe("pending");
    writeFileSync(join(library, "_approvals", "equilibres-chimiques.result.json"), JSON.stringify({
      schema: APPROVAL_RESULT_SCHEMA,
      course_id: "equilibres-chimiques",
      outcome: "declined",
      decided_at: "2026-12-01T10:01:00.000Z",
    }));
    expect(await call()).toEqual({
      isError: false,
      body: {
        status: "declined",
        course_id: "equilibres-chimiques",
        decided_at: "2026-12-01T10:01:00.000Z",
        message_for_person: "The person declined this approval request in the Studium VS Code extension.",
      },
    });
  });

  it("reports a decline once: the next call asks the person again", async () => {
    const { library } = homeWithLesson();
    const { call } = await connected(library, ["2026-12-01T10:00:00.000Z", "2026-12-01T10:02:00.000Z", "2026-12-01T10:05:00.000Z"]);
    await call();
    const resultPath = join(library, "_approvals", "equilibres-chimiques.result.json");
    writeFileSync(resultPath, JSON.stringify({
      schema: APPROVAL_RESULT_SCHEMA, course_id: "equilibres-chimiques", outcome: "declined", decided_at: "2026-12-01T10:01:00.000Z",
    }));
    expect((await call()).body["status"]).toBe("declined");
    expect(() => readFileSync(resultPath)).toThrow();
    expect((await call()).body["status"]).toBe("pending");
    expect(JSON.parse(readFileSync(join(library, "_approvals", "equilibres-chimiques.request.json"), "utf8")).requested_at).toBe("2026-12-01T10:05:00.000Z");
  });

  it("writes a new request when the one on disk has expired", async () => {
    const { library } = homeWithLesson();
    const { call } = await connected(library, ["2026-12-01T10:00:00.000Z", "2026-12-01T11:30:00.000Z"]);
    await call();
    expect((await call()).body["status"]).toBe("pending");
    expect(JSON.parse(readFileSync(join(library, "_approvals", "equilibres-chimiques.request.json"), "utf8")).requested_at).toBe("2026-12-01T11:30:00.000Z");
  });

  it("never treats an approved result file alone as approval", async () => {
    const { library } = homeWithLesson();
    const { call } = await connected(library, ["2026-12-01T10:00:00.000Z", "2026-12-01T10:02:00.000Z"]);
    await call();
    writeFileSync(join(library, "_approvals", "equilibres-chimiques.result.json"), JSON.stringify({
      schema: APPROVAL_RESULT_SCHEMA,
      course_id: "equilibres-chimiques",
      outcome: "approved",
      decided_at: "2026-12-01T10:01:00.000Z",
    }));
    const result = await call();
    expect(result.body["status"]).toBe("pending");
    expect(result.body).not.toHaveProperty("reviewer");
  });

  it("never treats a stale approval record as approval", async () => {
    const { library, lessonDir } = homeWithLesson("teacher");
    writeFileSync(join(lessonDir, "approval.json"), JSON.stringify({
      schema: "studium-approval/1",
      bundle_sha256: "0".repeat(64),
      reviewer: "Élise Dumont",
      reviewed_at: "2026-12-01T09:15:30Z",
    }));
    const { call } = await connected(library, ["2026-12-01T10:00:00.000Z"]);
    const result = await call();
    expect(result.body["status"]).toBe("pending");
    expect(result.body).not.toHaveProperty("reviewer");
  });

  it("returns relayable codes for absent, outside and non-approvable lessons", async () => {
    const { library } = homeWithLesson();
    const missing = await connected(library, ["2026-12-01T10:00:00.000Z"]);
    expect(await missing.call("absent")).toMatchObject({
      isError: true, body: { code: "lesson_not_found", error: expect.stringMatching(/absent/) },
    });

    const outside = mkdtempSync(join(tmpdir(), "mcp-approval-outside-"));
    roots.push(outside);
    mkdirSync(join(outside, "escaped"));
    writeFileSync(join(outside, "escaped", "lesson.json"), JSON.stringify(lesson()));
    symlinkSync(join(outside, "escaped"), join(library, "outside"));
    expect(await missing.call("outside")).toMatchObject({
      isError: true, body: { code: "lesson_outside_library", error: expect.any(String) },
    });

    const broken = join(library, "broken");
    mkdirSync(broken);
    writeFileSync(join(broken, "lesson.json"), "{");
    expect(await missing.call("broken")).toMatchObject({
      isError: true, body: { code: "invalid_json", error: expect.any(String) },
    });
  });

  it("does not import the approval writer", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(join(here, "request-lesson-approval-tools.ts"), "utf8");
    expect(source).not.toMatch(/\bapproveLesson\b/);
    expect(source).not.toMatch(/from ["'][^"']*lesson-approval/);
  });
});
