// The hidden prompt of `studium-mcp moodle connect` (review finding 6), over injected streams: what is typed is never
// echoed, a paste with a newline before or after it is taken, arrow keys and other escape sequences do not enter the
// line, Ctrl+C and Ctrl+D cancel (their own message and exit code, not "this is not the address"), the end or an error
// of standard input settles the prompt, and raw mode is always restored.
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { type FakeMoodle, startFakeMoodle } from '@studium/moodle-client/fake-moodle';
import { CANCELLED_EXIT, PromptCancelled, askHiddenOnTerminal, parseMoodleArgs, runMoodleCommand, type MoodleDeps } from './moodle-command.js';

class FakeInput extends EventEmitter {
  isTTY = true;
  isRaw = false;
  modes: boolean[] = [];
  setRawMode(mode: boolean): this { this.isRaw = mode; this.modes.push(mode); return this; }
  resume(): this { return this; }
  pause(): this { return this; }
  type(...chunks: string[]): void { for (const c of chunks) this.emit('data', Buffer.from(c, 'utf8')); }
}

function prompt() {
  const input = new FakeInput();
  const written: string[] = [];
  const answer = askHiddenOnTerminal('Paste: ', { input, output: { write: (s: string) => { written.push(s); return true; } } });
  // Settled either way, so a test can look at the streams after it.
  const settled = answer.then((value) => ({ value, error: undefined as unknown }), (error: unknown) => ({ value: undefined, error }));
  return { input, written, settled };
}

describe('askHiddenOnTerminal', () => {
  it('reads a line without echo and restores raw mode', async () => {
    const p = prompt();
    p.input.type('moodle', 'mobile\r');
    expect((await p.settled).value).toBe('moodlemobile');
    expect(p.written.join('')).toContain('Paste: ');
    expect(p.written.join('')).not.toContain('moodle');
    expect(p.input.modes).toEqual([true, false]);
    expect(p.input.listenerCount('data') + p.input.listenerCount('end') + p.input.listenerCount('error')).toBe(0);
  });

  it.each([['\nabc\n'], ['\r\nabc\r\n'], ['abc\n'], ['\n\n  abc']])('takes the paste %j', async (paste) => {
    const p = prompt();
    p.input.type(paste);
    if (!/abc[\r\n]/.test(paste)) p.input.type('\r');
    expect((await p.settled).value?.trim()).toBe('abc');
  });

  it('keeps arrow keys, bracketed paste marks and other control keys out of the line, and honours backspace', async () => {
    const p = prompt();
    p.input.type('ab\x1b[D', 'c\x1bOA', '\x1b[200~d\x1b[201~', '\x1b', '[3~', 'e\tf', 'x\x7f', '\r');
    expect((await p.settled).value).toBe('abcdef');
  });

  it.each([['Ctrl+C', '\x03'], ['Ctrl+D', '\x04']])('%s cancels, and raw mode is restored', async (_name, key) => {
    const p = prompt();
    p.input.type('abc', key);
    const { error } = await p.settled;
    expect(error).toBeInstanceOf(PromptCancelled);
    expect(p.input.isRaw).toBe(false);
  });

  it('settles when standard input ends: the line typed so far, or cancelled when there is none', async () => {
    const some = prompt();
    some.input.type('abc');
    some.input.emit('end');
    expect((await some.settled).value).toBe('abc');
    const none = prompt();
    none.input.emit('end');
    expect((await none.settled).error).toBeInstanceOf(PromptCancelled);
    expect(none.input.isRaw).toBe(false);
  });

  it('settles on an error of standard input, and restores raw mode', async () => {
    const p = prompt();
    p.input.type('abc');
    p.input.emit('error', new Error('EIO'));
    const { error } = await p.settled;
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(PromptCancelled);
    expect(p.input.isRaw).toBe(false);
  });
});

describe('moodle connect, prompt cancelled or password sign-in', () => {
  const TOKEN = randomBytes(16).toString('hex');
  const dirs: string[] = [];
  let fake: FakeMoodle;
  beforeEach(async () => { fake = await startFakeMoodle({ token: TOKEN, typeoflogin: 1 }); });
  afterEach(async () => { await fake.close(); for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

  function deps(askHidden: MoodleDeps['askHidden'], lines: string[]): MoodleDeps {
    const home = mkdtempSync(join(tmpdir(), 'studium-moodle-prompt-')); dirs.push(home);
    return { env: { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: '1' }, home: '/nonexistent-home', interactive: true, askHidden,
      openBrowser: () => {}, print: (l: string) => { lines.push(l); } };
  }

  it('a cancelled prompt says so, with its own exit code, and never "not the address"', async () => {
    const lines: string[] = [];
    const code = await runMoodleCommand(parseMoodleArgs(['connect', fake.url, '--no-browser']), deps(async () => { throw new PromptCancelled(); }, lines));
    expect(code).toBe(CANCELLED_EXIT);
    expect(CANCELLED_EXIT).not.toBe(0);
    expect(CANCELLED_EXIT).not.toBe(1);
    expect(lines.at(-1)).toMatch(/cancel/i);
    expect(lines.join('\n')).not.toMatch(/not the address/i);
  });

  it('with typeoflogin 1, says to sign out of Moodle in the browser first when already signed in', async () => {
    const lines: string[] = [];
    await runMoodleCommand(parseMoodleArgs(['connect', fake.url, '--no-browser']), deps(async () => fake.tokenAddress(/passport=([0-9a-f]{32})/.exec(lines.join('\n'))![1]!, 'teacher'), lines));
    const text = lines.join('\n');
    expect(text).toMatch(/sign out/i);
    expect(text.search(/sign out/i)).toBeLessThan(text.indexOf('launch.php'));
  });

  it('with typeoflogin 1, names the error Moodle may show first and says to sign in from that page', async () => {
    const lines: string[] = [];
    await runMoodleCommand(parseMoodleArgs(['connect', fake.url, '--no-browser']), deps(async () => fake.tokenAddress(/passport=([0-9a-f]{32})/.exec(lines.join('\n'))![1]!, 'teacher'), lines));
    const text = lines.join('\n');
    expect(text).toContain('Plugin not enabled or configured.');
    expect(text).toContain('Plugin inactif ou pas configuré.');
    expect(text).toMatch(/Log in/);
    expect(text).toMatch(/Connexion/);
    expect(text.indexOf('Plugin not enabled or configured.')).toBeLessThan(text.indexOf('launch.php'));
  });

  it('names the link to copy as a Moodle in English and a Moodle in French show it', async () => {
    const lines: string[] = [];
    await runMoodleCommand(parseMoodleArgs(['connect', fake.url, '--no-browser']), deps(async () => fake.tokenAddress(/passport=([0-9a-f]{32})/.exec(lines.join('\n'))![1]!, 'teacher'), lines));
    const text = lines.join('\n');
    expect(text).toContain('Click here if the app does not open automatically');
    expect(text).toContain("Cliquez ici si l'app ne s'ouvre pas automatiquement");
  });
});
