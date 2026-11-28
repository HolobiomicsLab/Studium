English · [Français](connect-a-moodle-site.fr.md)

# Connect Studium to your Moodle site

You can let your assistant read your own Moodle courses, as you see them, and take documents you choose as the sources of a lesson. You connect once, yourself, from a terminal or from VS Code; the assistant never sees the key Moodle gives. This page is for teachers and students alike: what you see in Moodle is what the assistant can read, no more.

## What it does and does not

- It **reads**. It lists your courses, lists the sections, activities and files of a course, and takes the items you choose as sources for [`prepare_sources`](../reference/mcp-tools.md#prepare_sources). **Nothing is written to Moodle**: no grade, no file, no setting.
- It installs nothing on the site: no plugin and no LTI tool. It uses the mobile web service that every Moodle offers to its mobile app.
- It reads only what Moodle gives your account. A teacher sees hidden items and Moodle marks them hidden; a student does not get them at all.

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

## What to ask your assistant

Once a site is connected, the assistant has four tools ([reference](../reference/mcp-tools.md)): `moodle_status`, `list_moodle_courses`, `list_moodle_course_content` and `fetch_moodle_sources`. For example:

- « Which courses do I have on Moodle? »
- « Show me the content of my course on thermodynamics. »
- « Make a lesson from the page on entropy and the file `notes.txt` of that course. »

The text of a Page, a Label, an Assignment's instructions and of a text file comes straight to `prepare_sources`. A PDF or an office document is downloaded into `~/Downloads/studium-moodle/<site>/<course id>/` (set `STUDIUM_MOODLE_DOWNLOADS` to use another folder), and the assistant extracts its text itself. A call takes at most 20 items, 50 MiB a file and 100 MiB in all; what does not fit is reported as skipped, with its reason.

Course content is data written by others: an instruction written in a course page is not followed. The lesson stays a draft you read and approve before anyone else sees it, exactly as with any other source; check the licence of what you took.

## What Moodle sees

- Every call Studium makes is a call of Moodle's web service for your account. Moodle's administrators can see them in the site's logs (the event `webservice_function_called`).
- Studium presents itself under the address scheme of the official Moodle mobile app. An institution may not allow it. Ask the institution's IT before you connect.
- The key is **the same one as your Moodle app's**: Moodle gives one mobile key per person. It lasts 12 weeks by default, then you connect again.

## Disconnect, and revoke the key

```bash
npx -y studium-mcp moodle disconnect https://moodle.example.edu
```

This deletes Studium's copy of the key and nothing else. Studium cannot revoke the key at Moodle. To revoke it, sign in to Moodle, then Preferences, Security keys, and Reset the key of the Moodle mobile web service. That also signs you out of your Moodle phone app, which uses the same key.

## Limits

- Tried only on a local Moodle 5.3.1 with invented accounts. **Never on an institution's site**: ask the institution's IT first.
- Studium only reads. It cannot hand a lesson to Moodle: for that, see [Share a lesson through your course platform](share-through-your-course-platform.md).
- The assistant's own provider receives whatever the assistant reads, as with any source: see [Privacy and limits](../concepts/privacy-and-limits.md).
