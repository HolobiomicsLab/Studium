English · [Français](share-through-your-course-platform.fr.md)

# Share a lesson through your course platform

You can give students an approved lesson from your course page, in Moodle or in any platform that carries a file and a text. The platform holds one file and the instruction; the lesson plays on the student's own computer, and nothing is installed in the platform. For the complete beginner route, see [Try Studium on one of your Moodle courses](../tutorials/your-moodle-course.md).

## Before you start

- A lesson you have approved: see [Review and approve](review-and-approve.md). If your assistant drafted it, you can approve it and create its lesson file in VS Code, without a terminal.
- What each student needs: VS Code and the Studium extension. No AI account and no terminal: the pane plays the lesson without a model ([VS Code](../start/vscode.md)). A student without VS Code needs Node.js 20 or later and two commands in a terminal: see [Without VS Code](#without-vs-code).

## 1. Pack the lesson

Approve an assistant-drafted lesson with **Studium: Approve a Lesson for My Students…**. Studium writes `<STUDIUM_HOME>/outbox/<name>.studium.zip` (the lesson identifier, `self-study-<name>`, without `self-study-`) and offers **Show file** and **Copy instructions**. If the lesson was already approved, run **Studium: Create the Lesson File…** from the Command Palette or the lesson's context menu to write it again. No repository checkout, Python environment or terminal is needed.

When the assistant calls `request_lesson_approval`, that tool approves nothing: it opens the Studium window. Choose **Review the lesson**, then **Approve…**, and enter your name. Without VS Code open with the Studium extension, the request produces neither an approval nor a file.

For example, for the demonstration lesson « Discover Studium », **Copy instructions** gives:

```text
Lesson: Discover Studium
Validated by beta-testeur on 2026-11-27. Lesson fingerprint: 9174a99f695c.
Drafted with an AI assistant.

1. Install VS Code, then the Studium extension (https://marketplace.visualstudio.com/items?itemName=holobiomicslab.studium-vscode).
2. Download discover-studium-en.studium.zip from this course page.
3. In VS Code, open the Studium view, choose "Import a lesson file" and select the downloaded file.

In the Studium pane the lesson plays on your computer and your answers stay there. If you use an AI assistant with it, that assistant's provider receives what the assistant reads.
```

## 2. Put the file and the instruction in the course

1. In Moodle, open the course and switch on **Edit mode**, at the top right (**Mode d'édition** on a French Moodle).
2. In the section where students need the lesson, click the **+** at the bottom of the section, then **Activity or resource** (**Activité ou ressource**).
3. In the **Add an activity or resource** window, open the **Resources** tab, choose **File** (**Fichier**), then click **Add** (**Ajouter**), at the bottom right: choosing the tile is not enough.
4. Type a **Name** (**Nom**): Moodle does not fill it in, and it is the name students read on the course page.
5. Paste the copied instruction into **Description**, then tick **Display description on course page** (**Afficher la description sur la page de cours**). Without this box the instruction is saved, but neither you nor your students see it on the course page.
6. Under **Select files** (**Sélectionner des fichiers**), click the add icon, at the top left of the frame, then **Upload a file** (**Déposer un fichier**); choose the `.studium.zip` file and click **Upload this file** (**Déposer ce fichier**). Keep its file name.
7. Click **Save and return to course** (**Enregistrer et revenir au cours**). You should see, in the section, the name you gave, a ZIP badge and the instruction below it.

These gestures and labels were recorded on 3 December 2026 by an automated trial on a local Moodle 5.1.9 with its default theme, in French and in English. Moodle accepted the `.studium.zip` file there and kept its name; a student account saw the instruction and downloaded a file identical to the original. Your institution's Moodle may present these screens differently.

If Moodle refuses the upload, read the limit it shows. A site may set an upload-size limit below the lesson file's size or forbid its file type. This route has not been tried on a site that restricts file types. Ask IT for the upload-size limit and whether a `.studium.zip` file is allowed in a **File** resource; give them the file's name and size and the exact refusal. Ask them to raise the limit or allow that type before telling students to use it.

If your Moodle site has the Studium plugin, your assistant can do this step for you, hidden, and for the quiz too: see [Publish a lesson and its quiz to your Moodle course](publish-to-moodle.md). The rest of this page, the route that works on any platform, installs nothing in the platform.

Optionally, add a link that opens VS Code on the import dialog, as an HTML link in a Label or a Page:

```html
<a href="vscode://holobiomicslab.studium-vscode/import">Import the lesson in VS Code</a>
```

The link opens the dialog of the **Studium: Import a lesson…** command. It can never name or fetch a file: the student still downloads the file from the course page and selects it.

## 3. What the student does and sees

The student downloads the file, then runs **Studium: Import a lesson…** (also offered in the empty **Lessons** view, in the course picker, and on a right-click on a `.studium.zip` file). Studium checks the file, then asks for a confirmation that shows:

- the lesson's title and its number of steps;
- the approval the file records, with the reminder that it is a record, not a signature;
- the first 12 characters of the lesson fingerprint.

On confirmation the lesson is copied into the student's library and opens. The file is read on the computer; Studium makes no network call for it.

Before telling the class, view the course as a student or use a test student account. Check that the file and instruction are visible, that the file downloads, that **Studium: Import a lesson…** shows the expected title, approval and fingerprint, and that the lesson opens. This route has not been tried with a class.

## From the command line

This alternative needs the repository's Python environment, where `tools/experience_packet.py` runs (see [Installation](../start/installation.md)):

```bash
.venv/bin/python tools/experience_packet.py pack --bundle work/library/my-course/lesson.json --out .
```

`pack` writes `<bundle_id>.studium.zip`: `lesson.json`, `approval.json`, then the files under `assets/`, and nothing else (not `reviews/`, not `community/`, no hidden file such as `.DS_Store`). It refuses a lesson whose `approval.json` is missing, incomplete or does not match the exact `lesson.json`: approve again after any edit. It also refuses a file under `assets/` that a student's computer could not store (a name with `: * ? " < > |`, a Windows device name such as `NUL`, two names that differ only by case or accents), a symbolic link, more than 2000 files, a file over 50 MiB or more than 200 MiB in all; each refusal names the file. System files such as `Thumbs.db` are left out like hidden files. It refuses an existing output file unless you add `--force`. `--language en|fr` sets the language of the instruction, which defaults to the lesson's; `--json` prints the report as JSON.

It prints the file, the title, who approved and when, the first 12 characters of the lesson fingerprint, then the same instruction to paste. The instruction includes **Drafted with an AI assistant.** when the lesson's authoring record says an assistant drafted it.

## Or give a SCORM package

Instead of a file and a pasted instruction, `pack` can write one more file, a SCORM 1.2 package, that you add to the course as a single activity:

```bash
.venv/bin/python tools/experience_packet.py pack --bundle work/library/my-course/lesson.json --out . --scorm12
```

It writes `<bundle_id>.scorm12.zip` next to the `.studium.zip`, after the same checks and refusals (a refusal writes neither file). The package holds a manifest (`imsmanifest.xml`), a page (`index.html`), a small script (`studium-scorm.js`) and the `.studium.zip`, byte for byte. The page shows the lesson's title, who approved it and when, the fingerprint, the same instruction `pack` prints, a link to download the lesson file and the `vscode://` import link. It also says that the lesson runs on the student's computer and that the platform receives no answers and no grade. The lesson still plays in VS Code, as above; the package only replaces the two steps of step 2 with one activity.

**When to choose it.** When your platform can carry a SCORM package and you want the instruction and the file to travel as one activity, or you want the platform to show the activity as done once a student has opened it. When it cannot, or when a File resource and a pasted text suit you, keep the route above.

**What "completed" means, and what it does not.** When a student opens the page, the page tells the platform that the activity is completed, and nothing else: no grade, no time spent, no answers, and no student name or identifier is read. So "completed" means that the page was opened, not that the lesson was done. Do not use it as proof that a student worked through the lesson. If the page is opened outside a platform, it shows normally and reports nothing.

**Add it in Moodle.** In your course, turn editing on, choose **Add an activity or resource**, then **SCORM package**. Give it a name, upload the `.scorm12.zip` as the package file, and save. Set the completion rule you want in the activity's settings; remember that a student's page opening is what the platform will count.

**Size.** Moodle and other platforms limit the size of an uploaded file, often lower than the 200 MiB that `pack` allows, and a package holds the lesson file once more than the file alone. A lesson with many figures can be too big to upload: your administrator can raise the limit, or you can use the File route instead.

**In Moodle, a grade line appears whatever you set.** Moodle grades every SCORM activity. In our trial on Moodle 5.1.9 the package sent no grade, and yet with Moodle's default settings (grading method "Highest grade", maximum grade 100) the student read "Grade reported: 0%" on the activity page and the teacher's gradebook had a column showing 0.00. Setting **Maximum grade** to 0 still left a column showing 0.00, and Moodle then refused to hide that grade item. The grading method "Learning objects" gave 1 out of 1, counted in the course total. The form has no "no grade" choice. What did work: keep the default maximum grade, then hide the activity's grade item in **Gradebook setup**; the student's grade report no longer showed it and it left the course total, while the teacher still saw the column. The line on the activity page comes from the setting **Display attempt status**; we have not tried turning it off. For completion, the condition **Require status: Completed** without **Receive a grade** showed the activity as done once the student had opened it. So in Moodle, prefer the File route above or [the Studium plugin](publish-to-moodle.md), which show no grade at all; the SCORM package is for a platform that has neither.

**What was tried.** The package has automated tests (its content, its determinism, the escaping of the title, and the script with a fake platform). On 29 November 2026 it was tried on a disposable local Moodle 5.1.9, in English and in French: Moodle accepted the package as SCORM 1.2 (added through Moodle's own programming interface, then through the upload form of the activity), a student account opened it in Chromium, the page showed, the lesson file downloaded from the page with the bytes `pack` wrote, `studium-mcp import` accepted it, and Moodle stored for the attempt a start time, `cmi.core.lesson_status = completed` and a total time of zero, with no score, also when the browser was killed three seconds after opening. The same day it was tried on two more players. On SCORM Cloud (Rustici's online test service), both packages were imported as SCORM 1.2 with no warning; a first version of the script closed its session as soon as the page opened, and that player then closed the course window after about three seconds, so the script now closes the session when the page is left; with it the page stayed, the lesson file downloaded with identical bytes, and the service stored "completed" with no score. On a disposable local Chamilo 1.11.42, with both versions of the script: a teacher imported the package under **Learning paths** with no warning, the page showed, the file downloaded with identical bytes, the student saw a progress of 100% and no grade, and the teacher's reports showed 100% progress and "0%" as points. On a disposable local Open edX (Tutor 22, with the SCORM XBlock 19.0.5 added, since Open edX has no SCORM of its own), with the first version of the script only: Studio accepted the package with no warning, the page showed, the file downloaded with identical bytes, and the platform stored "completed"; the student read "(0/1 points) completed" under the activity and a course grade of 0%, because that XBlock is scored by default (turning **Scored** off was not tried), and the XBlock itself recorded the student's identifier and name next to the status, which the package neither reads nor sends. Not tried: Moodle's activity chooser, another version of these platforms, a real institution's site, Firefox or Safari, and Canvas, Brightspace or Blackboard, for which nothing is claimed. A platform may play a SCORM package in a frame that blocks a download; the page keeps the instruction readable in that case.

## Without VS Code

A student who does not use VS Code needs [Node.js](https://nodejs.org) 20 or later and a terminal. After downloading the file from the course page, two commands:

```bash
npx -y studium-mcp import ~/Downloads/my-course.studium.zip
npx -y studium-mcp play
```

`import` checks the file, writes nothing yet, and shows the same facts as the VS Code dialog: the lesson's title and its number of steps, the approval the file records (a record, not a signature, or that none is recorded, or that the lesson changed since its approval), the first 12 characters of the lesson fingerprint, how many files of the archive it will not copy, and the library folder it will write into. It then asks for a yes or no. Without a terminal it writes nothing unless you add `--yes`, and says so. A different lesson under the same identifier is replaced only with `--replace` and a second confirmation, which says what replacing does. `play` opens the lesson in the browser ([Play a lesson in your browser](../start/browser.md#play-a-lesson-from-a-course-page)). The options are in [Command-line tools](../reference/cli.md#studium-mcp-import).

## If the download will not import

- **The browser renamed the file** (`my-course.studium (1).zip`, after a second download): it imports the same. Studium offers the import on any `.zip` whose name contains `.studium`, and `studium-mcp import` takes the name you give it.
- **There is no file, only a folder**: the browser unpacked the zip. Safari does this with its default setting **Open "safe" files after downloading** (General settings). Untick it and download again, or use another browser. Studium imports a file, not a folder.

## Update a lesson

Approve again, pack again, and replace the file in the course. When a student imports the new file:

- the same lesson already in the library is opened; when the file carries an approval that matches the lesson, its approval record and figures are updated if they differ, and otherwise nothing is written;
- a different lesson under the same identifier (`bundle_id`) is replaced only after a second confirmation (in a terminal, with `--replace`). Progress is kept, because it is saved under the lesson's identifier, and so are the class contributions in the lesson's `community/` folder.

## In a classroom

Where the computers are prepared by an IT team, put the lessons in a shared folder and skip the import: see [Classroom workstations](../start/classroom-workstations.md). For what the institution is asked to provide, see [Studium for IT and data protection](../start/for-it-and-data-protection.md).

## What you will not see

No class view comes back by this route. A class report needs consented telemetry gathered in one place: see [Follow a class](follow-a-class.md).

## What the file contains

The whole `lesson.json`, answer keys included. Any student can open the file and read them, so this route is not for a graded test.

## What `approval.json` is and is not

It is a record of your approval, bound to the exact bytes of `lesson.json`. It is not a signature: anyone can write a file that claims an approval. What tells students where the file comes from is your course page. It covers `lesson.json` only: the figures under `assets/` are not part of the fingerprint.

## What the platform records

Moodle logs that a student viewed the resource. Studium sends it nothing, unless you connected Studium to the site: see [Connect Studium to your Moodle site](connect-a-moodle-site.md).

## Limits

- Tried: automated tests of the packer, the importer and `studium-mcp import`; `studium-mcp import` run in a terminal on macOS, with a temporary `STUDIUM_HOME`, on a file made by `pack`, until `studium-mcp play` listed the lesson; a scripted round trip from pack to install with identical fingerprint; on a disposable local Moodle 5.3.1 with default settings and a hand-made zip (not one made by `pack`): upload as a File resource by an editing teacher, download by a student with identical bytes, refusal without a session, a `vscode://` link kept in a Label and a Page. On 28 November 2026, by one person on macOS: a file made by `pack` was uploaded to a university's Moodle and downloaded twice with Brave, both downloads had the bytes of the original, and `studium-mcp import` accepted one of them; one import through the command palette and the file dialog in a real VS Code window, with the extension built from the development branch.
- Not tried: the SCORM package beyond a local Moodle 5.1.9, a local Chamilo 1.11.42, a local Open edX and SCORM Cloud (see [Or give a SCORM package](#or-give-a-scorm-package)); the right-click entry and the replacement of a lesson in a real VS Code window (drivers exercised them with a fake VS Code); a click on a `vscode://` link in a real browser; Safari; another Moodle version (the version of that university's site was not seen) or a site that restricts file types; an ENT or Teams; `studium-mcp import` on Windows or Linux; VS Code on Windows or Linux; a class.
