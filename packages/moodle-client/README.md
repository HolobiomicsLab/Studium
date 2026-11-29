English · [Français](README.fr.md)

# @studium/moodle-client

Everything Studium needs to read a person's own Moodle course: the rules a site address must follow, the calls to Moodle's web services through the mobile service, the connect flows (Moodle's mobile sign-in, which turns the address its launch page shows into a token, and the Studium plugin's, a one-time code exchanged with a verifier through a loopback listener on `127.0.0.1`), the file that keeps that token on the person's computer, and the conversion of Moodle's HTML into plain text. On its own it reads only. With the Studium plugin for Moodle (`local_studium`) on the site, it also calls the plugin's functions: the draft upload, a hidden File resource, a hidden quiz, and the revocation of the connection's own key.

The package has no runtime dependency (Node's own `fetch`, `node:crypto` and `node:fs`) and imports nothing of Studium, so the MCP server and the VS Code extension both use it as it is. The token never leaves the client object that holds it: it travels in POST bodies only and appears in no message, log or URL.

Its tests talk only to a fake Moodle (`src/fake-moodle.ts`, exported as `@studium/moodle-client/fake-moodle`) that listens on the loopback address and answers as Moodle 5.3 does, plugin included.

```bash
pnpm --filter @studium/moodle-client test
```
