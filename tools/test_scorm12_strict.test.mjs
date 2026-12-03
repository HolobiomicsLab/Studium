// tools/test_scorm12_strict.test.mjs — node --test tools/test_scorm12_strict.test.mjs
//
// The real tools/scorm12/studium-scorm.js, run in a node:vm context against (1) a strict SCORM 1.2 API,
// the Scorm12API class of the scorm-again library (MIT, devDependency; it runs in plain Node, no DOM),
// wrapped by a recorder, and (2) our own wrapper that behaves like a player which closes the course window
// when LMSFinish succeeds (SCORM Cloud does). The hand-written fake of test_scorm12_script.test.mjs accepts
// anything, so it could not show either defect.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { fileURLToPath } from "node:url";
import { Scorm12API } from "scorm-again/scorm12";

const SOURCE = readFileSync(fileURLToPath(new URL("./scorm12/studium-scorm.js", import.meta.url)), "utf8");

/** A strict scorm-again API; every call is recorded with its arguments, result and LMSGetLastError. */
function strictApi() {
  const real = new Scorm12API({ logLevel: 5, autocommit: false });
  const calls = [];
  const events = [];
  const api = {};
  for (const name of ["LMSInitialize", "LMSFinish", "LMSGetValue", "LMSSetValue", "LMSCommit"]) {
    api[name] = (...args) => {
      const result = real[name](...args);
      const error = real.LMSGetLastError();
      calls.push({ method: name, args, result, error });
      events.push(name);
      return result;
    };
  }
  return { real, api, calls, events };
}

/** The player's window: closes the course as soon as LMSFinish is accepted, and notes when. */
function closingPlayer() {
  const strict = strictApi();
  const player = { ...strict, closed: false, events: strict.events };
  const finish = strict.api.LMSFinish;
  strict.api.LMSFinish = (...args) => {
    const result = finish(...args);
    if (result === "true") {
      player.closed = true;
      strict.events.push("window-closed");
    }
    return result;
  };
  return player;
}

/** Run `source` as the course page inside a player that holds window.API; leave(type) fires the browser's leave events. */
function openCourse(source = SOURCE) {
  const player = closingPlayer();
  const listeners = [];
  const win = { API: player.api, addEventListener: (type, fn) => listeners.push([type, fn]) };
  win.window = win;
  win.parent = win;
  runInNewContext(source, win);
  const leave = (type) => {
    for (const [name, fn] of listeners) if (name === type) fn({ type });
  };
  return Object.defineProperties({ calls: player.calls, events: player.events, real: player.real, leave }, {
    closed: { get: () => player.closed },
  });
}

const OPENING = [
  ["LMSInitialize", [""]],
  ["LMSSetValue", ["cmi.core.lesson_status", "completed"]],
  ["LMSCommit", [""]],
];

test("opening: the three calls are accepted by the strict API and only lesson_status is set", () => {
  const { calls, real } = openCourse();
  assert.deepEqual(calls.map((c) => [c.method, c.args]), OPENING);
  for (const call of calls) {
    assert.equal(call.result, "true", call.method);
    assert.equal(call.error, "0", call.method);
  }
  assert.equal(real.cmi.core.lesson_status, "completed");
  assert.equal(real.cmi.core.score.raw, "");
  assert.equal(real.cmi.suspend_data, "");
});

test("a player that closes on LMSFinish: the window stays open at opening and closes on leaving", () => {
  const course = openCourse();
  assert.equal(course.closed, false);
  assert.ok(!course.events.includes("window-closed"));
  course.leave("pagehide");
  assert.equal(course.closed, true);
  assert.deepEqual(course.events, ["LMSInitialize", "LMSSetValue", "LMSCommit", "LMSFinish", "window-closed"]);
});

test("regression guard: a script that finishes at opening is caught by the bench as a closed window", () => {
  const wrong = SOURCE.replace('api.LMSCommit("");', 'api.LMSCommit("");\n      api.LMSFinish("");');
  assert.notEqual(wrong, SOURCE, "the replacement must have happened");
  const course = openCourse(wrong);
  assert.equal(course.closed, true);
  assert.deepEqual(course.events.slice(0, 5), ["LMSInitialize", "LMSSetValue", "LMSCommit", "LMSFinish", "window-closed"]);
});

test("leaving: LMSFinish is accepted once, and no call is ever refused or leaves an error", () => {
  const course = openCourse();
  for (const type of ["beforeunload", "pagehide", "pagehide", "beforeunload"]) course.leave(type);
  const finishes = course.calls.filter((c) => c.method === "LMSFinish");
  assert.equal(finishes.length, 1);
  assert.equal(finishes[0].result, "true");
  assert.equal(finishes[0].error, "0");
  assert.deepEqual(course.calls.filter((c) => c.result === "false" || c.error !== "0"), []);
});

test("strictness sanity: the strict API refuses a set before initialise (301) and an invalid status (405)", () => {
  const { real } = strictApi();
  assert.equal(real.LMSSetValue("cmi.core.lesson_status", "completed"), "false");
  assert.equal(real.LMSGetLastError(), "301");
  assert.equal(real.LMSInitialize(""), "true");
  assert.equal(real.LMSSetValue("cmi.core.lesson_status", "done"), "false");
  assert.equal(real.LMSGetLastError(), "405");
  assert.equal(real.cmi.core.lesson_status, "not attempted");
  assert.equal(real.LMSFinish(""), "true");
  // A second finish is the double-finish the script must never make: this API reports 101 (not "false").
  real.LMSFinish("");
  assert.notEqual(real.LMSGetLastError(), "0");
});
