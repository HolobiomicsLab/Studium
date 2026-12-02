English · [Français](cli.fr.md)

# Command-line tools

These commands prepare, check and approve lessons, report on a class and run the Python test suites
without any assistant or editor. Run them from the repository root, after the installation in
[Installation](../start/installation.md) (`pnpm install` and a `.venv` with `requirements.txt`).

| Command | What it does |
|---|---|
| [`experience_packet.py`](#experience_packetpy) | Sources to passages, packet, checked draft, lesson skeleton, teacher approval. |
| [`bundle_lint.mjs`](#bundle_lintmjs) | Teaching-material lint of one or more `lesson.json`. |
| [`bundle_validate.ts`](#bundle_validatets) | Schema validation of `lesson.json` files. |
| [`class_report.py`](#class_reportpy) | Aggregated class report from consented telemetry. |
| [`interaction_report.py`](#interaction_reportpy) | Aggregated usage report of the two-lane interface from consented telemetry. |
| [`pytest_all.py`](#pytest_allpy) | Every Python test suite, one process each. |
| [`studium-mcp import`](#studium-mcp-import) | Put a lesson file from a course page into your library, without VS Code. |
| [`studium-mcp moodle`](#studium-mcp-moodle) | Connect Studium to your own Moodle account so your assistant can read your courses and, with the Studium plugin on the site, publish a lesson. |

## experience_packet.py

[tools/experience_packet.py](../../tools/experience_packet.py) turns references a learner or teacher
chose into a lesson, offline and without a model. The usual order is
`passages`, `prepare`, `check`, `bundle`, then `approve` for a teacher's lesson.

```bash
.venv/bin/python tools/experience_packet.py passages --text notes.txt --title "Chapter 1" --out work/passages.json
.venv/bin/python tools/experience_packet.py prepare --passages work/passages.json --title "Chapter 1" --out work/packet
# an author (person or assistant) writes work/author-response.json from the packet
.venv/bin/python tools/experience_packet.py check --packet work/packet --response work/author-response.json --out work/courses/chapter-1
.venv/bin/python tools/experience_packet.py bundle --course work/courses/chapter-1 --out work/bundles/chapter-1/lesson.json
.venv/bin/python tools/experience_packet.py approve --bundle work/bundles/chapter-1/lesson.json --validated-by "A. Teacher"
```

| Subcommand | Required | Options |
|---|---|---|
| `passages` | one of `--url URL`, `--html FILE`, `--pdf FILE`, `--text FILE`; `--out FILE`; `--title T` | `--license ID` (default `unknown`, reported as a WARN by `check`), `--min-chars N` (default 200), `--max-chars N` (default 1200), `--force` |
| `prepare` | `--passages`, `--out`, `--title` | `--target`, `--capsule`, `--task-id`, `--self-study` (automatic for passages from `passages`) |
| `check` | `--packet`, `--response`, `--out` | `--force`; `--quiet` (print only the output path) or `--json` (one machine-readable report) |
| `bundle` | `--course`, `--out` | `--validated-by`, `--force`, `--no-default-rules`, `--self-study`, `--note TEXT` (needs `--self-study`) |
| `approve` | `--bundle LESSON_JSON`, `--validated-by NAME` | `--checklist KEY=VALUE ...`, `--verdict ID=ok\|to_fix[,ID=...]` (repeatable), `--opened ID[,ID...]` (repeatable), `--note TEXT`, `--lang {en,fr}` |
| `receipt` | `--bundle LESSON_JSON`, `--reviewer NAME`, `--decision returned` | `--verdict ID=ok\|to_fix[,ID=...]` (repeatable), `--opened ID[,ID...]` (repeatable), `--note TEXT`, `--lang {en,fr}` |
| `pack` | `--bundle LESSON_JSON` | `--out DIR_OR_FILE`, `--language {en,fr}`, `--force`, `--scorm12`, `--json` |

What to expect:

- `passages` fetches a URL once; a PDF needs a text layer.
- `check` refuses a quote that is not an exact substring of its passage: fix the draft, never the
  evidence. Its findings carry a level, a code and, when relevant, the scene and the quote.
- `bundle` writes a skeleton and prints the number of placeholders left (`TODO:` texts to fill).
  `--self-study` records `metadata.authoring` and, without `--validated-by`, marks the lesson
  "SELF-STUDY — not teacher-validated".
- `approve` refuses a self-study bundle, a remaining placeholder or a lint error. It sets
  `validated_by` and `validated_at`, normalises the file and writes `approval.json` next to the
  bundle, bound to the SHA-256 of its final bytes. It prints a summary (reviewer and time, the voice
  learners will read on every screen, `learners read on every screen: « Leçon validée par <NAME> » /
  "validated by <NAME>"`, SHA-256, lint counts, the stale-approval reminder), then the path of
  `approval.json` as its last line. A name containing `@` adds `note: this is an e-mail address;
  learners will see it — prefer a name (--validated-by "Prénom Nom")`; it is not refused.
  It also writes the review receipt `reviews/<date>-<sha>.json` next to the bundle (one item per
  scene: fingerprint, consequence, opened or not, and an optional per-item verdict; `--opened` names
  the scenes read and `--verdict ID=ok|to_fix` records the teacher's judgement. An unknown id or
  verdict value is refused before any write. `approve` also refuses a `to_fix` verdict: use
  `receipt --decision returned` instead. When verdicts are present, the summary counts those marked
  `ok` and `to_fix`. It warns about `grading` scenes not opened. A receipt is never
  overwritten: the same bytes decided twice the same day are refused. Each receipt also appends one
  `review_receipt` event to `reviews/telemetry.jsonl`, beside it, under the role label `reviewer`.
- `receipt --decision returned` is for a teacher who sends a lesson back (the teacher dashboard
  composes it): it writes only the receipt, bound to the current bytes, with no `approval.json` and
  no rewrite. `--decision approved` is refused: use `approve`.
- `pack` writes one file from an approved lesson: `<bundle_id>.studium.zip` (`<name>.studium.zip` for a lesson the assistant created and a teacher approved in VS Code, whose identifier is `self-study-<name>`), see [Share a lesson through your course platform](../teach/share-through-your-course-platform.md). `--scorm12` also writes `<bundle_id>.scorm12.zip` next to it, a SCORM 1.2 package (a manifest, a page, a small script and the `.studium.zip` byte for byte) to add to a course platform as one activity; a refusal writes neither file, and `--json` then gives the package path as `scorm12`. The package tells the platform only that its page was opened ("completed"): no grade, no time, no answers, no student name. See [Or give a SCORM package](../teach/share-through-your-course-platform.md#or-give-a-scorm-package).
- `--lang` sets the language of what `approve` and `receipt` print: the summary lines above and
  their refusals. Without it, `STUDIUM_LANG` decides when it is `fr` or `en`, else the prefix of
  `LC_ALL` or `LANG` (`fr_…` is French), else English. With `--lang fr`, `approve` starts with
  `Approuvée par <NAME> le <TIME>` and a refusal with `erreur :`; the lines quoted above are the
  English ones. The recorded files (`lesson.json`, `approval.json`, the receipt) are the same bytes
  in either language. The teacher dashboard adds `--lang fr` to the commands it composes on its
  French page. `passages`, `prepare`, `check` and `bundle` print English only.

Exit status: `0` success, `1` findings that block (or an unmatched quote), `2` a usage or packet
error. With `--json`, `check` prints `{ok, findings, output, summary}`.

The tutorials [Self-study from references](../tutorials/self-study-from-references.md) and
[From literature to a course](../tutorials/literature-to-course.md) walk through a full run.

## bundle_lint.mjs

[tools/bundle_lint.mjs](../../tools/bundle_lint.mjs) checks what the schema cannot: one correct
choice per quiz, unfilled `TODO` placeholders, known render-asset kinds and graph relations, and who
holds the answer key in a self-study lesson. It needs only Node.

```bash
node tools/bundle_lint.mjs                              # every lesson.json under fixtures/
node tools/bundle_lint.mjs --root path/to/bundles       # every lesson.json up to two levels deep
node tools/bundle_lint.mjs path/to/lesson.json          # given files
bash tools/bundle_lint.test.sh                          # the linter's own contract tests
```

Each finding is one line: `LEVEL  file  code  message`, with `LEVEL` one of `ERROR`, `WARN`,
`INFO`. Exit status `1` when there is at least one `ERROR`, `0` otherwise.

## bundle_validate.ts

[tools/bundle_validate.ts](../../tools/bundle_validate.ts) parses each file with the
[lesson bundle schema](lesson-bundle.md). It is TypeScript, so it runs through the workspace's tsx.

```bash
node_modules/.pnpm/node_modules/.bin/tsx tools/bundle_validate.ts path/to/lesson.json [...]
```

It prints `OK <file>: N scenes` or `FAIL <file>: <issues>` and exits `1` if any file fails.

## class_report.py

[tools/class_report.py](../../tools/class_report.py) gives a teacher class-level figures from
consented telemetry: concepts to re-teach, where hints and miscalibration cluster, completion. It
never prints a per-learner row or a pseudonym.

```bash
.venv/bin/python tools/class_report.py <run_or_collector_dir> [--min-learners 5] [--out DIR] [--bundle lesson.json]
```

| Option | Meaning |
|---|---|
| `run_dir` | Folder of per-learner telemetry streams (`telemetry.jsonl`). |
| `--min-learners` | Floor over distinct learners (default 5), applied to each figure over the learners it is computed from: figures over fewer learners are withheld. |
| `--out DIR` | Also write `class_report.md` and `class_report.json`. |
| `--bundle` | The lesson (a `lesson.json`, a lesson folder or a bundle `.zip`), when the telemetry folder holds none (durable MCP layout). Without it the concept rows are named by scene id, and a line on stderr says so. |

It follows the rules of the MCP tool: accuracy counts only answers a key or a judge graded (a keyword
score is an attempt), calibration uses only the answers learners rated (`null` when none is), and a
missing time is not counted as zero. In the Markdown, "withheld (fewer than k)" marks a figure below
the floor and "not measured" one nobody contributed to; each concept row of the JSON carries
`n_measured` and `withheld_figures`, the names of the figures the floor held back.

The floor restrains singling out; it is not an anonymity guarantee, since a teacher knows the class.
The MCP tool `class_report` offers the same report with a floor that cannot be lowered (see
[Follow a class](../teach/follow-a-class.md)).

## interaction_report.py

[tools/interaction_report.py](../../tools/interaction_report.py) reports how a class used the
two-lane interface, from the interaction events of consented telemetry: the share of acts settled
without a model, the delay of verdicts (95th percentile), prompt outcomes per kind (a kind with 30
outcomes or more and under 20 % accepted is flagged), help used per rung and per scene, contests,
resumes and scenes shown twice after them, and review receipts. It does not measure learning
(that is `class_report.py`).

```bash
.venv/bin/python tools/interaction_report.py <run_dir> [--min-learners 5] [--out DIR] [--json]
.venv/bin/python tools/interaction_report.py <telemetry.jsonl> --single-stream
```

It reads every `telemetry.jsonl` under the folder, refuses a stream with no `consent_granted` event
(counted in `refused_streams`), and withholds the whole report under the floor of five distinct
learners, as well as each figure, prompt kind and scene computed over fewer. `--min-learners` can
raise the floor, not lower it. `--out DIR` writes `interaction_report.md` and
`interaction_report.json`. `--single-stream` reads one file without a floor and is meant for the
synthetic learners of the benches only; the report then says its figures are one learner's.

## pytest_all.py

[tools/pytest_all.py](../../tools/pytest_all.py) runs every Python test suite of the repository,
one pytest process per suite, and fails when a test file is reached by no suite.

```bash
.venv/bin/python tools/pytest_all.py              # all suites
.venv/bin/python tools/pytest_all.py -- -x -q     # extra arguments go to each pytest run
```

It ends with `N suites, M failing` and exits `1` when a suite fails or a test file is uncovered.
`--root DIR` points it at another checkout. The other test commands are in
[Testing](../develop/testing.md).

## studium-mcp import

The only command on this page that is not run from the repository: `studium-mcp` comes from npm and needs only Node.js 20 or later. `import` puts a lesson file a teacher packed (`<bundle_id>.studium.zip`, see [Share a lesson through your course platform](../teach/share-through-your-course-platform.md)) into your library, and `play` then plays it ([Play a lesson in your browser](../start/browser.md#play-a-lesson-from-a-course-page)).

```bash
npx -y studium-mcp import <file> [--yes] [--replace]
npx -y studium-mcp import --help
```

| Option | Effect |
|---|---|
| `file` | the lesson file you downloaded |
| `--yes` | do not ask: import after showing what the file holds; needed when standard input is not a terminal |
| `--replace` | replace a different lesson that has the same identifier (`bundle_id`) in your library |

What to expect:

- The file is checked first and nothing is written. The command prints the title, the number of steps, the approval the file records (a record, not a signature; or that none is recorded; or that the lesson changed since its approval), the first 12 characters of the lesson fingerprint, the number of files of the archive it ignores when there are some, and the library folder it will write into. It then asks `[y/N]`.
- Without a terminal on standard input and without `--yes`, it writes nothing and says so.
- The outcome is one line: installed, already in your library (nothing changed), or refreshed (the approval record or figures were updated), then `To play it: studium-mcp play`.
- On a conflict it says what replacing does: the old version's files are removed, your progress is kept because it is saved under the lesson's identifier, and the class contributions in `community/` are kept when the folder has them. It writes nothing unless you give `--replace`, then asks again unless you give `--yes`.
- Each refusal of the file is one line that says what to do. The command prints English only, as `play` does. The file is read on your computer; no network call is made.
- The library is `<STUDIUM_HOME>/library` (`~/.studium/library` by default), the folder `play` reads: see [Configuration](configuration.md).

Exit status: `0` imported or already there, `1` nothing was imported (refused, declined, or no one to ask), `2` a usage error.

## studium-mcp moodle

Connects Studium to your own Moodle account so your assistant can read your courses. Without the Studium plugin on the site it only reads; with it, your assistant can also publish a lesson and its quiz into your courses, hidden ([Publish a lesson and its quiz to your Moodle course](../teach/publish-to-moodle.md)). Like `import`, it needs only Node.js 20 or later. The whole path, with what Moodle sees and how to revoke the key, is in [Connect Studium to your Moodle site](../teach/connect-a-moodle-site.md).

```bash
npx -y studium-mcp moodle connect <site> [--no-browser] [--mobile]   # needs a terminal; --no-browser prints the address to open
npx -y studium-mcp moodle status [<site>] [--check]       # --check asks each site whether the key still works
npx -y studium-mcp moodle disconnect <site>               # deletes Studium's copy of the key; on a plugin connection, revokes that key at Moodle first
```

`<site>` is `https://…`, or `http://` for `127.0.0.1` only. On a site that has the Studium plugin, `connect` opens the plugin's page in your browser, shows a code to check against the one on the page, and waits up to ten minutes for your confirmation: nothing is pasted and the key is in no address. `--mobile` uses Moodle's mobile sign-in instead (read only), even on such a site; without the plugin that is the only route, and it asks you to paste a link at a hidden prompt. Both need a terminal: `connect` refuses without one. The key is saved in `<STUDIUM_HOME>/moodle/` (readable by you only), never printed, and valid 12 weeks by default. Through the mobile sign-in it is the same one as your Moodle app's, and only Moodle can revoke it; through the plugin it is a key of the plugin's own service, and `disconnect` revokes it at Moodle, that key only. `status` shows the route of a site that uses the plugin. The command prints English only and calls no site but the one you name. Exit status: `0` done, `1` nothing done or a `--check` failed, `2` a usage error.
