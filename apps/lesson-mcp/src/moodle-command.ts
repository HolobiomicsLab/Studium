// `studium-mcp moodle connect|status|disconnect <site>` (plan 2026-11-28-connecteur-moodle-lot1, task 5): the person
// connects Studium to their own Moodle account from a terminal. The connect flow itself is in @studium/moodle-client
// (beginConnect, finishConnect); this file only prints and asks. The pasted address holds the token: it is read
// without echo, goes straight to finishConnect and is never printed, stored by this file or put in an error line.
// It follows import.ts: parse, run with injected deps, a thin entry that reads the process.
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import {
  beginConnect, finishConnect, finishPluginConnect, getPluginPublicInfo, getSiteInfo, MoodleError, MoodleSiteStore, moodleStoreRoot, normalizeSiteUrl, revokeToken,
  type PluginStart, type SiteSummary,
} from '@studium/moodle-client';
import { resolvePersistence, shownText } from '@studium/lesson-session-host';

export type MoodleVerb = 'connect' | 'status' | 'disconnect';
/** mobile is present (true) only when --mobile was given: it forces lot 1's route on a site that has the plugin. */
export interface MoodleArgs { verb: MoodleVerb; site: string | undefined; noBrowser: boolean; check: boolean; mobile?: boolean }
export interface MoodleDeps {
  env: Readonly<Record<string, string | undefined>>;
  home: string;
  /** Standard input is a terminal: only then can the person paste the address. */
  interactive: boolean;
  /** Reads one line without showing it; what it returns holds the token and is never printed. */
  askHidden: (question: string) => Promise<string>;
  openBrowser: (url: string) => void | Promise<void>;
  print: (line: string) => void;
  fetch?: typeof fetch;
  /** The person cancelled (SIGINT): the plugin route stops waiting and saves nothing. */
  signal?: AbortSignal;
  /** How long the plugin route waits for the confirmation in the browser; the client's default when absent. */
  timeoutMs?: number;
}

/** How every text tells a person to run a moodle command (trial report 2026-11-29, point 1): the npx form works whether
 *  or not studium-mcp is on the PATH, and Studium cannot tell from inside whether it is (a server started by
 *  `npx -y studium-mcp`, by VS Code's bundle or from a checkout runs the same code). */
export const MOODLE_CLI = 'npx -y studium-mcp moodle';

export const MOODLE_HELP = `studium-mcp moodle: connect Studium to your own Moodle account, so your assistant can read your courses

Usage
  npx -y studium-mcp moodle connect <site> [--no-browser] [--mobile]
  npx -y studium-mcp moodle status [<site>] [--check]
  npx -y studium-mcp moodle disconnect <site>

  site          the address of your Moodle site, for example https://moodle.example.edu
  --no-browser  print the address to open instead of opening your browser
  --mobile      use Moodle's mobile sign-in (read only) even if the site has the Studium plugin
  --check       ask the site whether the connection still works

On a site that has the Studium plugin, connect opens the plugin's own page in your browser: you sign in
to Moodle there, check the code shown here against the code on the page, and confirm. Nothing is pasted
and Studium never sees your password. The plugin lets Studium add hidden items to courses you edit.
disconnect then revokes this key at Moodle.

Without the plugin, connect opens Moodle's own sign-in page in your browser: you sign in there (Studium
never sees your password). Moodle then shows a link that starts with moodlemobile://token=: copy it and
paste it at the hidden prompt. Studium only reads; nothing is written to Moodle.

In both cases the key is kept in a private file of your Studium folder and is never shown to the assistant.
`;

const VERBS: readonly string[] = ['connect', 'status', 'disconnect'];

/** The command line after `moodle`; one line of error for anything it cannot read. */
export function parseMoodleArgs(argv: readonly string[]): MoodleArgs {
  let verb: string | undefined; let site: string | undefined; let noBrowser = false; let check = false; let mobile = false;
  for (const arg of argv) {
    if (arg === '--mobile') { mobile = true; continue; }
    if (arg === '--no-browser') { noBrowser = true; continue; }
    if (arg === '--check') { check = true; continue; }
    if (arg.startsWith('-')) throw new Error(`unknown option ${arg}; see ${MOODLE_CLI} --help`);
    if (verb === undefined) {
      if (!VERBS.includes(arg)) throw new Error(`unknown verb ${arg}; see ${MOODLE_CLI} --help`);
      verb = arg; continue;
    }
    if (site !== undefined) throw new Error('give one address at most');
    site = arg;
  }
  if (verb === undefined) throw new Error(`give a verb: connect, status or disconnect; see ${MOODLE_CLI} --help`);
  if (site === undefined && verb !== 'status') throw new Error(`give the address of your Moodle site; see ${MOODLE_CLI} --help`);
  return { verb: verb as MoodleVerb, site, noBrowser, check, ...(mobile ? { mobile } : {}) };
}

/** One line for a failure: a MoodleError's message already names the site and never a token or a pasted text. */
function errorLine(error: unknown): string {
  if (error instanceof MoodleError) return shownText(error.message, 400);
  return 'Could not complete this: ' + shownText(error instanceof Error ? error.message : String(error), 300);
}

function summaryLines(s: SiteSummary): string[] {
  const lines = [`${shownText(s.siteName, 200)}  ${shownText(s.siteUrl, 300)}`, `  signed in as ${shownText(s.fullname, 200)} (${shownText(s.username, 100)}), Moodle ${shownText(s.release, 100)}`];
  if (s.route === 'plugin') lines.push('  route: Studium plugin');
  if (s.missingFunctions.length > 0) lines.push(`  this site does not offer: ${s.missingFunctions.join(', ')}`);
  return lines;
}

function storeOf(deps: MoodleDeps): MoodleSiteStore {
  return new MoodleSiteStore(moodleStoreRoot(resolvePersistence(deps.env, deps.home).home));
}

async function connect(args: MoodleArgs, deps: MoodleDeps): Promise<number> {
  const { print } = deps;
  // Before any request: the route is not known yet, and a site without the plugin needs a person to paste the address.
  if (!deps.interactive) {
    print('Nothing was done: this is not a terminal, so there is no one to paste the address. Run the command in a terminal, or use "Studium: Connect a Moodle site" in VS Code.');
    return 1;
  }
  const start = await beginConnect(args.site ?? '', deps.fetch, { route: args.mobile === true ? 'mobile' : 'auto' });
  if (start.route === 'plugin') return connectWithPlugin(start, args, deps);
  if (args.mobile !== true && await pluginConnectOff(start.siteUrl, deps)) print(PLUGIN_CONNECT_OFF);
  if (start.config.typeoflogin === 1) {
    print('This site lets people sign in with a password. Studium never asks for your password: sign in on the Moodle page that opens, as you do for the Moodle app.');
    print('The page below may show "Plugin not enabled or configured." (in French, "Plugin inactif ou pas configuré."). If it does, sign out of Moodle if you are signed in, then choose "Log in" ("Connexion") at the top right and sign in: Moodle then shows the page with the link.');
  }
  print(`Site: ${shownText(start.config.sitename, 200)} (${shownText(start.siteUrl, 300)})`);
  print('Sign in on this page, then copy the link that starts with moodlemobile://token= (right-click the "Click here if the app does not open automatically" link; on a Moodle in French, "Cliquez ici si l\'app ne s\'ouvre pas automatiquement"):');
  print(start.launch);
  if (!args.noBrowser) {
    try { deps.openBrowser(start.launch); print('Opening your browser. If it does not open, open the address above in your browser.'); }
    catch { print('Could not open a browser: open the address above in your browser.'); }
  }
  let pasted: string;
  try { pasted = await deps.askHidden('Paste the link here (nothing is shown): '); }
  catch (error) {
    if (error instanceof PromptCancelled) { print('Cancelled: nothing was saved.'); return CANCELLED_EXIT; }
    throw error;
  }
  const { summary, file } = await finishConnect(start, pasted, storeOf(deps), deps.fetch);
  print('Connected.');
  for (const line of summaryLines(summary)) print(line);
  print(`The key is kept in ${shownText(file, 1000)} (readable by you only). Moodle keeps it for 12 weeks by default: after that, connect again.`);
  print('Studium only reads; nothing is written to Moodle. It is the same key as your Moodle app uses.');
  return 0;
}

/** The line said when the site has the plugin but its connection switch is off, so connect fell back to the mobile route (e2e F9). */
export const PLUGIN_CONNECT_OFF = 'This site has the Studium plugin, but its administrators switched connections off: Studium connects through Moodle\'s mobile sign-in instead, for reading only.';

/** The site has the plugin with « Allow Studium to connect » off. Read again after beginConnect chose the mobile route,
 *  best effort: a failure here says nothing and changes nothing. */
async function pluginConnectOff(siteUrl: string, deps: MoodleDeps): Promise<boolean> {
  try {
    const plugin = await getPluginPublicInfo(siteUrl, deps.fetch);
    return plugin !== null && !plugin.connectEnabled;
  } catch { return false; }
}

/** How a person revokes a key of the plugin's service by hand (e2e repairs, docs item b): not under Preferences,
 *  Security keys, which Moodle shows only to people allowed to create web service keys. */
function revokeByHand(siteUrl: string): string {
  return `To revoke it by hand: sign in to Moodle and open ${shownText(siteUrl, 300)}/local/studium/keys.php, « Your Studium connections on this site »; ` +
    "or ask the site's administrators, who revoke it under Site administration, Server, Web services, Manage tokens. " +
    "Moodle's Preferences, Security keys page does not list it unless you are allowed to create web service keys.";
}

/** The plugin route: no pasting, so no terminal is needed once the route is known (see the note in connect). */
async function connectWithPlugin(start: PluginStart, args: MoodleArgs, deps: MoodleDeps): Promise<number> {
  const { print } = deps;
  print(`Site: ${shownText(start.config.sitename, 200)} (${shownText(start.siteUrl, 300)})`);
  print(`This site has the Studium plugin: confirm on its page; it shows the code ${start.code}. Check that it is the same.`);
  const open = async (url: string): Promise<void> => {
    print('The connection page:');
    print(url);
    print('Waiting for your confirmation in the browser (Ctrl+C to cancel).');
    if (args.noBrowser) return;
    try { await deps.openBrowser(url); print('Opening your browser. If it does not open, open the address above in your browser.'); }
    catch { print('Could not open a browser: open the address above in your browser.'); }
  };
  const { summary, file, previousKey } = await finishPluginConnect(start, storeOf(deps), {
    open,
    ...(deps.signal === undefined ? {} : { signal: deps.signal }),
    ...(deps.timeoutMs === undefined ? {} : { timeoutMs: deps.timeoutMs }),
    ...(deps.fetch === undefined ? {} : { fetch: deps.fetch }),
  });
  print('Connected.');
  for (const line of summaryLines(summary)) print(line);
  print(`The key is kept in ${shownText(file, 1000)} (readable by you only). Moodle keeps it for 12 weeks by default: after that, connect again.`);
  print('It is the key of the Studium plugin\'s own service: disconnect revokes it at Moodle. Your Moodle app is not affected.');
  // Review m6: the key this connection replaced.
  if (previousKey === 'revoked') print('The previous key of this connection was revoked at Moodle.');
  if (previousKey === 'gone') print('The previous key of this connection had already been dropped by Moodle.');
  if (previousKey === 'not_revoked') {
    print('Studium could not revoke the previous key of this connection at Moodle: it may still be live until it expires. ' + revokeByHand(start.siteUrl));
  }
  return 0;
}

async function status(args: MoodleArgs, deps: MoodleDeps): Promise<number> {
  const { print } = deps;
  const store = storeOf(deps);
  let sites = store.list();
  if (args.site !== undefined) { const wanted = normalizeSiteUrl(args.site); sites = sites.filter(s => s.siteUrl === wanted); }
  if (sites.length === 0) { print(`No Moodle site is connected. Connect one with: ${MOODLE_CLI} connect <site>`); return 0; }
  let failed = false;
  for (const s of sites) {
    for (const line of summaryLines(s)) print(line);
    if (!args.check) continue;
    const opened = store.open(s.siteUrl, deps.fetch);
    try {
      if (opened === null) throw new MoodleError('moodle_error', 'The saved connection cannot be read.');
      await getSiteInfo(opened.client);
      print('  the connection is working.');
    } catch (error) { failed = true; print(`  not working: ${errorLine(error)}`); }
  }
  return failed ? 1 : 0;
}

async function disconnect(args: MoodleArgs, deps: MoodleDeps): Promise<number> {
  const { print } = deps;
  const site = normalizeSiteUrl(args.site ?? '');
  const store = storeOf(deps);
  if (store.summary(site)?.route === 'plugin') {
    // Amendment A2: only this connection's own key is revoked, then the file goes whatever the answer.
    let revoked = 'could not revoke it at Moodle';
    try {
      const opened = store.open(site, deps.fetch);
      if (opened !== null) {
        const count = await revokeToken(opened.client);
        revoked = count > 0 ? 'Revoked the key at Moodle' : 'Moodle had already dropped the key (nothing left to revoke)';
      }
    } catch (error) { revoked = `could not revoke it at Moodle: ${errorLine(error)}`; }
    store.remove(site);
    print(`Removed the saved key for ${shownText(site, 300)}.`);
    if (revoked.startsWith('could not')) {
      print(`${revoked[0]!.toUpperCase()}${revoked.slice(1)}. ${revokeByHand(site)}`);
    } else print(`${revoked}.`);
    return 0;
  }
  if (!store.remove(site)) { print(`No connection to ${shownText(site, 300)} was saved: nothing was removed.`); return 1; }
  print(`Removed the saved key for ${shownText(site, 300)}.`);
  print('Studium cannot revoke the key at Moodle. To revoke it there: sign in to Moodle, Preferences, Security keys, and reset the key of the Moodle mobile web service.');
  print('Moodle gives your Moodle app the same key: resetting it signs the Moodle app out too.');
  return 0;
}

/** Runs the command; the exit code: 0 done, 1 nothing was done or a check failed, CANCELLED_EXIT the person cancelled. */
export async function runMoodleCommand(args: MoodleArgs, deps: MoodleDeps): Promise<number> {
  try {
    if (args.verb === 'connect') return await connect(args, deps);
    if (args.verb === 'status') return await status(args, deps);
    return await disconnect(args, deps);
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') { deps.print('Cancelled: nothing was saved.'); return CANCELLED_EXIT; }
    deps.print(errorLine(error));
    return 1;
  }
}

const CTRL_C = String.fromCharCode(3);
const CTRL_D = String.fromCharCode(4);
const ESC = String.fromCharCode(27);
const DELETE = String.fromCharCode(127);

/** The person cancelled the prompt (Ctrl+C, Ctrl+D, or standard input ended before anything was typed). */
export class PromptCancelled extends Error {
  constructor() { super('cancelled'); this.name = 'PromptCancelled'; }
}

/** The exit code of a connect the person cancelled at the prompt (as a shell gives for Ctrl+C). */
export const CANCELLED_EXIT = 130;

/** The streams the hidden prompt reads and writes: process.stdin and process.stdout, or a test's. */
export interface HiddenPromptIO {
  input: NodeJS.EventEmitter & { resume(): unknown; pause(): unknown; setRawMode?: (mode: boolean) => unknown; isRaw?: boolean };
  output: { write(text: string): unknown };
}

/** Reads a line from the terminal without echo (raw mode). A newline before anything is typed is skipped (a paste
 *  that starts with one); the first newline after it ends the line. Escape sequences (arrow keys, bracketed-paste
 *  marks) and other control keys do not enter the line. Ctrl+C or Ctrl+D rejects with PromptCancelled; the end of
 *  the input gives what was typed (PromptCancelled when nothing was); an input error rejects. Raw mode is always
 *  put back as it was. */
export function askHiddenOnTerminal(question: string, io: HiddenPromptIO = { input: process.stdin, output: process.stdout }): Promise<string> {
  const { input, output } = io;
  output.write(question);
  return new Promise((accept, reject) => {
    let line = '';
    // 0: text; 1: after ESC; 2: inside a CSI sequence (ESC [ ... final byte); 3: after ESC O (one more key).
    let escape = 0;
    let settled = false;
    const wasRaw = input.isRaw === true;
    const finish = (settle: () => void): void => {
      if (settled) return;
      settled = true;
      input.off('data', onData); input.off('end', onEnd); input.off('error', onError);
      try { input.setRawMode?.(wasRaw); } catch { /* the terminal is gone: nothing to restore */ }
      try { input.pause(); output.write('\n'); } finally { settle(); }
    };
    const onData = (chunk: Buffer | string): void => {
      for (const ch of typeof chunk === 'string' ? chunk : chunk.toString('utf8')) {
        const code = ch.codePointAt(0)!;
        if (escape === 1) { escape = ch === '[' ? 2 : ch === 'O' ? 3 : 0; continue; }
        if (escape === 2) { if (code >= 0x40 && code <= 0x7e) escape = 0; continue; }
        if (escape === 3) { escape = 0; continue; }
        if (ch === ESC) { escape = 1; continue; }
        if (ch === CTRL_C || ch === CTRL_D) return finish(() => reject(new PromptCancelled()));
        if (ch === '\r' || ch === '\n') { if (line.trim() !== '') return finish(() => accept(line)); line = ''; continue; }
        if (ch === DELETE || ch === '\b') { line = [...line].slice(0, -1).join(''); continue; }
        if (code < 0x20 || (code >= 0x80 && code < 0xa0)) continue;
        line += ch;
      }
    };
    const onEnd = (): void => finish(() => (line.trim() !== '' ? accept(line) : reject(new PromptCancelled())));
    const onError = (): void => finish(() => reject(new Error('the terminal could not be read')));
    try { input.setRawMode?.(true); } catch { /* not a terminal after all: the line is still read */ }
    input.on('data', onData); input.on('end', onEnd); input.on('error', onError);
    input.resume();
  });
}

/** The program and argv that open `url` in the person's browser. No shell on any platform: on win32 `cmd /c start`
 *  would read each `&` of the launch address as a command separator (and `^`, `%` as its own syntax), so the
 *  address goes, as one argument, to url.dll's FileProtocolHandler, by its absolute path (a rundll32.exe in the
 *  current folder is never the one run). */
export function browserCommand(url: string, platform: NodeJS.Platform = process.platform,
  env: Readonly<Record<string, string | undefined>> = process.env): { command: string; args: string[]; shell: false } {
  if (platform === 'win32') {
    const systemRoot = env['SystemRoot'] ?? env['SYSTEMROOT'] ?? 'C:\\Windows';
    return { command: `${systemRoot}\\System32\\rundll32.exe`, args: ['url.dll,FileProtocolHandler', url], shell: false };
  }
  return { command: platform === 'darwin' ? 'open' : 'xdg-open', args: [url], shell: false };
}

function openInBrowser(url: string): void {
  const { command, args, shell } = browserCommand(url);
  const child = spawn(command, args, { stdio: 'ignore', detached: true, shell, windowsHide: true });
  child.on('error', () => { /* the address is printed: the person opens it */ });
  child.unref();
}

/** The `moodle` command of the CLI. A usage error is one line on standard error and exit 2. */
export async function runMoodle(argv: readonly string[]): Promise<void> {
  if (argv.includes('--help') || argv.includes('-h')) { process.stdout.write(MOODLE_HELP); return; }
  let args: MoodleArgs;
  try { args = parseMoodleArgs(argv); }
  catch (error) { process.stderr.write(`studium-mcp moodle: ${error instanceof Error ? error.message : String(error)}\n`); process.exitCode = 2; return; }
  const controller = new AbortController();
  const onSigint = (): void => controller.abort();
  process.once('SIGINT', onSigint);
  process.exitCode = await runMoodleCommand(args, {
    env: process.env, home: homedir(), interactive: process.stdin.isTTY === true,
    askHidden: question => askHiddenOnTerminal(question),
    openBrowser: openInBrowser,
    print: line => process.stdout.write(`${line}\n`),
    signal: controller.signal,
  });
  process.off('SIGINT', onSigint);
}
