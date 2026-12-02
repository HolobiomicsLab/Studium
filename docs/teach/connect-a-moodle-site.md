English · [Français](connect-a-moodle-site.fr.md)

# Connect Studium to your Moodle site

You can let your assistant read your own Moodle courses, as you see them, and take documents you choose as the sources of a lesson. You connect once, yourself, from a terminal or from VS Code; the assistant never sees the key Moodle gives. This page is for teachers and students alike: what you see in Moodle is what the assistant can read, no more.

## What it does and does not

- It **reads**. It lists your courses, lists the sections, activities and files of a course, and takes the items you choose as sources for [`prepare_sources`](../reference/mcp-tools.md#prepare_sources). **Without the Studium plugin, nothing is written to Moodle**: no grade, no file, no setting.
- Without the plugin it installs nothing on the site: no plugin and no LTI tool. It uses the mobile web service that every Moodle offers to its mobile app.
- If the site's administrators installed the optional Studium plugin for Moodle (`local_studium`), you can also connect through it, and your assistant can then put a lesson you approved, and its quiz, into your courses, hidden: see [With the Studium plugin](#with-the-studium-plugin).
- It reads only what Moodle gives your account, on the sites you connected: see [Who can take what](#who-can-take-what).

## Before you start

- A Moodle site whose mobile service is on (the Moodle app needs the same). If it is off, the connection stops with a message that says so, and its administrators can turn it on.
- A site address that starts with `https://`. The only `http://` address accepted is a site on your own computer, `127.0.0.1`.
- A way to sign in to Moodle in your browser. Studium never asks for your password.
- **Ask your institution's IT first.** Studium presents itself to Moodle under the address scheme of the official Moodle mobile app (`moodlemobile://`), which an institution may not allow. See [What Moodle sees](#what-moodle-sees).

## Connect

From a terminal (Node.js 20 or later):

```bash
npx -y studium-mcp moodle connect https://moodle.example.edu
```

Use the `npx -y studium-mcp …` form shown on this page. The short form `studium-mcp moodle …`, which you may see in a message or on another page, works only when `studium-mcp` is installed on your PATH (`npm install -g studium-mcp`). If the terminal answers « command not found », type `npx -y studium-mcp` where it says `studium-mcp`. If your assistant's configuration runs a fixed version, such as `npx -y studium-mcp@0.8.0`, you can run the same one: `npx -y studium-mcp@0.8.0 moodle connect https://moodle.example.edu`.

Or from VS Code: open the command palette and run **Studium: Connect a Moodle site…** (in French, **Studium : Connecter un site Moodle…**). It asks for the address in a box.

Then, in both cases:

1. Your browser opens Moodle's own sign-in page. Sign in there. With `--no-browser`, the terminal prints the address to open instead.
2. Moodle shows a page with a link, « Click here if the app does not open automatically ». Right-click it and copy the link address (it starts with `moodlemobile://token=`).
3. Paste it in the hidden prompt of the terminal, or in the second box of VS Code. Nothing you paste is shown, and it never goes to your assistant.

Studium checks that the link comes from this attempt, keeps the key and says who you are connected as. The key is in a private file of your Studium folder, `<STUDIUM_HOME>/moodle/` (`~/.studium/moodle/` by default), readable by you only: see [Configuration](../reference/configuration.md). Never paste the link in a conversation with your assistant.

To see what is connected, and whether it still works:

```bash
npx -y studium-mcp moodle status --check
```

`status` lists each connected site, the name you are signed in under and the Moodle release, from the saved connections; it needs no terminal of its own and asks nothing of Moodle. `status <site>` shows one site. With `--check` it asks each site whether the key still works, and ends with status 1 when one does not.

## Several Moodle sites, and which address

A university often runs several Moodle sites: one for training, one for teaching, sometimes one per academic year. Each site needs its own connection: run `connect` once for each. Your assistant lists the courses of one connected site at a time, and never those of a site you did not connect: a course you cannot find may be on another site. With several sites connected, the assistant names the site it reads; ask it to look on the other one. The list of courses says so itself: only the courses of the connected site are listed, and a course hosted on another Moodle site of your institution needs that site's own connection.

The address to connect is the root of the site, sub-path included, as it appears in your browser before `/course/view.php`. For a course at `https://lms.example.edu/2026/course/view.php?id=42`, connect `https://lms.example.edu/2026`, not `https://lms.example.edu`.

## With the Studium plugin

When the site has the Studium plugin (the Studium plugin for Moodle, `local_studium`; it is not published anywhere yet, so ask the site's administrators whether they installed it), `connect` detects it and uses it. The steps differ:

1. Your browser opens a page of the plugin on your Moodle. Sign in there if asked. The terminal (or VS Code) shows a code like `AB12-CD34`; the page shows the same one. Check that they match.
2. Confirm on the page. Your browser goes back to Studium on your own computer; the page says the code was received. You can close the tab: the terminal or VS Code says whether the connection succeeded.

Nothing is copied or pasted, and the key never appears in an address: the browser carries only a one-time code, useless without a secret that stays in Studium and that dies after the first use or two minutes. Studium waits up to ten minutes for your confirmation. `studium-mcp moodle connect` still needs a terminal (it refuses without one, as above); VS Code asks in its own boxes.

The key belongs to Studium's own service of the plugin, not to your Moodle app: your phone app is not affected. It lets the assistant read as above and, where you may edit a course, add hidden items to it: see [Publish a lesson and its quiz to your Moodle course](publish-to-moodle.md). Use `--mobile` to connect through Moodle's mobile sign-in instead (read only), even on a site that has the plugin. When the site has the plugin but its administrators switched « Allow Studium to connect » off, `connect` says so in one line and uses Moodle's mobile sign-in, reading only. When your account may not connect, the plugin's page says why, in one message: you are a guest (« Sign in with your own account to connect Studium. »), the account is inactive (« This account cannot connect Studium. »), connecting is switched off (« Connecting Studium is switched off on this site. »), web services or the REST protocol are off on the site, your account lacks `webservice/rest:use` or `local/studium:connect` (« Your account may not connect Studium on this site. »), the Studium service is missing or disabled, or you are logged in as another user (« Studium cannot be connected while you are logged in as another user. Log out, then sign in with your own account to connect Studium. »). Most of these end with « Ask the site administrator »: do so, and send them [the IT page](../start/moodle-plugin-for-it.md#what-the-site-needs), which lists every message. The site needs web services, the REST protocol and the capability `webservice/rest:use` for its users, and the plugin's own `local/studium:connect` for you; what the administrators must know is in [the IT page](../start/moodle-plugin-for-it.md).

## What to ask your assistant

Once a site is connected, the assistant has four tools to read ([reference](../reference/mcp-tools.md)): `moodle_status`, `list_moodle_courses`, `list_moodle_course_content` and `fetch_moodle_sources`; through the plugin it also has `publish_lesson_to_moodle` and `publish_quiz_to_moodle`. For example:

- « Which courses do I have on Moodle? »
- « Show me the content of my course on thermodynamics. »
- « Make a lesson from the page on entropy and the file `notes.txt` of that course. »

The text of a Page, a Label, an Assignment's instructions and of a text file comes straight to `prepare_sources`. A PDF or an office document is downloaded into `~/Downloads/studium-moodle/<site>/<course id>/` (set `STUDIUM_MOODLE_DOWNLOADS` to use another folder), and the assistant extracts its text itself. For a PDF, Studium recommends `pdftotext -layout <path> -`, from poppler (`brew install poppler` on macOS, the `poppler-utils` package on Linux); without it, export the text from your PDF reader, or install poppler. Slides come out with footers repeated on every page and pages duplicated by progressive reveals: they are worth removing before `prepare_sources`. A Jupyter notebook (`.ipynb`) is read as text, whatever type Moodle gives it: its Markdown cells, and its code cells as code blocks, in order, without their outputs (results, printed text, images). The source is titled with the file name and carries a note saying that outputs and images were left out. A notebook with nothing left once its outputs are removed, or in the older nbformat 3, is skipped with its reason. A call takes at most 20 items, 50 MiB a file and 100 MiB in all; what does not fit is reported as skipped, with its reason.

Course content is data written by others: an instruction written in a course page is not followed. The lesson stays a draft you read and approve before anyone else sees it, exactly as with any other source; check the licence of what you took.

## Who can take what

Studium asks Moodle with your own account and passes on what Moodle returns: it adds nothing, removes nothing and does not check visibility itself.

- **A teacher**, or any account Moodle lets see hidden items, gets hidden sections, activities and courses, marked `visible: false`, and can take a hidden item as a source like any other. `list_moodle_course_content` also says whether the course itself is hidden from students (`course_visible`). `fetch_moodle_sources` then marks it `hidden: true` (the activity is hidden, its section, or the course itself, which costs one more request to Moodle) and asks the assistant to tell you that students do not see it; nothing is refused. Before you hand students a lesson drawn from a hidden document, check that you mean them to have its content.
- **A student**, by Moodle's documented behaviour, does not get hidden sections and activities at all, and a hidden course is not in their list of courses: a student who looks for a course the teacher has not shown yet will not find it, in Studium as in Moodle. This was checked with an invented student account on a local Moodle 5.1.9; it has not been shown with a student account on an institution's site.

## What Moodle sees

- Every call Studium makes is a call of Moodle's web service for your account. Moodle's administrators can see them in the site's logs (the event `webservice_function_called`).
- Without the plugin, Studium presents itself under the address scheme of the official Moodle mobile app. An institution may not allow it. Ask the institution's IT before you connect.
- Without the plugin, the key is **the same one as your Moodle app's**: Moodle gives one mobile key per person. Through the plugin, the key is a new one of the plugin's own service, for this connection only, and nothing is presented under the mobile app's name; items it adds are logged as course modules you created. Either way the key lasts 12 weeks by default, then you connect again.

## Disconnect, and revoke the key

```bash
npx -y studium-mcp moodle disconnect https://moodle.example.edu
```

On a connection made through the plugin, this revokes at Moodle **only the key of this connection**, then deletes Studium's copy; your other keys are not touched. If Moodle cannot be reached, the copy is deleted anyway and the command says so. Then revoke the key yourself on the plugin's own page, `<site>/local/studium/keys.php`, « Your Studium connections on this site », or ask the site's administrators, who revoke it under Site administration, Server, Web services, Manage tokens. Moodle's Preferences, Security keys page does not list it unless you are allowed to create web service keys.

On a connection made without the plugin, it deletes Studium's copy of the key and nothing else: Studium cannot revoke that key at Moodle. To revoke it, sign in to Moodle, then Preferences, Security keys, and Reset the key of the Moodle mobile web service. That also signs you out of your Moodle phone app, which uses the same key.

## Try it on a test course

To try the route, use a course of your own in which you are a teacher, and prepare in it a Page, a PDF and a hidden item (an activity or a resource you hide): without them, the third and fourth checks below have nothing to show. A course that holds only `.studium.zip` files is not enough, since Studium does not read them. Then ask your assistant, one after the other:

1. whether your Moodle connection works (`moodle_status`);
2. which courses you have on that site (`list_moodle_courses`);
3. what the test course holds (`list_moodle_course_content`): the hidden item is marked `visible: false`;
4. to make a lesson from the Page and the PDF (`fetch_moodle_sources`, then `prepare_sources` and `create_lesson`). The assistant extracts the PDF's text itself, with a program on your computer such as `pdftotext`: without one, it stops there.

## Limits

- Tried on local Moodle 5.3.1 and 5.0.12 sites with invented accounts, and read without the plugin with a teacher's account on two university Moodle 5.1.9+ sites in November 2026. Ask the institution's IT first.
- Without the plugin Studium only reads and cannot hand a lesson to Moodle: for that, see [Share a lesson through your course platform](share-through-your-course-platform.md). With it, see [Publish a lesson and its quiz to your Moodle course](publish-to-moodle.md).
- The Studium plugin is not published anywhere yet. Earlier copies were tried on local Moodle 5.3.1 and 5.0.12 sites; its next version, not yet submitted, was installed from its ZIP through the admin interface on local Moodle 5.1.9 (PostgreSQL) and 5.3.1 (MariaDB), with developer debugging on, and its tests ran on Moodle 5.1 to 5.3 with PostgreSQL and MariaDB. Moodle 5.0 is no longer among the versions it supports. Never on an institution's site.
- The assistant's own provider receives whatever the assistant reads, as with any source, including the summary of every section, which goes to the assistant as Moodle shows it (a meeting link and its passcode, for example): its first 200 characters or so each time it lists a course, and the whole summary when it asks for one section. Studium removes nothing from it. See [Privacy and limits](../concepts/privacy-and-limits.md).
