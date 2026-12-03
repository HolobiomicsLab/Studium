English · [Français](your-moodle-course.fr.md)

# Try Studium on one of your Moodle courses

This page takes you from an existing Moodle course to one lesson your students can download and import. You
work in VS Code and Moodle; you do not need a terminal, a repository checkout or the unpublished Studium plugin.

Studium is a research prototype: make this first try on a course where nothing is at stake, and review the
lesson before any student sees it.

## What you get

Your assistant reads only the course items you choose and drafts a lesson. You review and approve it in
VS Code, which creates one `.studium.zip` file and an instruction for students. You add both to Moodle by
hand as a File resource. Students play the lesson on their own computers; their answers in the Studium
pane stay there.

## What you need

- A Moodle course in which you are a teacher, preferably a non-sensitive course for this first try.
- [VS Code and the Studium extension](../start/easy-start.md).
- An assistant that runs on your computer and can connect to Studium. An assistant that exists only in a
  web browser, such as ChatGPT, Copilot chat or Le Chat on the web, cannot start the local Studium server.
- A test student account, or another way your institution provides to check the course as a student.

## What leaves your computer, and to whom

Choose a course with no personal data, unpublished results or exam subject. Moodle receives read-only web service
calls made with your account and logs them. Your assistant's provider receives what the assistant reads: your course
list, about 200 characters of every section summary when it lists a course, a whole section summary when requested,
and the documents you select. A hidden item is hidden from students, not from a teacher's account, the assistant or its provider.

Without the Moodle plugin, Studium writes nothing to Moodle. The mobile connection key stays on your
computer, but it is the same key used by your Moodle phone app; resetting it signs that app out. Read the
full [privacy and limits](../concepts/privacy-and-limits.md) page before a class pilot.

## Ask your IT or data-protection contact first

Replace the bracketed text, then send this message before connecting:

> I would like to try Studium with one course on our Moodle. It will connect my own account read-only
> through the mobile web service that Moodle already provides for its app, and presents itself under the
> `moodlemobile://` address scheme. The assistant provider, [provider name], will receive the course
> listings, section summaries and the documents I choose to read, including any hidden item I explicitly
> select. Moodle logs the calls as web service calls. Without the Studium plugin, the connection uses the
> same key as my Moodle app. Is this permitted for [course name], and are there local instructions I
> should follow?

## Do the task

### 1. Install Studium in VS Code

Install VS Code, then the Studium extension as shown in [Start without a terminal](../start/easy-start.md).
You should see a **Studium** icon and the **Lessons** view. Do not clone a repository or install Python.

### 2. Connect an assistant

You need an AI assistant that runs on your computer, with the account you already have. This table says what
was tried with each; it is not a ranking. Only Claude Code was also tried on a Moodle course.

| Assistant | What was tried | Instructions |
|---|---|---|
| Copilot in VS Code | The extension gives Copilot its server; automated tests check this against an imitation of VS Code, but the route was not tried in a real Copilot session. GitHub says verified teachers may be eligible for free Copilot Pro. | [Copilot](../start/copilot.md) |
| Mistral Vibe | On 26 November 2026, on macOS, from the command line and in the Vibe extension for VS Code: Vibe built a lesson from a file of notes. | [Mistral Vibe](../start/vibe.md) |
| Claude Code | On 26 and 27 November 2026, on macOS: the server connected and one conversation started the demonstration lesson. On 29 November 2026 it read a course on two university Moodle sites and built a lesson from it. | [Claude Code](../start/claude-code.md) |
| Codex, by OpenAI | On 26 and 27 November 2026, on macOS, from the command line: a lesson built from a file of notes. The Codex app and Codex in VS Code were not tried. | [Codex](../start/codex.md) |

Cursor, OpenCode and Claude Desktop connect the same way: see [Connect your assistant](../start/harnesses.md).

With Copilot there is nothing to do: the extension supplies the server. For the others, open the Command
Palette of VS Code (`Cmd+Shift+P` or `Ctrl+Shift+P`), run **Studium: Connect an Assistant…**, tick your
assistant, confirm, then restart it as its page explains. Then check as
[Start without a terminal](../start/easy-start.md#check-that-it-works) describes.

### 3. Connect your Moodle site

Open one of your course pages. From an address such as
`https://moodle.example.edu/2026/course/view.php?id=42`, keep only
`https://moodle.example.edu/2026`. In the Command Palette, run
**Studium: Connect a Moodle site…** and enter that root address.

Your browser opens Moodle. Sign in if Moodle asks you to. Moodle then shows an almost empty page carrying
the link **Click here if the app does not open automatically.** On a French Moodle the link reads
**Cliquez ici si l'app ne s'ouvre pas automatiquement.** In our trial a green banner, "Your registration has
been confirmed", sat above the link: it does not matter.

Do not click the link. Right-click it, copy the link address, then paste it into the VS Code box, which
hides it. Never paste it into the conversation with the assistant.

If Moodle shows a red box instead, "Plugin not enabled or configured.", it is not a refusal: on this site
the page gives the link only right after a sign-in. If you are signed in to Moodle in this browser, sign
out (menu at the top right, **Log out**). Then choose **Log in** at the top right and sign in: Moodle comes
back to the page, this time with the link. On such a site the VS Code box says so too.

The success notification starts **“Studium is connected to [site] as [person]”** and says that the
assistant can list and read courses but cannot change Moodle. For more detail, see
[Connect Studium to your Moodle site](../teach/connect-a-moodle-site.md).

### 4. Check the connection

Ask your assistant:

> Check my Moodle connection and tell me which site I am connected to and under which name. Do not ask me for
> an address, a password or a key.

It should give you the address of your site and your name, and say that the connection works. If several
sites appear, tell it which one to use.

### 5. Choose a small first set of sources

Start with one visible Moodle Page or one short text file, on a single learning objective. Ask the assistant
to list the course and its contents, then name the item you chose. If it says an item is hidden, your
students do not see it: leave it out, unless you really want to use it and may send it to the assistant's
provider.

### 6. Ask for the lesson

Copy and adapt this prompt:

> From my Moodle course “[course name]”, use only “[visible Page or text file]” to prepare a Studium lesson
> for my students about [learning objective], in English. Tell me what you read and anything you skipped.
> Show me the proposed outline before creating it, then ask me to review it in VS Code.

The assistant should name the selected source, show an outline, create the draft and ask the Studium
extension to open the approval window. It must not publish anything to Moodle.

### 7. Review and approve in VS Code

Play the lesson in the Studium pane and have the assistant correct what needs it. When it suits you, tell the
assistant: "Prepare this lesson for my students." A window opens in VS Code; the assistant cannot approve for
you.

1. Choose **Review the lesson** and review it: you are the only person checking its questions and expected
   answers.
2. Open the window again with the command **Studium: Approve a Lesson for My Students…**, choose
   **Approve…**, then type the name your students will read.
3. You should see **Studium: `<name>.studium.zip` is ready.** Choose **Show file**, then
   **Copy instructions**.

The file is in the outbox folder of your Studium home. The instruction tells your students who validated the
lesson and that an AI assistant drafted it. The detail is in
[Review and approve](../teach/review-and-approve.md#approve-in-vs-code-without-a-terminal).

### 8. Add the file and instruction to Moodle

Studium uploads nothing to Moodle: you do it, in your course.

1. Switch on **Edit mode**, at the top right of the course page.
2. In the section you want, click the **+** at the bottom of the section, then **Activity or resource**.
3. In the **Resources** tab, choose **File**, then click **Add**.
4. Type a **Name**: it is what your students read on the course page.
5. Paste the instruction into **Description** and tick **Display description on course page**. Without this
   box, your students do not see the instruction.
6. Under **Select files**, click the add icon of the frame, then **Upload a file**; choose the
   `.studium.zip` file without renaming it and click **Upload this file**.
7. Click **Save and return to course**. You should see, in the section, the name you gave and the
   instruction below it.

These labels were recorded on 3 December 2026 on a local Moodle 5.1.9 with its default theme; your
institution's Moodle may present them differently.

The more detailed manual route is in [Share through your course platform](../teach/share-through-your-course-platform.md).

### 9. Check it as a student

Before you announce the lesson, look at the course as a student: with a test student account, or by
switching to the student role if your Moodle offers it. Check that the instruction is visible and that the
file downloads under its original name. Do not present the lesson as a graded test: the file contains the
answer keys.

### 10. Tell students what to do

Students install VS Code and the Studium extension, download the file, then run
**Studium: Import a lesson…**. The confirmation shows the title, recorded approval and lesson fingerprint;
after they confirm, the lesson opens. Link them to the [student guide](../learn/student-guide.md).

## PDFs and office documents

A Moodle Page, Label, Assignment instructions, text file or Jupyter notebook reaches the assistant as text.
A PDF or office document is only downloaded to the computer: Studium has no text extractor. Today this step
needs an extra program such as `pdftotext`, used by a terminal-capable assistant, or you must export/copy the
document's text yourself and give that text to the assistant. If neither is possible, start with a Page or
text file instead.

## If something does not work

| Message you see | What to do |
|---|---|
| **“this Moodle does not open its mobile service”** | Send the message above to IT and ask whether the mobile web service can be enabled. |
| In the browser, Moodle shows **Plugin not enabled or configured.** (in French **Plugin inactif ou pas configuré.**) instead of the link | On this Moodle the page gives the link only right after a sign-in: it is Moodle's default setting. Sign out of Moodle if you are signed in (menu at the top right, **Log out**; **Déconnexion** in French), then choose **Log in** (**Connexion**) at the top right and sign in. Moodle then comes back to the page, with the link. Studium never asks for your password: you type it in Moodle. |
| **“what you pasted is not the link of the Moodle page”** | Start the connection again and copy the link address from the page opened by that attempt. |
| **“the key has expired”** | Run **Studium: Connect a Moodle site…** again. |
| **“the lesson changed since the window opened”** | Review the current lesson, then open the approval command again. |
| **“the approval no longer matches the lesson bytes”** | Approve the changed lesson again before creating its file. |
| No approval window appears | Keep VS Code open with the Studium extension, then run **Studium: Approve a Lesson for My Students…**. |

For other connection messages, use [Moodle connection troubleshooting](../teach/connect-a-moodle-site.md);
for approval or file messages, use [Review and approve](../teach/review-and-approve.md).

## For your assistant

When a teacher asks for a lesson from Moodle, follow this sequence:

1. Before any Moodle call, say that the assistant provider receives the course listings, summaries and
   selected content that you read.
2. Call `moodle_status {check: true}`. Never ask for a Moodle address, password, token or key in the conversation, and never run the connection command yourself; the teacher connects in VS Code. With several sites, ask
   which listed `site_url` to use.
   If the teacher says Moodle shows "Plugin not enabled or configured." (« Plugin inactif ou pas configuré. »),
   tell them to sign out of Moodle if they are signed in, then to choose **Log in** at the top right of that
   page and sign in: Moodle then shows the link. Do not ask for their password and offer no other workaround.
3. Call `list_moodle_courses {site?}`, then `list_moodle_course_content {site, course_id}`. Let the teacher
   choose the items; do not silently include hidden ones.
4. Call `fetch_moodle_sources {site, course_id, items: [{cmid, file?}]}`. Report every hidden or skipped item
   by title. Pass returned `sources` to `prepare_sources`; join `short_texts` only as its `next_step` says.
5. For each item in `downloads`, extract its text outside Studium and pass `{title, text, url}`. If you cannot,
   ask the teacher for a text export; never pass a PDF or Word path to `prepare_sources`.
6. Call `get_authoring_guide {mode: "teacher", language: "en"}` and follow it. Call `create_lesson`, then
   `review_lesson {course_ref}` to surface issues without exposing answer keys.
7. Ask the teacher to review in VS Code, then call `request_lesson_approval {course_id}`. Never approve,
   choose a reviewer name or claim approval. If `pending`, wait for the teacher's decision and call again;
   after `declined`, retry only if asked.
8. When the result is `approved`, give the teacher its `lesson_file` and `instruction`. Without the Moodle
   plugin, do not call `publish_lesson_to_moodle`: tell the teacher to add the file and instruction manually.
   Never make anything visible to students; the teacher checks and releases it.

## Limits

- Without the unpublished Studium plugin for Moodle, this route reads but never writes to Moodle; the
  teacher uploads the file manually. It returns no student answers or class view.
- The mobile read route was tried by one teacher on two university Moodle sites in November 2026. A file
  made by `pack` was uploaded to a university Moodle and downloaded on 28 November 2026. The approval window
  was tried once on screen on macOS. This complete journey has never been tried with a class.
  The page at the end of sign-in, adding the file as a File resource and a student account's view of it
  were recorded on 3 December 2026 by an automated trial on a local Moodle 5.1.9, in French and English; on
  the same site put back to the mobile app's default setting, the page first showed "Plugin not enabled or
  configured.", then the link after a sign-in made from that page. That setting was not tried on an
  institution's site.
- The lesson file contains the whole lesson, including answer keys. It is not for a graded test. Its
  approval record is not a signature.
- Built-in PDF or office-document extraction is not available; use the workaround above.
