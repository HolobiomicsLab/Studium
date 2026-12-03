English · [Français](moodle-plugin-for-it.fr.md)

# The Studium plugin for Moodle: a page for IT

This page is for the administrators of a Moodle site and for the person responsible for data protection. It says what the Studium plugin for Moodle (`local_studium`) adds to a site, what Moodle logs when it is used, and how to switch it off and revoke a key. It is optional: Studium works with a Moodle site without it, [read only](../teach/connect-a-moodle-site.md), and a teacher can always [hand a lesson file out by hand](../teach/share-through-your-course-platform.md). For what Studium asks of an institution as a whole, see [Studium for IT and data protection](for-it-and-data-protection.md).

## Status

- The plugin is not published anywhere yet: its repository has no public address, and there is no download to name. Install it only from a copy you were given and have read.
- Earlier copies of the plugin were tried on local Moodle 5.3.1 and 5.0.12 sites with invented accounts. Its next version, not yet submitted, was installed from its ZIP through the admin interface on local Moodle 5.1.9 (PostgreSQL) and 5.3.1 (MariaDB), with developer debugging on, and its tests ran on Moodle 5.1 to 5.3 with PostgreSQL and MariaDB. Moodle 5.0 is no longer among the versions that next version supports. Never on an institution's site: run it first on a test site.

## What it does

With the plugin, a teacher connects Studium to their account in one confirmation on a page of the site, and their assistant can then, **when the teacher asks**, add to a course the teacher edits:

- a **File** resource that holds a lesson the teacher approved, with the import instruction for students as its description (and replace that file later);
- a **quiz** made from the questions of the same lesson, in the quiz's own question bank.

Everything it creates is **hidden**; there is no setting or call that creates it visible, and replacing a file hides the item again. Showing it to students is the teacher's gesture in Moodle. The plugin writes no grade, no setting and nothing about students, and it never changes an item it did not create.

## What it adds to the site

| What | Detail |
|---|---|
| Two pages | `/local/studium/connect.php`, where a signed-in person confirms the connection; and `/local/studium/keys.php`, « Your Studium connections on this site », where a signed-in person sees their own keys of the « Studium » service (name, created, last used, valid until; never the key itself) and revokes each with a button. Guests and « log in as » sessions are refused on both |
| Seven web service functions | `local_studium_get_public_info` and `local_studium_exchange_code` (callable without a session: they carry no personal data and the second needs a one-time code and its verifier), then `local_studium_get_info`, `local_studium_add_lesson_file`, `local_studium_replace_lesson_file`, `local_studium_add_quiz` and `local_studium_revoke_token` |
| One external service | « Studium » (shortname `local_studium`): the functions above, except the first two, and the six read functions Studium uses on any site (site information, the person's courses, course contents, pages, labels and assignments). Its keys can download and upload files |
| Two capabilities | `local/studium:connect`, at system level, allowed to every authenticated user by default; `local/studium:publish`, at course level, allowed to the editing teacher and manager roles by default |
| Two switches | « Allow Studium to connect » and « Allow Studium to add resources », both on by default, in the plugin's settings page (`enableconnect` and `enablewrites`) |
| One table | `local_studium_item`: for each item the plugin created, the module id, the course, its kind (lesson or quiz), the lesson's identifier and digest, and times. **No user id and no personal data.** An observer deletes the row when the module is deleted |
| Two application caches | `pendingconnect` (one-time codes) and `pendingconnectuser` (each person's pending code), see below |
| One event | `token_issued`, triggered when a connection creates a key |

## What it keeps about a person

The plugin implements Moodle's Privacy API with a metadata provider (this is the plugin's next version, not yet submitted). It declares:

- **An external location: the Studium program on the person's own computer.** It receives the web service key, and with that key it reads the person's user id, username and full name, the courses they are enrolled in, and the content of those courses as they see them.
- **Links to three parts of Moodle core:** the web service tokens (the keys the plugin creates are Moodle's own tokens), the files (the lesson file that is uploaded) and the question bank (the questions of a quiz).

The plugin keeps no personal data in tables of its own: its one table has no user field. During a connection, the plugin's application cache holds, for a short time, the person's user id, with a one-time code that can be used once and only within two minutes. In detail, there are two entries: under the one-time code, the person's user id, the challenge Studium sent and the time, valid for 120 seconds at most; and one marker per person, naming that pending code, until the code is exchanged or replaced by a new connection of the same person. An exchange made within the two minutes deletes both, whether it issues a key or is refused. A code that is never exchanged cannot be used after two minutes, but Moodle's default file cache store leaves its entry on disk until the same person connects again or the caches are purged. The plugin is licensed GPL-3.0-or-later and has no third-party library.

## What the site needs

- Web services enabled, the **REST** protocol enabled, and the capability `webservice/rest:use` for the users who will connect. When an account cannot connect, the plugin's page gives a specific reason, in the person's language (see the table below).

| What is wrong | What the page says |
|---|---|
| The account is a guest | « Sign in with your own account to connect Studium. » |
| The account is suspended, deleted, unconfirmed or cannot sign in | « This account cannot connect Studium. » |
| « Allow Studium to connect » is off | « Connecting Studium is switched off on this site. » |
| Web services are off | « Web services are switched off on this site, so Studium cannot connect. Ask the site administrator. » |
| The REST protocol is off | « The REST protocol is not enabled on this site, so Studium cannot connect. Ask the site administrator. » |
| `local/studium:connect` is missing | « Your account may not connect Studium on this site. » |
| `webservice/rest:use` is missing | « Your account may not use the REST web service protocol, so Studium cannot connect. Ask the site administrator. » |
| The « Studium » service is missing or disabled | « The Studium service is missing or disabled on this site. Ask the site administrator. » |
| The person is logged in as another user | « Studium cannot be connected while you are logged in as another user. Log out, then sign in with your own account to connect Studium. » |

- On the sites tried, enabling Moodle's mobile web services setting also granted `webservice/rest:use` to authenticated users. If you enable it, or have enabled it for the Moodle app, every authenticated user may use REST.
- The plugin's own `local/studium:connect` for connecting and `local/studium:publish` for publishing, on top of Moodle's own rights for adding a File resource or a quiz and a question to a course (`moodle/course:manageactivities`, `mod/resource:addinstance`, `mod/quiz:addinstance`, `moodle/question:add`). A student and a non-editing teacher cannot publish.
- On Moodle 5.3, whose web code sits under `public/`, the plugin's folder is `public/local/studium`. On Moodle 5.0 the web code is not under `public/`, and the folder is `local/studium`. The next version of the plugin was installed on 5.1.9 and 5.3.1 and no longer supports 5.0; check where your version keeps its local plugins.

## How a connection works

1. On the teacher's computer, `studium-mcp moodle connect <site>` (or the VS Code command) opens `<site>/local/studium/connect.php` in the browser, with a random `state`, a port on `127.0.0.1` and the challenge of a secret (a verifier) that never leaves Studium until step 4.
2. The teacher signs in to Moodle as usual. The page checks the account (not a guest, not inactive, not a « log in as » session, the capabilities, the switch, web services and REST on, the service enabled), shows the code that the terminal shows too, and asks for a confirmation.
3. On confirmation, the plugin creates **no key yet**. It makes a one-time code, kept for 120 seconds in a Moodle cache, and redirects the browser to `http://127.0.0.1:<port>/studium-callback` on the teacher's own computer, with the `state` and the code. The key is in no address.
4. Studium posts the code with its verifier to `local_studium_exchange_code`. The plugin deletes the code, checks its age and the verifier, re-checks the account's rights, creates a fresh key of the Studium service for that person, and returns it in the body of that answer only. Every failure gives the same error.

Each connection creates its own key. Connecting again from the same Studium revokes the key it replaces, best effort: if Moodle cannot be reached, the new key is still made and the old one may stay live until it expires or is revoked. A person sees and revokes their own keys on `/local/studium/keys.php`. A key lasts as long as Moodle's token duration (12 weeks by default), after which the person connects again.

## What Moodle logs

- `webservice_function_called`, for each call made with the key (Moodle's own event, as for the mobile app).
- `token_issued` (the plugin's event), when a connection creates a key.
- `course_module_created` and `course_module_updated` (Moodle's own events) when an item is added or replaced, as if the teacher had added it by hand; its user is the teacher. Core's `question_created` is triggered for each quiz question.
- The usual events for viewing the item, once it is shown.

Studium keeps its copy of the key in a private file on the teacher's computer, readable by that person only, and never shows it to the assistant.

## Switch it off, and revoke a key

| To | Do |
|---|---|
| Stop publishing everywhere | untick « Allow Studium to add resources » in the plugin's settings; the write functions answer that writes are off |
| Stop new connections | untick « Allow Studium to connect »; the connect page and the code exchange refuse, and Studium falls back to Moodle's mobile sign-in, reading only, where the mobile service is on |
| Stop every key of the plugin at once | disable the « Studium » external service (Site administration, Server, Web services, External services) |
| Revoke one key, as an administrator | Site administration, Server, Web services, Manage tokens: delete the token of the Studium service |
| Revoke one key, as the person | `studium-mcp moodle disconnect <site>`, which revokes **only the key of that connection** at Moodle and deletes Studium's copy; or the plugin's own page `/local/studium/keys.php`, « Your Studium connections on this site ». Not Preferences, Security keys: Moodle lists keys there only to users with `moodle/webservice:createtoken` |
| Remove the plugin | revoke the keys first, then uninstall the plugin as any Moodle plugin; the table goes with it, and the items it created stay in the courses as ordinary Moodle items |

`disconnect` never touches the person's other keys, such as the Moodle app's.

## Limits

- This page describes the plugin. It is not a compliance statement.
- Installed only on the local Moodle sites named under Status, with invented accounts; not on an institution's site, on another Moodle version (the tests ran on 5.1 to 5.3) or on a cluster of web servers.
- The plugin's settings page and the administrators' path to the tokens are the ones of Moodle 5.3.1; check the names on your version.
