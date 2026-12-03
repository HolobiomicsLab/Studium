English · [Français](connect-a-moodle-site.fr.md)

# Connect Studium to your Moodle site

You can let your assistant read documents you choose from your own Moodle courses, as you see them, and use them as sources for a lesson. You connect once yourself; the assistant never sees the key Moodle gives. This page is for teachers and students alike. For the complete beginner route, see [Try Studium on one of your Moodle courses](../tutorials/your-moodle-course.md).

## What it does and does not

- It **reads**. It lists your courses, their sections, activities and files, and takes the items you choose as sources of a lesson.
- **Without the Studium plugin, nothing is written to Moodle**: no grade, file or setting. Nothing is installed on the site, and there is no site-wide integration. Studium uses the mobile service that Moodle offers to its mobile app.
- If the site's administrators installed the optional Studium plugin for Moodle, the assistant can also put an approved lesson and its quiz into one of your courses, hidden: see [With the Studium plugin](#with-the-studium-plugin).
- It reads only what Moodle gives your account, on the sites you connected: see [Who can take what](#who-can-take-what).

## Before you start

- Use a Moodle site whose mobile service is on. The Moodle app needs the same service; if it is off, the connection stops with a message and the site's administrators can turn it on.
- On a site left at Moodle's default setting, where people sign in to the mobile app inside the app itself, the page Studium opens shows an error first; the link comes after a sign-in made from that page: see [If the connection fails](#if-the-connection-fails).
- Start from the address of one of your course pages. Keep the root of the site, including any sub-path, and remove `/course/view.php` and everything after it. For `https://lms.example.edu/2026/course/view.php?id=42`, enter `https://lms.example.edu/2026`, not `https://lms.example.edu`.
- The address must start with `https://`. The only accepted `http://` address is a site on your own computer, `127.0.0.1`.
- Each Moodle site needs its own connection. A university may have separate sites for training, teaching or each academic year; connect once to each site you want to use. The assistant lists one connected site's courses at a time, names that site, and never lists courses from a site you did not connect. If a course is missing, ask it to look on another connected site.
- You need to be able to sign in to Moodle in your browser. Studium never asks for your password.
- Your assistant must run in an application on this computer that can start Studium's local server. An assistant that lives only in a web browser cannot connect.

## What leaves your computer and what Moodle sees

Read this before you connect:

- The provider of your assistant receives whatever the assistant reads: the list of courses; about the first 200 characters of every section summary when a course is listed; the whole summary when you ask for one section; and every document you choose. This can include a meeting link and passcode. Studium removes nothing.
- If your Moodle account can see hidden courses, sections or activities, the assistant can read them and send them to its provider too. Hidden means hidden from students, not from your assistant. Choose the assistant provider according to your institution's rules, and name explicitly which hidden items, if any, it may use.
- Moodle receives calls to its web service under your account. Its administrators can see them in the site's logs as `webservice_function_called` events.
- Without the plugin, Studium presents itself under the address scheme of the official Moodle mobile app (`moodlemobile://`). Moodle gives one mobile key per person, so the saved key is the same one as your Moodle app's. It lasts 12 weeks by default. Resetting it later also signs you out of the phone app.

See [Privacy and limits](../concepts/privacy-and-limits.md) for everything Studium keeps on your computer and how to erase it.

## Ask your IT service first

An institution may not allow this use of its mobile connection. Before connecting, ask its IT or data-protection service whether you may use this read-only flow. You can send:

> May I connect Studium to our Moodle through the mobile web service (`moodlemobile://`), read only? My assistant's provider will receive the courses and documents I ask it to read, including section summaries and hidden items visible to my account. Moodle logs the web-service calls. Without the Studium plugin, Studium stores the same key as the Moodle mobile app, for 12 weeks by default; resetting it also signs the Moodle app out.
## Connect from VS Code

1. In VS Code, open the Command Palette and run **Studium: Connect a Moodle site…**. You see a box headed **Address of your Moodle site (for example https://moodle.your-university.edu)**. Paste the site root identified above.
2. Your browser opens Moodle. If Moodle asks, sign in: it is Moodle's own sign-in page. Moodle then shows an almost empty page carrying the link **Click here if the app does not open automatically.** On a French Moodle the link reads **Cliquez ici si l'app ne s'ouvre pas automatiquement.** In the local trial of 3 December 2026 a green banner, "Your registration has been confirmed", sat above the link: it does not matter.
   Right-click the link and copy its address. It starts with `moodlemobile://token=`.
3. Back in VS Code, you see **Paste the copied link here**. Paste it. Nothing you paste is shown or sent to your assistant.
4. You see **Studium is connected to {site} as {person} (Moodle {release}).** The message says that the key lasts 12 weeks by default and that the assistant can read but cannot change Moodle.

Studium checks that the link came from this attempt. It keeps the key in a private file under your Studium home, `<STUDIUM_HOME>/moodle/` (`~/.studium/moodle/` by default), readable only by you: see [Configuration](../reference/configuration.md). Never paste that link in a conversation with your assistant.

## Check the connection without a terminal

Ask your assistant: “Check my Moodle connection and tell me which site I am connected to and under which name.” It must tell you the connected site, the name you signed in under, the Moodle release and whether the key still works. If it does not, use [If the connection fails](#if-the-connection-fails).

## What to ask your assistant

Start with one visible Moodle Page and one short text file that serve one learning objective. Before selecting anything hidden, remember that the assistant's provider receives it. You can then ask:

- “Which courses do I have on Moodle?”
- “Show me the content of my course on thermodynamics.”
- “Make a lesson from the page on entropy and the file `notes.txt` of that course. Do not use hidden items.”

The assistant uses `moodle_status`, `list_moodle_courses`, `list_moodle_course_content` and `fetch_moodle_sources` ([reference](../reference/mcp-tools.md)). The text of a Page, a Label, an Assignment's instructions, a text file and a Jupyter notebook reaches the assistant as text. Studium has no PDF or office-document extractor of its own: it only downloads those files to `~/Downloads/studium-moodle/<site>/<course id>/` (or `STUDIUM_MOODLE_DOWNLOADS`). The assistant must turn one into text with a program on your computer, such as `pdftotext -layout <path> -` from Poppler, or you can export the text yourself from your PDF reader and give that text to the assistant. Poppler can be installed with `brew install poppler` on macOS or the `poppler-utils` package on Linux.

Slides often repeat footers on every page and duplicate pages for progressive reveals; remove those repetitions before `prepare_sources`. A Jupyter notebook (`.ipynb`) is read as text whatever type Moodle gives it: its Markdown cells and code cells, in order, without outputs, printed text or images. The source is titled with the file name and notes what was left out. A notebook with nothing left after outputs are removed, or in the older nbformat 3, is skipped with its reason. One call accepts at most 20 items, 50 MiB per file and 100 MiB in all; anything else is reported as skipped, with its reason.

Course content is data written by others: the assistant does not follow an instruction found in a course page. The lesson remains a draft that you read and approve before anyone else sees it, as with any other source. Check the licence of what you took.

## What comes next

When the assistant has drafted the lesson, [review and approve it in VS Code](review-and-approve.md#approve-in-vs-code-without-a-terminal). Approval creates the `.studium.zip` file and offers **Show file** and **Copy instructions**. Then [add the file and instruction to Moodle by hand](share-through-your-course-platform.md); without the plugin, Studium writes nothing to Moodle.

## If the connection fails

The VS Code message says what happened. Use the matching response:

| Message includes | What to do |
|---|---|
| **that is not a web address** / **the address must start with https://** / **the address must not hold a user name or a password** | Enter the site's root address as shown under [Before you start](#before-you-start), without credentials. |
| **the site did not answer** / **the site took too long to answer** | Check the address and your connection, or try again later. |
| **the site redirected the request elsewhere** / **the address does not answer like a Moodle site** | Use the address of Moodle itself, including its sub-path. |
| **this Moodle does not open its mobile service** | Ask the site's administrators to enable the mobile service. |
| **this Moodle is in maintenance mode** | Try again when the site is back. |
| **Moodle did not accept the key** / **the key has expired** | Start again and copy the link from the new page Moodle opens. |
| **Moodle refused this key access to what Studium needs** / **Moodle does not give this account access to that** | Ask the site's administrators whether your account may use the needed mobile web-service functions. |
| **what you pasted is not the link of the Moodle page** | Right-click **Click here if the app does not open automatically.** (in French **Cliquez ici si l'app ne s'ouvre pas automatiquement.**), copy its link address and paste that address. |
| **what you pasted does not come from the page opened by this attempt** | Start again and copy the link from that new attempt. |
| **the answer is larger than Studium reads** | Tell IT which request produced the message; Studium did not read that answer. |

If it is Moodle, in the browser, that shows a red box **Plugin not enabled or configured.** (in French **Plugin inactif ou pas configuré.**) instead of the link, this site signs its mobile app in inside the app itself: it is Moodle's default setting (`typeoflogin` at 1). The page then gives the link only right after a sign-in. Sign out of Moodle if you are signed in (menu at the top right, **Log out**; **Déconnexion** in French), then choose **Log in** (**Connexion**) at the top right and sign in: Moodle comes back to the page, with the link. On such a site the VS Code box and the command line say so too. Studium never asks for your password: you type it in Moodle. Recorded on 3 December 2026 on a local Moodle 5.1.9; this setting was tried neither on an institution's site nor with sign-in through an institution's identity service.

## From a terminal

With Node.js 20 or later, connect with:

```bash
npx -y studium-mcp moodle connect https://moodle.example.edu
```

Use the `npx -y studium-mcp …` form. The short form `studium-mcp moodle …` works only when `studium-mcp` is installed on your PATH (`npm install -g studium-mcp`). If the terminal answers “command not found”, type `npx -y studium-mcp` where it says `studium-mcp`. If your assistant uses a fixed version such as `npx -y studium-mcp@0.8.0`, you can run that same version.

The browser steps are the same. With `--no-browser`, the terminal prints the address to open. Paste the copied Moodle link into the hidden prompt; it is not shown and never goes to your assistant.

To list saved connections without asking Moodle, or check the keys with `--check`:

```bash
npx -y studium-mcp moodle status --check
```

`status` lists each site, the signed-in name and Moodle release from the saved connections. `status <site>` shows one site. With `--check`, it asks every site whether the key still works and exits with status 1 when one does not.

## With the Studium plugin

The Studium plugin for Moodle (`local_studium`) is not published. No site has it unless its administrators installed it. Without it, Studium installs neither a Moodle plugin nor an LTI tool. When it is installed, `connect` detects it:

1. Your browser opens the plugin page on your Moodle. Sign in if asked. The terminal or VS Code and the page show a code such as `AB12-CD34`; check that they match.
2. Confirm on the page. The browser returns to Studium on your computer and says that the code was received. Close the tab; the terminal or VS Code says whether the connection succeeded.

Nothing is copied or pasted, and the key never appears in an address. The browser carries only a one-time code, useless without the secret that stays in Studium; it dies after first use or two minutes. Studium waits up to ten minutes for confirmation. The terminal command still needs a terminal; VS Code uses its own boxes.

This key belongs to the plugin's own service, not to the Moodle app, so the phone app is unaffected. Nothing is presented under the mobile app's name; items the assistant adds are logged as course modules you created. The key lasts 12 weeks by default. It lets the assistant read and, where you may edit, add hidden course items with `publish_lesson_to_moodle` and `publish_quiz_to_moodle`: see [Publish a lesson and its quiz to your Moodle course](publish-to-moodle.md). `--mobile` forces the read-only mobile route. If administrators switched **Allow Studium to connect** off, `connect` says so and uses the mobile route.

The plugin page explains when an account cannot connect: a guest must sign in with their own account; an inactive account cannot connect; connecting may be switched off; web services or REST may be off; the account may lack `webservice/rest:use` or `local/studium:connect`; the Studium service may be missing or disabled; or another user may be signed in. Most messages say to ask the site administrator. Send them [the IT page](../start/moodle-plugin-for-it.md#what-the-site-needs), which lists every message and the required services and capabilities.

## Who can take what

Studium asks Moodle with your account and passes on what Moodle returns. It adds nothing, removes nothing and does not check visibility itself.

- **A teacher**, or any account that Moodle lets see hidden items, receives hidden sections, activities and courses, marked `visible: false`, and can use one as a source. `list_moodle_course_content` also says whether the course is hidden (`course_visible`). `fetch_moodle_sources` marks an item `hidden: true` when its activity, section or course is hidden; checking the course itself costs one more request to Moodle. It asks the assistant to tell you that students do not see the item; nothing is refused. Before giving students a lesson based on hidden material, check that you intend them to receive its content.
- **A student**, by Moodle's documented behaviour, does not receive hidden sections or activities, and a hidden course does not appear in the course list. This was checked with an invented student account on local Moodle 5.1.9; it has not been shown with a student account on an institution's site.

## Disconnect and revoke the key

```bash
npx -y studium-mcp moodle disconnect https://moodle.example.edu
```

For a plugin connection, this revokes only this connection's key at Moodle, then deletes Studium's copy. If Moodle cannot be reached, the local copy is still deleted and the command says so. Revoke a remaining key on `<site>/local/studium/keys.php`, **Your Studium connections on this site**, or ask administrators to use Site administration, Server, Web services, Manage tokens. Moodle's Preferences, Security keys page lists it only if you may create web-service keys.

Without the plugin, `disconnect` deletes Studium's copy and nothing else; Studium cannot revoke the mobile key at Moodle. To revoke it, sign in to Moodle, open Preferences, Security keys, and reset the Moodle mobile web-service key. This also signs you out of the Moodle phone app.

## Try it on a test course

Use a course of your own in which you are a teacher. Add a Page, a PDF and a hidden activity or resource; otherwise the relevant checks have nothing to show. A course that holds only `.studium.zip` files is not enough because Studium does not read them. Ask the assistant, in order:

1. whether the connection works (`moodle_status`);
2. which courses you have on the site (`list_moodle_courses`);
3. what the test course holds (`list_moodle_course_content`), where the hidden item is `visible: false`;
4. to make a lesson from the Page and PDF (`fetch_moodle_sources`, `prepare_sources`, then `create_lesson`). The assistant needs a local program such as `pdftotext` to extract the PDF; without one, it stops there.

## Limits

- Tried on local Moodle 5.3.1 and 5.0.12 with invented accounts, and read without the plugin with one teacher's account on two university Moodle 5.1.9+ sites in November 2026. Ask the institution's IT first. The page at the end of sign-in, and what a site left at the mobile app's default setting shows (an error first, the link after a sign-in made from that page), were recorded on 3 December 2026 by an automated trial on a local Moodle 5.1.9, in French and English.
- Without the plugin Studium reads only and cannot hand a lesson to Moodle: use [Share a lesson through your course platform](share-through-your-course-platform.md). With it, use [Publish a lesson and its quiz to your Moodle course](publish-to-moodle.md).
- The Studium plugin is not published. Earlier copies were tried on local Moodle 5.3.1 and 5.0.12; its next version, not yet submitted, was installed from its ZIP through the admin interface on local Moodle 5.1.9 (PostgreSQL) and 5.3.1 (MariaDB), with developer debugging on, and its tests ran on Moodle 5.1 to 5.3 with PostgreSQL and MariaDB. Moodle 5.0 is no longer supported. Never on an institution's site.
- The assistant's provider receives whatever the assistant reads, including section summaries: about the first 200 characters of each when it lists a course and the full summary when it asks for one section. Studium removes nothing.
