English · [Français](review-and-approve.fr.md)

# Review and approve

Before a lesson reaches students, you read it and record your decision for the exact file you
read. Studium gives you four views to review with, then two ways to approve: the VS Code window or
the command line. Approval writes `approval.json`, bound to the bytes of `lesson.json`: change one
character and the approval no longer matches. This is rule 003 in practice: a human reviews before
any distribution.

To approve without a terminal, go straight to [Approve in VS Code, without a
terminal](#approve-in-vs-code-without-a-terminal). Review details and the command-line route remain below.

| View | Command or place | What it tells you |
|---|---|---|
| Draft check | `experience_packet.py check` | Scenes, concepts, quotes, licences, what no quote covers |
| Lesson review | `review_lesson` MCP tool, or the dashboard review page | Plan, who holds each answer key, TODOs, lint, approval status |
| Linter | `node tools/bundle_lint.mjs` | Errors and warnings on the lesson file |
| Provenance | MySTRA in the [Observatory](observatory.md) | Decisions, alternatives and evidence behind the plan |

## Read the draft check

`check` (see [author a lesson](author-a-lesson.md#3-check-the-draft-and-render-its-provenance))
prints the number of scenes per type, the concepts, the source links, cited and uncited passages,
the licence of each source and the plan's language.

| Line | Meaning | Your action |
|---|---|---|
| `ERROR` | A quote is not an exact substring of its passage, an identifier is unknown, or the draft claims approval or results | Fix the response and run `check` again (exit code 1) |
| `WARN` | `NC`, `ND` or unknown licence; a legacy `simulation` scene; a scene linked to no concept | Decide whether it is acceptable |
| `Not verifiable by quote:` | Scenes with `TODO review` notes or `evidence_override: "skip"` | Check these facts yourself |

A quotation is labelled `en` when it looks English in a plan written in another language; this is a
cheap review hint, not language detection. `--json` prints one machine-readable report, `--quiet`
only the output path.

## Review the lesson file

After `bundle` and filling the `TODO:` fields, ask your assistant to call `review_lesson` with the
course folder (`course_ref`). The server looks for it in its lessons folder (`BUNDLES_ROOT`), then
in the learner library (`<STUDIUM_HOME>/library`). It returns the scene plan, the key class of each
scene (author-keyed, production, externally grounded), remaining TODOs, the linter's verdict (the
linter runs inside the server), whether an approval record matches this exact file
(`approval.matches`) and `ready_for_approval`. `ready_for_approval` is true when the schema is valid,
no TODO remains and the linter reports no error: the file can be approved, which says nothing about
whether its content is right. It never returns answer keys, hints or reveals, not even quoted in a
finding: the same server may be talking to a learner. You read the keys in the file itself. To
check the schema alone from a terminal:

```bash
apps/lesson-mcp/node_modules/.bin/tsx tools/bundle_validate.ts work/library/my-course/lesson.json
```

`review_lesson` also returns an `inbox`: one item per scene, the scenes that block approval first,
then those that hold an answer key (`grading`), then plain text (`wording`), then those with a figure
or another asset (`media`). Each item says whether the scene is `new`, `changed` or `unchanged` since
the last review receipt in the course's `reviews/` folder, and which checks (schema, TODO, lint) it
passes. A scene that holds a key gets no fingerprint (`sha256`) in the response: a hash of its keys
would let a learner test guesses against it. The receipt on disk keeps every fingerprint.

Each item also carries a `preview`, what the item asks you to judge: the scene's `title`, its type
(`kind`) and `text`, the first 280 characters of what the learner reads (the question, prompt or
body). It is read from the learner's view of the scene, so it never holds a key, a hint, a feedback or
a reveal. In `review_lesson` the preview leaves a quiz's choices out: the correct choice's text is
treated as key material in that response, and the authored order (learners get a shuffled one) would
tell its position. The dashboard's review page shows the choices too. The preview is computed on
each read: the receipt and the fingerprints do not change.

The teacher dashboard shows the same status per lesson, read-only:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/screenshots/teacher-review-dark.png">
  <img src="../assets/screenshots/teacher-review-light.png" alt="Teacher dashboard review page for one lesson: status, scene types, concepts, references, key provenance and the approval command to run." width="720">
</picture>

| Status | Meaning |
|---|---|
| Draft | The file fails its schema or still contains a TODO |
| Checked | Valid schema and no TODO; not a full lint run, not a human approval |
| Approved | An `approval.json` record matches the SHA-256 of the current `lesson.json` |

Starting the dashboard is described in [follow a class](follow-a-class.md#the-teacher-dashboard).

The dashboard's review page shows the same inbox. Each line unfolds, on demand, what the learner sees:
the scene's text and, for a quiz, its choices in authored order, without saying which one is correct.
A grading line still says that the key is not on the page: open `lesson.json` to check it. The page
runs the same linter as `review_lesson`, so a scene with a lint error comes first, as blocking, with a
failed Lint check. When the linter cannot run, the page says so in one line and the Lint check is left
out of every line rather than shown as passed.

Correct and To fix are the teacher's per-item judgements. The dashboard carries them as
`--verdict ID=ok|to_fix` into the command, and the CLI writes them into the review receipt; an
unchanged item shows its previous verdict on the next review. A verdict attests that judgement, not
that the answer key was read: only `--opened` records a reading, and the dashboard never marks a
grading item opened because it does not show its key.

The approval panel has a field for your name. The two commands carry it, and the panel shows what
learners will read on every screen of the lesson, « Leçon validée par <name> » or "validated by
<name>" depending on the lesson's language. When the name is an e-mail address, the panel notes that
"This address will be shown to students as the validation name." Nothing is refused: the command
writes the name you typed.

What to look at, beyond the checks: whether each source-to-scene link says what the source says,
the proposed prerequisites, cognitive load, assessment criteria and representations. Try a hesitant
student, a partly right answer, an unavailable tool and a null result.

## Approve in VS Code, without a terminal

For a lesson your assistant drafted with `create_lesson`, ask it to "prepare this lesson for my students".
It calls `request_lesson_approval`, which only asks for your decision and approves nothing. With VS Code
open and the Studium extension running, a modal shows facts read from the lesson itself: its title, number
of steps, number of scenes that hold an answer key and lint warnings. The notice says that you alone check
the questions and expected answers, and that students will read "Lesson drafted with an AI assistant,
validated by <your name>".

**Review the lesson** is the first button and opens the lesson. It leaves the request pending, so you can
come back after reading it. **Approve…** asks for the name students will see; an e-mail address is allowed,
and the window says "This address will be shown to students as the validation name." Studium then records
the lesson as a teacher lesson, keeps that an AI assistant drafted it, writes `approval.json`, and creates
the lesson file in the outbox folder of your Studium home: `<name>.studium.zip`, the lesson's identifier
(`self-study-<name>`) without `self-study-`. It offers **Show file** and **Copy instructions**. The
instruction includes the assistant-drafted notice as well as your name.

You can open the same window yourself from the Command Palette, or by right-clicking a lesson in the
**Lessons** view, with **Studium: Approve a Lesson for My Students…**. For a lesson already approved, use
**Studium: Create the Lesson File…** to write the file again. If VS Code is not open with the extension,
an assistant request approves nothing. Cancelling writes nothing in the lesson folder.

Opening the review is strongly encouraged but not enforced. This route writes no review receipt, so
`review_lesson` will still mark every item as new after the next edit. Approval is a record, not a
signature, and the name is not authenticated. A self-study lesson a learner wrote for themself remains
non-approvable.

When the window refuses approval or lesson-file creation, use this short guide. It groups the stable
messages by the response they call for:

| When the message says | What you do |
|---|---|
| `lesson.json` cannot be read, is invalid, still has fields to complete or lint errors; the identifier is unusable; the reviewer name is empty; the lesson changed; or it is a learner-written self-study lesson | Correct or complete the lesson, or enter the reviewer name. If the lesson changed after the window opened, review it and try again. A learner-written self-study lesson cannot be approved for students. |
| The approval is missing, too large, stale or incomplete | Approve the lesson before creating its file; approve it again when the message says to. If `approval.json` is too large, no file was written. |
| `lesson.json`, an asset or the whole lesson is too large; there are too many files; an asset is a symbolic link, unreadable, non-portable or conflicts with another name; or the identifier cannot name the file | Correct the file, asset, name, count or size named by the message, then create the lesson file again. |
| Approval writing fails, `lesson.json` cannot be restored, or lesson-file writing fails | The previous lesson or file was kept. If `lesson.json` could not be restored, do not retry before checking the lesson folder. |

## Approve the exact file

This command-line route remains the route for a teacher lesson built from an evidence packet. It also packs
a lesson already approved in VS Code, but it does not convert or approve a self-study lesson itself.

```bash
.venv/bin/python tools/experience_packet.py approve \
  --bundle work/library/my-course/lesson.json --validated-by "Your Name" \
  --checklist sources=read keys=checked
```

`approve` refuses a lesson that still has a placeholder, a lesson with lint errors, and any
self-study lesson. It then sets `validated_by` and `validated_at` in `lesson.json`, rewrites the file
in a normalised form (keys sorted, standard indentation, so its SHA-256 changes once) and writes
`approval.json` next to it. It prints who approved and when, what learners will read as the
lesson's voice on every screen (`learners read on every screen: « Leçon validée par <NAME> » /
"validated by <NAME>"`, with the name as given), the SHA-256, the lint counts and a reminder that any
edit makes the approval stale, then the path of `approval.json` as its last line. When the name
contains `@`, a second line notes that it is an e-mail address learners will see, and suggests
`--validated-by "Prénom Nom"`; the approval goes through all the same.
Add `--lang fr` (or set `STUDIUM_LANG=fr`) to read this summary, and any refusal, in French; the
recorded files are the same either way, and the dashboard's French page adds `--lang fr` for you.
The record holds:

| Field | Content |
|---|---|
| `schema` | `studium-approval/1` |
| `bundle_sha256` | SHA-256 of the approved `lesson.json` bytes |
| `reviewer`, `reviewed_at` | The name you gave and the UTC time |
| `checklist` | Your optional `key=value` entries |
| `lint` | Error and warning counts at approval time |
| `tool` | The tool and its version |

Readers (the MCP server, the dashboard, the concept map page) treat a missing, malformed or foreign
record (another schema, no reviewer name) as no approval, and a record whose digest does not match as
stale (`review_lesson` then reports `approval.matches: false`). Learners read the three states:
« Leçon validée par <reviewer> » with the name from the record, a notice that the lesson changed
since its approval, or « Aucune approbation enregistrée pour cette leçon. » / "No approval is
recorded for this lesson." Any edit after approval, even whitespace, means
you review and approve again. Free-form `validated_by` text never grants the Approved status, and
approval does not send the lesson to anyone: distribution is a separate step
([teacher guide](teacher-guide.md#distribute-a-lesson)). To put an approved lesson in a course
page, see [Share a lesson through your course platform](share-through-your-course-platform.md).

`approve` also writes a review receipt, `reviews/<date>-<first 12 hex of the SHA-256>.json` next to
`lesson.json`: one item per scene with its fingerprint, its consequence (`grading`, `media`,
`wording`), whether you opened it, and any judgement supplied with `--verdict ID=ok|to_fix`. Name the scenes you read with `--opened ID[,ID...]` (an id that
is not a scene is refused before anything is written) and add `--note TEXT` if you wish; the summary
says `opened N of M items` and warns about each `grading` scene you did not open. Approving stays
possible unless an item is `to_fix` (then use a returned receipt), and the receipt keeps the fact. `review_lesson` compares the next version with this receipt to
mark scenes new, changed or unchanged. To send a lesson back instead, `receipt --decision returned
--reviewer NAME` writes the receipt alone, without `approval.json`.

Each decision also writes one telemetry event to `reviews/telemetry.jsonl`, in the same folder as
the receipts. It carries the decision, the number of items and how many you opened, and the time of
the receipt; it never carries your name: `learner_pseudonym` is the fixed role label `reviewer`, so
the usage report can count reviews without naming who reviewed. It never enters a learner's
telemetry stream.

## Optional: approve a plan before synthesis

If you generate scenes with a configured synthesis orchestrator rather than filling the skeleton,
[`tools/experience_approval.py`](../../tools/experience_approval.py) keeps the reviewed plan fixed
until synthesis:

```bash
.venv/bin/python tools/experience_approval.py import work/courses/my-course work/review
.venv/bin/python tools/experience_approval.py approve work/review --teacher "teacher-local:name"
.venv/bin/python tools/experience_approval.py verify work/review
.venv/bin/python tools/experience_approval.py synthesize work/review --orchestrator my_module:orchestrator
```

`approve` writes `plan-approval.json` with the hashes of the plan and its supporting files; any
semantic change makes it stale. `synthesize` refuses a missing or stale receipt, passes the approved
plan without calling the planner again, and records the result in `synthesis.json` (failures go to
`synthesis-attempts.jsonl`); a new approval archives the previous `synthesis.json` in
`synthesis-history/`. `attach-exploration WORKSPACE RECEIPT` adds a summary of a sealed
[exploration receipt](literature-and-evidence.md#keep-the-evidence-in-a-portable-receipt). The
generated lesson still needs your review and `experience_packet.py approve`.

## Limits

- The reviewer name is declared, not authenticated; the local folder is the authority and the
  digest detects changes.
- MySTRA presents provenance; it runs none of the code it describes and approves nothing.
- A model verdict or an ASTRA validation is not a pedagogical review.
- The VS Code window has automated coverage, and one person tried it on screen once, on macOS; neither
  approval route has been tried with a real class.
