// `studium-mcp moodle connect|status|disconnect <site>` (plan 2026-11-28-connecteur-moodle-lot1, task 5): the person
// connects Studium to their own Moodle account from a terminal. The connect flow itself is in @studium/moodle-client
// (beginConnect, finishConnect); this file only prints and asks. The pasted address holds the token: it is read
// without echo, goes straight to finishConnect and is never printed, stored by this file or put in an error line.
// It follows import.ts: parse, run with injected deps, a thin entry that reads the process.
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import {
  beginConnect, finishConnect, getSiteInfo, MoodleError, MoodleSiteStore, moodleStoreRoot, normalizeSiteUrl,
  type SiteSummary,
} from '@studium/moodle-client';
import { resolvePersistence, shownText } from '@studium/lesson-session-host';

export type MoodleVerb = 'connect' | 'status' | 'disconnect';
export interface MoodleArgs { verb: MoodleVerb; site: string | undefined; noBrowser: boolean; check: boolean }
export interface MoodleDeps {
  env: Readonly<Record<string, string | undefined>>;
  home: string;
  /** Standard input is a terminal: only then can the person paste the address. */
  interactive: boolean;
  /** Reads one line without showing it; what it returns holds the token and is never printed. */
  askHidden: (question: string) => Promise<string>;
  openBrowser: (url: string) => void;
  print: (line: string) => void;
  fetch?: typeof fetch;
}

export const MOODLE_HELP = `studium-mcp moodle: connect Studium to your own Moodle account, so your assistant can read your courses

Usage
  npx -y studium-mcp moodle connect <site> [--no-browser]
  npx -y studium-mcp moodle status [<site>] [--check]
  npx -y studium-mcp moodle disconnect <site>

  site          the address of your Moodle site, for example https://moodle.example.edu
  --no-browser  print the address to open instead of opening your browser
  --check       ask the site whether the connection still works

connect opens Moodle's own sign-in page in your browser: you sign in there (Studium never sees your
password). Moodle then shows a link that starts with moodlemobile://token=: copy it and paste it at
the hidden prompt. The key is kept in a private file of your Studium folder and is never shown to the
assistant. Studium only reads; nothing is written to Moodle.
`;

const VERBS: readonly string[] = ['connect', 'status', 'disconnect'];

/** The command line after `moodle`; one line of error for anything it cannot read. */
export function parseMoodleArgs(argv: readonly string[]): MoodleArgs {
  let verb: string | undefined; let site: string | undefined; let noBrowser = false; let check = false;
  for (const arg of argv) {
    if (arg === '--no-browser') { noBrowser = true; continue; }
    if (arg === '--check') { check = true; continue; }
    if (arg.startsWith('-')) throw new Error(`unknown option ${arg}; see studium-mcp moodle --help`);
    if (verb === undefined) {
      if (!VERBS.includes(arg)) throw new Error(`unknown verb ${arg}; see studium-mcp moodle --help`);
      verb = arg; continue;
    }
    if (site !== undefined) throw new Error('give one address at most');
    site = arg;
  }
  if (verb === undefined) throw new Error('give a verb: connect, status or disconnect; see studium-mcp moodle --help');
  if (site === undefined && verb !== 'status') throw new Error('give the address of your Moodle site; see studium-mcp moodle --help');
  return { verb: verb as MoodleVerb, site, noBrowser, check };
}

/** One line for a failure: a MoodleError's message already names the site and never a token or a pasted text. */
function errorLine(error: unknown): string {
  if (error instanceof MoodleError) return shownText(error.message, 400);
  return 'Could not complete this: ' + shownText(error instanceof Error ? error.message : String(error), 300);
}

function summaryLines(s: SiteSummary): string[] {
  const lines = [`${shownText(s.siteName, 200)}  ${shownText(s.siteUrl, 300)}`, `  signed in as ${shownText(s.fullname, 200)} (${shownText(s.username, 100)}), Moodle ${shownText(s.release, 100)}`];
  if (s.missingFunctions.length > 0) lines.push(`  this site does not offer: ${s.missingFunctions.join(', ')}`);
  return lines;
}

function storeOf(deps: MoodleDeps): MoodleSiteStore {
  return new MoodleSiteStore(moodleStoreRoot(resolvePersistence(deps.env, deps.home).home));
}

async function connect(args: MoodleArgs, deps: MoodleDeps): Promise<number> {
  const { print } = deps;
  if (!deps.interactive) {
    print('Nothing was done: this is not a terminal, so there is no one to paste the address. Run the command in a terminal, or use "Studium: Connect a Moodle site" in VS Code.');
    return 1;
  }
  const start = await beginConnect(args.site ?? '', deps.fetch);
  if (start.config.typeoflogin === 1) {
    print('This site lets people sign in with a password. Studium never asks for your password: sign in on the Moodle page that opens, as you do for the Moodle app.');
  }
  print(`Site: ${shownText(start.config.sitename, 200)} (${shownText(start.siteUrl, 300)})`);
  print('Sign in on this page, then copy the link that starts with moodlemobile://token= (right-click the "Click here if the app does not open automatically" link):');
  print(start.launch);
  if (!args.noBrowser) {
    try { deps.openBrowser(start.launch); print('Opening your browser. If it does not open, open the address above in your browser.'); }
    catch { print('Could not open a browser: open the address above in your browser.'); }
  }
  const pasted = await deps.askHidden('Paste the link here (nothing is shown): ');
  const { summary, file } = await finishConnect(start, pasted, storeOf(deps), deps.fetch);
  print('Connected.');
  for (const line of summaryLines(summary)) print(line);
  print(`The key is kept in ${shownText(file, 1000)} (readable by you only). Moodle keeps it for 12 weeks by default: after that, connect again.`);
  print('Studium only reads; nothing is written to Moodle. It is the same key as your Moodle app uses.');
  return 0;
}

async function status(args: MoodleArgs, deps: MoodleDeps): Promise<number> {
  const { print } = deps;
  const store = storeOf(deps);
  let sites = store.list();
  if (args.site !== undefined) { const wanted = normalizeSiteUrl(args.site); sites = sites.filter(s => s.siteUrl === wanted); }
  if (sites.length === 0) { print('No Moodle site is connected. Connect one with: studium-mcp moodle connect <site>'); return 0; }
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

function disconnect(args: MoodleArgs, deps: MoodleDeps): number {
  const { print } = deps;
  const site = normalizeSiteUrl(args.site ?? '');
  if (!storeOf(deps).remove(site)) { print(`No connection to ${shownText(site, 300)} was saved: nothing was removed.`); return 1; }
  print(`Removed the saved key for ${shownText(site, 300)}.`);
  print('Studium cannot revoke the key at Moodle. To revoke it there: sign in to Moodle, Preferences, Security keys, and reset the key of the Moodle mobile web service.');
  print('Moodle gives your Moodle app the same key: resetting it signs the Moodle app out too.');
  return 0;
}

/** Runs the command; the exit code: 0 done, 1 nothing was done or a check failed. */
export async function runMoodleCommand(args: MoodleArgs, deps: MoodleDeps): Promise<number> {
  try {
    if (args.verb === 'connect') return await connect(args, deps);
    if (args.verb === 'status') return await status(args, deps);
    return disconnect(args, deps);
  } catch (error) {
    deps.print(errorLine(error));
    return 1;
  }
}

const CTRL_C = String.fromCharCode(3);
const CTRL_D = String.fromCharCode(4);
const DELETE = String.fromCharCode(127);

/** Reads a line from the terminal without echo (raw mode); Ctrl+C or Ctrl+D ends it. */
function askHiddenOnTerminal(question: string): Promise<string> {
  const input = process.stdin;
  process.stdout.write(question);
  return new Promise((accept, reject) => {
    let line = '';
    const done = (finish: () => void): void => {
      input.off('data', onData); input.setRawMode(false); input.pause(); process.stdout.write('\n'); finish();
    };
    const onData = (chunk: Buffer): void => {
      for (const ch of chunk.toString('utf8')) {
        if (ch === '\r' || ch === '\n') return done(() => accept(line));
        if (ch === CTRL_C || ch === CTRL_D) return done(() => reject(new Error('cancelled')));
        if (ch === DELETE || ch === '\b') line = line.slice(0, -1);
        else line += ch;
      }
    };
    input.setRawMode(true); input.resume(); input.on('data', onData);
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
  process.exitCode = await runMoodleCommand(args, {
    env: process.env, home: homedir(), interactive: process.stdin.isTTY === true,
    // A cancelled prompt gives an empty line, which finishConnect refuses as not an address.
    askHidden: async question => { try { return await askHiddenOnTerminal(question); } catch { return ''; } },
    openBrowser: openInBrowser,
    print: line => process.stdout.write(`${line}\n`),
  });
}
