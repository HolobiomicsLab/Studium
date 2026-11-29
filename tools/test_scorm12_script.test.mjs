// tools/test_scorm12_script.test.mjs — node --test tools/test_scorm12_script.test.mjs
//
// INT-STUDIUM-068. The script of the SCORM 1.2 launcher package tells the platform one thing: the page
// was opened (cmi.core.lesson_status = completed). Run here in a bare vm context with a fake window, so
// no browser and no new dependency. Whatever the platform's API does, the page must not throw.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { fileURLToPath } from "node:url";

const PATH = fileURLToPath(new URL("./scorm12/studium-scorm.js", import.meta.url));
const SOURCE = readFileSync(PATH, "utf8");

function recorder(overrides = {}) {
  const calls = [];
  const api = {
    LMSInitialize: (...a) => (calls.push(["LMSInitialize", ...a]), "true"),
    LMSSetValue: (...a) => (calls.push(["LMSSetValue", ...a]), "true"),
    LMSGetValue: (...a) => (calls.push(["LMSGetValue", ...a]), ""),
    LMSCommit: (...a) => (calls.push(["LMSCommit", ...a]), "true"),
    LMSFinish: (...a) => (calls.push(["LMSFinish", ...a]), "true"),
    ...overrides,
  };
  return { api, calls };
}

/** A window that records its listeners; leave(win, type) fires them as the browser does on leaving. */
function listening(win) {
  win.listeners = [];
  win.addEventListener = (type, fn) => win.listeners.push([type, fn]);
  return win;
}

function leave(win, type) {
  for (const [name, fn] of win.listeners) if (name === type) fn({ type });
}

/** Run the script with `self` as window; returns nothing, throws if the script throws. */
function run(win) {
  win.window = win;
  runInNewContext(SOURCE, win);
}

test("on opening: initialise, set completed, commit, and no finish yet", () => {
  // A player that closes the course on LMSFinish (SCORM Cloud does) would close the page before the
  // student reads it: the session is ended when the page is left, not when it opens.
  const { api, calls } = recorder();
  const win = listening({ API: api });
  win.parent = win;
  run(win);
  assert.deepEqual(calls, [
    ["LMSInitialize", ""],
    ["LMSSetValue", "cmi.core.lesson_status", "completed"],
    ["LMSCommit", ""],
  ]);
});

test("on leaving the page: LMSFinish, once, whichever leave event the browser fires", () => {
  for (const events of [["pagehide"], ["beforeunload"], ["beforeunload", "pagehide"], ["pagehide", "pagehide"]]) {
    const { api, calls } = recorder();
    const win = listening({ API: api });
    win.parent = win;
    run(win);
    for (const type of events) leave(win, type);
    assert.deepEqual(calls.slice(3), [["LMSFinish", ""]], events.join("+"));
  }
});

test("a finish that throws on leaving does not throw, and a window that cannot listen still reports", () => {
  const { api } = recorder({
    LMSFinish: () => {
      throw new Error("platform error");
    },
  });
  const win = listening({ API: api });
  win.parent = win;
  run(win);
  leave(win, "pagehide");
  const second = recorder();
  const bare = { API: second.api };
  bare.parent = bare;
  run(bare);
  assert.equal(second.calls.length, 3);
});

test("the API is found by walking up the parents", () => {
  const { api, calls } = recorder();
  const top = { API: api };
  top.parent = top;
  const middle = { parent: top };
  const win = { parent: middle };
  run(win);
  assert.equal(calls.length, 3);
});

test("the API is found on the opener when no parent has it", () => {
  const { api, calls } = recorder();
  const opener = { API: api };
  opener.parent = opener;
  const win = { opener };
  win.parent = win;
  run(win);
  assert.equal(calls.length, 3);
});

test("the search is bounded: an API further up than the limit is not found, and a cycle ends", () => {
  const { api, calls } = recorder();
  let top = { API: api };
  top.parent = top;
  for (let i = 0; i < 40; i++) top = { parent: top };
  run({ parent: top });
  assert.deepEqual(calls, []);
  const a = {};
  const b = { parent: a };
  a.parent = b;
  run({ parent: a });
});

test("it never reads the student, a score, a time or suspend data", () => {
  const { api, calls } = recorder();
  const win = { API: api };
  win.parent = win;
  run(win);
  assert.deepEqual(calls.filter(([name]) => name === "LMSGetValue"), []);
  for (const call of calls) {
    assert.doesNotMatch(JSON.stringify(call), /student|score|session_time|total_time|suspend_data|location|exit/);
  }
  assert.doesNotMatch(SOURCE, /student_|score|session_time|suspend_data|https?:|fetch\(|XMLHttpRequest|localStorage|cookie/);
});

test("without an API the page reports nothing and does not throw", () => {
  run({});
  const win = {};
  win.parent = win;
  run(win);
});

test("an API that throws, or refuses to initialise, never breaks the page", () => {
  const boom = () => {
    throw new Error("platform error");
  };
  for (const overrides of [{ LMSInitialize: boom }, { LMSSetValue: boom }, { LMSCommit: boom }, { LMSFinish: boom }]) {
    const { api } = recorder(overrides);
    const win = listening({ API: api });
    win.parent = win;
    run(win);
  }
  const { api, calls } = recorder({ LMSInitialize: (...a) => (calls.push(["LMSInitialize", ...a]), "false") });
  const win = { API: api };
  win.parent = win;
  run(win);
  assert.deepEqual(calls, [["LMSInitialize", ""]]);
});

test("a window whose properties throw on access (another origin) is skipped, not fatal", () => {
  const hostile = new Proxy({}, {
    get() {
      throw new Error("blocked by the browser");
    },
  });
  run({ parent: hostile });
  run({ opener: hostile });
});

test("an API that is missing a method is ignored", () => {
  run({ API: { LMSInitialize: () => "true" }, parent: null });
});
