English · [Français](teacher-guide.fr.md)

# Teacher guide

Studium helps you turn sources you trust into a lesson your students can play, with every
graded item tied to a passage you can check. You decide what is taught, what the sources
allow you to claim, and when a lesson reaches students. A lesson that passes every technical
check stays a draft until you approve it; that human decision before any distribution is the
project's rule 003.

If you teach on Moodle, start with [Try Studium on one of your Moodle courses](../tutorials/your-moodle-course.md).
The tutorial takes you from choosing course materials to sharing a lesson, without a terminal or a Moodle plugin.

## The journey at a glance

| Step | What you do | Result | Page |
|---|---|---|---|
| Prepare | Choose a question, an audience and the sources you may use | A pilot plan | [below](#prepare-the-activity) |
| Connect Moodle (optional) | Connect your site in VS Code to read the course materials you choose | Sources for your lesson | [Moodle tutorial](../tutorials/your-moodle-course.md) |
| Author | Ask your assistant to draft the lesson from your sources | A checked draft you can play | [Author a lesson](author-a-lesson.md) |
| Review | Read the plan, quotes, and answer keys, and check where they come from | Your corrections | [Review and approve](review-and-approve.md) |
| Approve | Record your decision in VS Code | A lesson file to share | [Approve in VS Code](review-and-approve.md#approve-in-vs-code-without-a-terminal) |
| Distribute | Give students the lesson file to import | The lesson in their library | [below](#distribute-a-lesson) |
| Follow a class | Read class-level aggregates, never a single student | A class report | [Follow a class](follow-a-class.md) |
| Moderate | Review what learners propose to add | Community items | [Learner contributions](learner-contributions.md) |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/screenshots/teacher-library-dark.png">
  <img src="../assets/screenshots/teacher-library-light.png" width="720" alt="The teacher dashboard library, in French: counts of courses, checked and approved lessons, then each lesson with its language, author, number of scenes and concepts, duration, badges for its key classes, a Checked status and a Review button.">
</picture>

<em>The teacher dashboard library: each lesson with who holds its answer keys and its review status.</em>

## Before you start

1. Follow [Start without a terminal](../start/easy-start.md) to install the Studium extension
   in VS Code. From the Command Palette, run **Studium: Connect an Assistant…** to set up a compatible
   assistant such as Codex or Claude Code. Copilot in VS Code connects through the extension. You
   use the assistant and account you already have.
2. To see the lesson from a student's point of view, try the **Discover Studium** demo or follow
   [Your first lesson](../tutorials/first-lesson.md) with a lesson you already have.

Ask your assistant to prepare its draft for your students. The assistant can request approval,
and you review the lesson in VS Code and enter your name to approve it. You can also open the
window yourself with **Studium: Approve a Lesson for My Students…** from the Command Palette or
a lesson's context menu. See [Approve in VS Code](review-and-approve.md#approve-in-vs-code-without-a-terminal)
for how the assistant's `request_lesson_approval` tool works.

## Prepare the activity

If your materials are on Moodle, connect before you ask your assistant to draft the lesson. The
[Moodle connection guide](connect-a-moodle-site.md) explains how to let your assistant read the
course documents you choose. On a site without the Studium plugin, the connection is read-only.

Start from a question that asks for more than a computed output, for example "Is a high
spectral similarity enough to identify a molecule?". Then separate:

- the concept to understand and the task to carry out;
- the expected observation and the limit to discuss;
- a new case to check transfer.

Decide the pilot: audience, prerequisites, duration, judgement question, what students may
explore, which materials are allowed and how results are returned. A framing prompt for your
assistant can look like this:

> Prepare a Studium draft for [audience], in [duration], on [question]. Use only the passages
> and materials in the packet. Separate the paper's results, hypotheses and synthetic data.
> Ask for a prediction before any run, a comparison and a transfer question. Flag missing
> evidence. Mark nothing as approved and invent no capsule result.

The [use cases](../tutorials/use-cases.md) show complete examples (spectral annotation,
diagnosing an analysis, robustness, photographs in archaeology). Ready-made interactive
starters are in [activity templates](activity-templates.md); figures, equations and media in
[media and visual support](media-and-visual-support.md).

### Advanced authoring from an evidence packet

After you have tried a first lesson, you can use the command-line evidence-packet workflow. Follow
the [installation from a checkout](../start/installation.md) and try the shipped example in
[From the literature to a reviewable draft](../tutorials/literature-to-course.md) before using your
own material. Your assistant can follow the `studium-teacher` instructions in [Skills](../start/skills.md).
The [assistant connection guide](../start/harnesses.md) covers other clients that connect through MCP,
the protocol Studium uses to offer its tools to an assistant.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/diagrams/teacher-journey-dark.svg">
  <img src="../assets/diagrams/teacher-journey-light.svg" alt="Teacher journey in seven steps: sources, evidence packet, sourced draft, check and lint, MySTRA review, human approval, class; below it, the learner-contribution loop: submission, dashboard review, decision, community bundle.">
</picture>

Command-line approval is the only route that writes a receipt of the items you opened and your verdict
on each graded item. To send a lesson back without approving it, record a returned receipt.
See [Approve the exact file](review-and-approve.md#approve-the-exact-file).

## Distribute a lesson

A lesson is a folder: `lesson.json`, its `assets/` and, once approved, `approval.json`. Keep the
three together and at the same revision. A lesson shipped as a `.zip` carries the record as its
member `approval.json` (the demo build scripts add it when it matches `lesson.json`); without it the
lesson reads "No approval is recorded for this lesson." Students place the folder in their Studium library
(by default `~/.studium/library/<course_id>/`, or the folder `BUNDLES_ROOT` names) and open it
from their assistant or from VS Code (see [VS Code](../start/vscode.md)). When a learner starts
the lesson, the session reports whether an approval record matches the exact file.

For a class:

- start with a few students and check the session on their machines (bundle access, display,
  language, behaviour when the model or the network is unavailable, export);
- give written instructions and a fallback if the assistant account or the internet fails;
- the VS Code package makes the lesson pane easy to install and can record your approval and create the
  lesson file, but it does not distribute the file for you.

To give students the lesson from your course page, in Moodle or any platform that carries a file and a
text, pack it into one `.studium.zip` file that students import in VS Code: see
[Share a lesson through your course platform](share-through-your-course-platform.md). If the site
has the optional Studium plugin, your assistant can also add the approved lesson and its quiz as
hidden items. See [Publish a lesson and its quiz to your Moodle course](publish-to-moodle.md).

## Run an experiment session

When a lesson lets students explore with their assistant, set a concrete scope: data, commands,
dependencies, web access, interactive controls and duration. Redisplaying the approved materials
can stay inside the activity; a new claim, exercise or scene generated beyond that scope is a
draft you review before use. Studium does not yet enforce that boundary for you.

Ask students for their prediction, the differences they observed, one limit and a transfer test.
An agent's output is not evidence that the student understood. The
[agentic experiment tutorial](../tutorials/agentic-experiment.md) gives a full run, and
[literature and evidence](literature-and-evidence.md) explains the portable exploration receipt.

## What students can share with you

A student may choose to export a [learner report](../learn/learner-report.md) of their recorded
actions, and keeps a private [experiment journal](../learn/experiment-journal.md). Discuss with
them what will be shared and how you will read it: an incomplete trace does not measure autonomy.
The default report excludes personal text and gives no access to the full journal or the
assistant's history. See [privacy and limits](../concepts/privacy-and-limits.md).

The [interaction report](follow-a-class.md#how-the-interface-was-used) shows how a consenting class used
the interface. To lay those class figures over the lesson's concepts, use `tools/concept_map_report.py`
and the [concept map's teacher viewpoint](../learn/concept-map.md#the-teacher-viewpoint-and-class-figures).

## Limits

- Technical checks (schema, exact quotes, lint) are not a pedagogical review; an exact quote can
  still be misread.
- The approval record names the reviewer you type; Studium does not authenticate it.
- The VS Code approval window has automated coverage, and one person tried it on screen once, on macOS;
  this route has not been tried with a real class.
- The dashboard, Observatory and analytics services are local tools without login; do not expose
  them on the internet.
