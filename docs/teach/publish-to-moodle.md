English · [Français](publish-to-moodle.fr.md)

# Publish a lesson and its quiz to your Moodle course

When your Moodle site has the Studium plugin, your assistant can put a lesson you approved into one of your courses, as a hidden file, and turn its quiz questions into a hidden Moodle quiz. You ask in the conversation, you see what will be published first, and showing the item to students stays your own gesture in Moodle.

The same conversation can now go from an assistant draft to that hidden resource without a terminal. Ask
the assistant to prepare the lesson for your students; it requests your approval in VS Code. After you
review, type your name and approve, Studium creates the lesson file and the assistant can preview its
publication. The request itself approves nothing.

This is optional. Without the plugin, hand the lesson file out yourself: see [Share a lesson through your course platform](share-through-your-course-platform.md).

## Before you start

- **The Studium plugin on the site.** It is a Moodle plugin, « the Studium plugin for Moodle (local_studium) », installed by the site's administrators. It is not published anywhere yet, so no site has it unless its administrators installed it themselves. What it does is in [The Studium plugin for Moodle: a page for IT](../start/moodle-plugin-for-it.md); send them that page.
- **A role that edits the course.** You must be an editing teacher of the course (or a manager). A student and a non-editing teacher are refused.
- **Studium connected through the plugin.** Connect the site as [Connect Studium to your Moodle site](connect-a-moodle-site.md#with-the-studium-plugin) describes. A connection made before the plugin was installed, or with `--mobile`, does not publish: connect again.
- **A lesson you approved and packed.** In VS Code, **Studium: Approve a Lesson for My Students…** approves an assistant draft and creates the `.studium.zip`; **Studium: Create the Lesson File…** writes it again later. The command-line `pack` route also remains available: see [Share a lesson through your course platform](share-through-your-course-platform.md#1-pack-the-lesson). The publishing tool checks the file itself: the approval must be recorded, complete and match the exact lesson in the file. A folder, a `lesson.json`, an unapproved or edited lesson and a lesson still marked self-study (authoring mode `self_study`, which is how Studium marks a lesson built for a learner and an assistant draft that no teacher has approved yet) are refused. The check reads that mark in the lesson, not its name or its identifier: a lesson in teacher mode and approved passes, even if its identifier starts with `self-study-`, as a lesson approved in VS Code and the Discover Studium lesson shipped with Studium do.

## Publish a lesson

Ask in your own words, for example:

- « Publish my approved lesson `thermodynamics.studium.zip` in my thermodynamics course, section 2. »
- « Which sections does my course have? » (the assistant reads them first, to find the section number)

The assistant works in two steps:

1. **Preview.** It checks the lesson file and your rights, and writes nothing, then tells you the lesson's title, who approved it, the review date, the first 12 characters of its fingerprint, the course and the section. If the lesson is already in the course, it says so. The preview does not check that the section exists: the real call does, before it uploads anything, and refuses with `section_not_found` if it does not.
2. **Publication, once you agree.** It uploads exactly the file it checked, as a **File** resource in the section, with the import instruction for students (the text `pack` prints) as the description, and gives you the link.

The item is **always created hidden**. There is no way to ask for it visible. Students see nothing until you show it in Moodle, from the item's own menu. Look at it first: open the link, check the file and the instruction.

An approval is a record, not a signature: what tells students where the file comes from is your course. The file holds the whole lesson, answer keys included, so this route is not for a graded test (see [What the file contains](share-through-your-course-platform.md#what-the-file-contains)).

## Replace a version

After you approve and pack a changed lesson, ask the assistant to replace the published file. It replaces the file of the item Studium made for this lesson in this course, and **hides the item again**, even if you had shown it: show it again once you have looked. If you ask to publish the lesson again without replacing, the tool refuses and names the item to replace. It never replaces an item that Studium did not publish, or one of another lesson.

## Publish the quiz

Ask for the quiz of the same lesson file: « Publish the quiz of this lesson in section 2. » The assistant previews first, then publishes once you agree. As for the lesson file, the preview does not check the section; the real call does, before anything is created.

- **What leaves.** Each quiz step with exactly one correct choice becomes one single-choice question: its title, its question, its choices (text and which is correct) and its feedback for a right and a wrong answer, as the lesson wrote them: Studium adds no text to a question and removes none. A question that speaks of Studium's own player (the Discover Studium lesson's first question, for example, explains the row of confidence numbers under the choices) reads the same in Moodle, where there is no such row: read the texts in the preview. The questions go into the quiz's own question bank. Unless you give a name, the quiz is named « &lt;lesson title&gt; — quiz » for an English lesson and « &lt;lesson title&gt; — test » for a French one. It is hidden.
- **What does not leave.** The hints stay in Studium. Every other kind of step is left out, and so is a quiz step with no single correct choice or with a text longer than the plugin takes, and any question beyond 100. The preview lists what is sent and what is left, each with its reason. A lesson with no usable quiz step is refused.
- **Moodle grades it, Studium receives nothing.** Answers and grades stay in Moodle, under Moodle's own rules; nothing comes back to Studium, and the class views of Studium do not see them.
- **A quiz of the same lesson already there.** The preview and the answer say so and name it. A second quiz is allowed, so the call still adds one: publish only if you want two.
- **A warning about the keys.** The lesson file holds the answers. When the lesson file of the same lesson is in the same course, the assistant warns you instead of refusing: students who download it can read the answers of the quiz. Tell your students, or keep the file out of that course, before you show the quiz.

## When it refuses

| What the assistant says | Meaning and what to do |
|---|---|
| `plugin_missing` | The site has no Studium plugin, or it was installed after you connected: connect again, or share the file by hand |
| `not_a_lesson_file`, `no_approval`, `stale_approval`, `incomplete_approval`, `self_study`, `too_large` | The file is not an approved, packed lesson: for an assistant draft, approve it in VS Code; otherwise approve again, then create the file again |
| `not_a_pack_file` | The file holds something other than what `pack` writes, so it may carry other data: pack the lesson again and publish that file |
| `writes_disabled` | The site's administrators switched « Allow Studium to add resources » off |
| `permission_denied` | You are not an editing teacher of that course; the message names what you lack |
| `not_accessible` | The site gave no information on that course for your account |
| `section_not_found` | There is no such section in the course. Studium checks it before it uploads anything |
| `already_published` | This lesson is already in the course: ask to replace the item the answer names |
| `not_studium_item` | The item to replace is not this lesson as Studium published it in this course |
| `no_quiz_scenes` | The lesson has no quiz step that Moodle can take |
| `invalid_question` | The plugin refused a question; nothing was created |

When a refusal comes, nothing was created in the course.

## What Moodle sees and keeps

Every call is a call of Moodle's web service for your account, logged by the site. The plugin adds the item to the course as you would, so Moodle records the creation of the course module. The details are in [the IT page](../start/moodle-plugin-for-it.md#what-moodle-logs).

## Limits

- The plugin is not published anywhere yet and is installed by hand.
- Earlier copies were tried on local Moodle 5.3.1 and 5.0.12 sites with invented accounts. The plugin's next version, not yet submitted, was installed from its ZIP through the admin interface on local Moodle 5.1.9 (PostgreSQL) and 5.3.1 (MariaDB), with developer debugging on, and its tests ran on Moodle 5.1 to 5.3 with PostgreSQL and MariaDB; Moodle 5.0 is no longer among the versions it supports. **Never on an institution's site**: ask the institution's IT first.
- One person tried the VS Code approval window on screen once, on macOS; this route has not been tried with
  a real class.
- It writes a file and a quiz, nothing else: no grade, no setting, no student data. It reads and writes only what your own Moodle rights allow.
- The assistant's own provider receives whatever the assistant reads, as with any source: see [Privacy and limits](../concepts/privacy-and-limits.md).
