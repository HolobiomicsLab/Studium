// `studium-mcp moodle connect|status|disconnect` (plan 2026-11-28-connecteur-moodle-lot1, task 5). Only the fake Moodle on
// loopback; the home is a temporary STUDIUM_HOME; the token is invented and compared, never printed.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type FakeMoodle, startFakeMoodle } from '@studium/moodle-client/fake-moodle';
import { MOODLE_HELP, parseMoodleArgs, runMoodleCommand, type MoodleDeps } from './moodle-command.js';
import { cliAnswer } from './index.js';

const TOKEN = randomBytes(16).toString('hex');
const dirs: string[] = [];
let fake: FakeMoodle;
beforeEach(async () => { fake = await startFakeMoodle({ token: TOKEN }); });
afterEach(async () => { await fake.close(); for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

interface Rig { home: string; file: string; lines: string[]; opened: string[]; asked: string[]; deps: MoodleDeps }
function rig(opts: { interactive?: boolean; site?: FakeMoodle; paste?: (passport: string) => string } = {}): Rig {
  const home = mkdtempSync(join(tmpdir(), 'studium-moodle-cli-')); dirs.push(home);
  const site = opts.site ?? fake;
  const lines: string[] = []; const opened: string[] = []; const asked: string[] = [];
  const passportOf = (): string => /passport=([0-9a-f]{32})/.exec(lines.join('\n'))?.[1] ?? '';
  return {
    home, lines, opened, asked,
    file: join(home, 'moodle', `127.0.0.1_${new URL(site.url).port}.json`),
    deps: {
      env: { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: '1' }, home: '/nonexistent-home',
      interactive: opts.interactive ?? true,
      askHidden: async (question: string) => { asked.push(question); return (opts.paste ?? (p => site.tokenAddress(p, 'teacher')))(passportOf()); },
      openBrowser: (url: string) => { opened.push(url); },
      print: (line: string) => { lines.push(line); },
    },
  };
}
const allText = (r: Rig): string => r.lines.join('\n');

describe('parseMoodleArgs', () => {
  it('reads a verb, an address and the options', () => {
    expect(parseMoodleArgs(['connect', 'http://127.0.0.1:1', '--no-browser'])).toEqual({ verb: 'connect', site: 'http://127.0.0.1:1', noBrowser: true, check: false });
    expect(parseMoodleArgs(['status', '--check'])).toEqual({ verb: 'status', site: undefined, noBrowser: false, check: true });
  });
  it.each([
    [[], 'give a verb'],
    [['frobnicate'], 'unknown'],
    [['connect'], 'address'],
    [['connect', 'a', 'b'], 'one address'],
    [['connect', 'a', '--bogus'], 'unknown option'],
    [['disconnect'], 'address'],
  ])('refuses %j', (argv, word) => {
    expect(() => parseMoodleArgs(argv as string[])).toThrow(word);
  });
});

describe('moodle connect', () => {
  it('connects, names site, person, release, file and 12 weeks, keeps the token in a 0600 file only', async () => {
    const r = rig();
    expect(await runMoodleCommand(parseMoodleArgs(['connect', fake.url, '--no-browser']), r.deps)).toBe(0);
    const text = allText(r);
    expect(text).toContain(fake.url);
    expect(text).toContain('Tessa Teacher');
    expect(text).toContain('5.3.1');
    expect(text).toContain(r.file);
    expect(text).toContain('12 weeks');
    expect(existsSync(r.file)).toBe(true);
    expect(statSync(r.file).mode & 0o777).toBe(0o600);
    expect(text.includes(TOKEN)).toBe(false);
    expect(r.asked).toHaveLength(1);
    expect(r.asked[0]!.includes(TOKEN)).toBe(false);
  });

  it('opens the browser on the launch address, unless --no-browser', async () => {
    const r = rig();
    expect(await runMoodleCommand(parseMoodleArgs(['connect', fake.url]), r.deps)).toBe(0);
    expect(r.opened).toHaveLength(1);
    expect(r.opened[0]).toContain('/admin/tool/mobile/launch.php?');
    expect(r.opened[0]).toContain('confirmed=1');
    const quiet = rig();
    await runMoodleCommand(parseMoodleArgs(['connect', fake.url, '--no-browser']), quiet.deps);
    expect(quiet.opened).toEqual([]);
    expect(allText(quiet)).toContain('/admin/tool/mobile/launch.php?');
  });

  it('writes nothing and asks nothing when there is no terminal', async () => {
    const r = rig({ interactive: false });
    expect(await runMoodleCommand(parseMoodleArgs(['connect', fake.url]), r.deps)).toBe(1);
    expect(r.asked).toEqual([]);
    expect(existsSync(join(r.home, 'moodle'))).toBe(false);
    expect(fake.requests).toEqual([]);
  });

  it('refuses the address of another attempt, with one line and nothing written', async () => {
    const r = rig({ paste: () => fake.tokenAddress(randomBytes(16).toString('hex'), 'teacher') });
    expect(await runMoodleCommand(parseMoodleArgs(['connect', fake.url, '--no-browser']), r.deps)).toBe(1);
    expect(existsSync(r.file)).toBe(false);
    expect(allText(r).includes(TOKEN)).toBe(false);
    expect(r.lines.at(-1)).toMatch(/another|different|attempt/i);
  });

  it('says so when the mobile service is off', async () => {
    const off = await startFakeMoodle({ token: TOKEN, mobileService: false });
    try {
      const r = rig({ site: off });
      expect(await runMoodleCommand(parseMoodleArgs(['connect', off.url, '--no-browser']), r.deps)).toBe(1);
      expect(r.lines).toHaveLength(1);
      expect(r.lines[0]).toContain('mobile service');
      expect(r.asked).toEqual([]);
    } finally { await off.close(); }
  });

  it('refuses http on a non-loopback address in one line, without a request', async () => {
    const r = rig();
    expect(await runMoodleCommand(parseMoodleArgs(['connect', 'http://moodle.example.edu']), r.deps)).toBe(1);
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]).toMatch(/https/);
    expect(r.asked).toEqual([]);
  });

  it('with typeoflogin 1 says Studium never asks for a password, then takes the browser path', async () => {
    const pw = await startFakeMoodle({ token: TOKEN, typeoflogin: 1 });
    try {
      const r = rig({ site: pw });
      expect(await runMoodleCommand(parseMoodleArgs(['connect', pw.url]), r.deps)).toBe(0);
      const text = allText(r);
      expect(text).toMatch(/password/i);
      expect(text.indexOf('password')).toBeLessThan(text.indexOf('launch.php'));
      expect(r.opened).toHaveLength(1);
    } finally { await pw.close(); }
  });
});

describe('moodle status and disconnect', () => {
  it('status lists the connected sites without a request, --check makes one', async () => {
    const r = rig();
    await runMoodleCommand(parseMoodleArgs(['connect', fake.url, '--no-browser']), r.deps);
    r.lines.length = 0; const before = fake.requests.length;
    expect(await runMoodleCommand(parseMoodleArgs(['status']), r.deps)).toBe(0);
    expect(fake.requests.length).toBe(before);
    expect(allText(r)).toContain('Tessa Teacher');
    r.lines.length = 0;
    expect(await runMoodleCommand(parseMoodleArgs(['status', '--check']), r.deps)).toBe(0);
    expect(fake.requests.length).toBeGreaterThan(before);
    expect(allText(r)).toMatch(/working/i);
    fake.setToken('expired'); r.lines.length = 0;
    expect(await runMoodleCommand(parseMoodleArgs(['status', '--check']), r.deps)).toBe(1);
    expect(allText(r)).toMatch(/expired/i);
    expect(allText(r).includes(TOKEN)).toBe(false);
  });

  it('status with no site says so and makes no request', async () => {
    const r = rig();
    expect(await runMoodleCommand(parseMoodleArgs(['status']), r.deps)).toBe(0);
    expect(allText(r)).toMatch(/no moodle site/i);
    expect(fake.requests).toEqual([]);
  });

  it('disconnect removes the file and says how to revoke, and that the Moodle app is affected', async () => {
    const r = rig();
    await runMoodleCommand(parseMoodleArgs(['connect', fake.url, '--no-browser']), r.deps);
    r.lines.length = 0;
    expect(await runMoodleCommand(parseMoodleArgs(['disconnect', fake.url]), r.deps)).toBe(0);
    expect(existsSync(r.file)).toBe(false);
    const text = allText(r);
    expect(text).toMatch(/Security keys/);
    expect(text).toMatch(/Moodle app/);
    expect(text.includes(TOKEN)).toBe(false);
    expect(await runMoodleCommand(parseMoodleArgs(['disconnect', fake.url]), r.deps)).toBe(1);
  });
});

describe('help', () => {
  it('the top-level help mentions moodle connect, and so does the verb help', () => {
    expect(cliAnswer(['--help'])).toContain('moodle connect');
    expect(MOODLE_HELP).toContain('moodle connect');
  });
});
