// `studium-mcp moodle` on the plugin route (plan 2026-11-28-connecteur-moodle-lots2-3, task S5). Only the fake Moodle with
// the plugin, on loopback; the home is a temporary STUDIUM_HOME; the keys are invented, compared and never printed.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type FakeMoodle, startFakeMoodle } from '@studium/moodle-client/fake-moodle';
import { MoodleSiteStore, moodleStoreRoot } from '@studium/moodle-client';
import { CANCELLED_EXIT, MOODLE_HELP, parseMoodleArgs, runMoodleCommand, type MoodleDeps } from './moodle-command.js';

const TOKEN = randomBytes(16).toString('hex');
const PLUGIN = randomBytes(16).toString('hex');
const dirs: string[] = [];
const extra: FakeMoodle[] = [];
let fake: FakeMoodle;
beforeEach(async () => { fake = await startFakeMoodle({ token: TOKEN, plugin: {}, pluginToken: PLUGIN }); });
afterEach(async () => {
  await fake.close().catch(() => undefined);
  for (const f of extra.splice(0)) await f.close().catch(() => undefined);
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

interface Rig { home: string; file: (site?: FakeMoodle) => string; lines: string[]; opened: string[]; asked: string[]; deps: MoodleDeps }
function rig(opts: { interactive?: boolean; site?: FakeMoodle; open?: (url: string) => void | Promise<void>; onPrint?: (line: string) => void } = {}): Rig {
  const home = mkdtempSync(join(tmpdir(), 'studium-moodle-cli-plugin-')); dirs.push(home);
  const site = opts.site ?? fake;
  const lines: string[] = []; const opened: string[] = []; const asked: string[] = [];
  const passportOf = (): string => /passport=([0-9a-f]{32})/.exec(lines.join('\n'))?.[1] ?? '';
  return {
    home, lines, opened, asked,
    file: (s = site) => join(home, 'moodle', `127.0.0.1_${new URL(s.url).port}.json`),
    deps: {
      env: { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: '1' }, home: '/nonexistent-home',
      interactive: opts.interactive ?? true,
      askHidden: async (question: string) => { asked.push(question); return site.tokenAddress(passportOf(), 'teacher'); },
      openBrowser: (url: string) => { opened.push(url); return (opts.open ?? ((u: string) => site.approveConnect(u, 'teacher').then(() => undefined)))(url); },
      print: (line: string) => { lines.push(line); opts.onPrint?.(line); },
    },
  };
}
const allText = (r: Rig): string => r.lines.join('\n');
const holdsNoKey = (text: string): boolean => !text.includes(PLUGIN) && !text.includes(TOKEN);
const run = (argv: string[], r: Rig): Promise<number> => runMoodleCommand(parseMoodleArgs(argv), r.deps);

describe('parseMoodleArgs --mobile', () => {
  it('reads --mobile, and leaves it out of the arguments when it is not given', () => {
    expect(parseMoodleArgs(['connect', 'http://127.0.0.1:1', '--mobile'])).toMatchObject({ verb: 'connect', mobile: true });
    expect(parseMoodleArgs(['connect', 'http://127.0.0.1:1'])).not.toHaveProperty('mobile');
  });
  it('the help names --mobile and the plugin, and says Studium only reads for sites without it', () => {
    expect(MOODLE_HELP).toContain('--mobile');
    expect(MOODLE_HELP).toMatch(/Studium plugin/);
    expect(MOODLE_HELP).toMatch(/without the (Studium )?plugin/i);
  });
});

describe('moodle connect, plugin route', () => {
  it('connects through the plugin: the code, the route, a 0600 file, no hidden prompt, no key printed', async () => {
    const r = rig();
    expect(await run(['connect', fake.url], r)).toBe(0);
    const text = allText(r);
    expect(text).toMatch(/This site has the Studium plugin/);
    const code = /\b([0-9A-F]{4}-[0-9A-F]{4})\b/.exec(text)?.[1];
    expect(code).toBeDefined();
    expect(text).toContain('route: Studium plugin');
    expect(text).toContain('Tessa Teacher');
    expect(text).toContain('12 weeks');
    expect(r.asked).toEqual([]);
    expect(r.opened).toHaveLength(1);
    expect(r.opened[0]).toContain('/local/studium/connect.php?');
    expect(statSync(r.file()).mode & 0o777).toBe(0o600);
    expect((JSON.parse(readFileSync(r.file(), 'utf8')) as { route: string }).route).toBe('plugin');
    expect(holdsNoKey(text + fake.callbacks.join(' '))).toBe(true);
  });

  it('shows the code the person will see on the plugin page, before opening anything', async () => {
    const r = rig();
    await run(['connect', fake.url], r);
    const state = new URL(r.opened[0]!).searchParams.get('state')!;
    const code = `${state.slice(0, 4)}-${state.slice(4, 8)}`.toUpperCase();
    expect(allText(r)).toContain(code);
    expect(r.lines.findIndex(l => l.includes(code))).toBeLessThan(r.lines.findIndex(l => l.includes('Waiting for your confirmation')));
  });

  // Deviation from plan S5 (plan P13): without a terminal the route is not known before a request, and the existing
  // moodle-command.test.ts requires no request at all then, so lot 1's refusal stays. The lead decides.
  it('without a terminal keeps lot 1\'s refusal before any request, even on a site with the plugin', async () => {
    const r = rig({ interactive: false });
    expect(await run(['connect', fake.url], r)).toBe(1);
    expect(fake.requests).toEqual([]);
    expect(existsSync(r.file())).toBe(false);
    expect(r.opened).toEqual([]);
  });

  it('--mobile takes lot 1\'s path: the launch address, the hidden prompt, route mobile', async () => {
    const r = rig({ open: () => undefined });
    expect(await run(['connect', fake.url, '--mobile'], r)).toBe(0);
    expect(r.opened[0]).toContain('/admin/tool/mobile/launch.php?');
    expect(r.asked).toHaveLength(1);
    expect(allText(r)).not.toContain('route: Studium plugin');
    expect((JSON.parse(readFileSync(r.file(), 'utf8')) as { route: string }).route).toBe('mobile');
  });

  it('--no-browser prints the address and does not open the browser', async () => {
    let address = '';
    const r = rig({ onPrint: line => { if (line.includes('/local/studium/connect.php?')) { address = line; void fake.approveConnect(line, 'teacher'); } } });
    expect(await run(['connect', fake.url, '--no-browser'], r)).toBe(0);
    expect(r.opened).toEqual([]);
    expect(address).toContain('state=');
    expect(existsSync(r.file())).toBe(true);
  });

  it('an abort says nothing was saved and exits 130', async () => {
    const controller = new AbortController();
    const r = rig({ open: () => { controller.abort(); } });
    r.deps.signal = controller.signal;
    expect(await run(['connect', fake.url], r)).toBe(CANCELLED_EXIT);
    expect(r.lines.at(-1)).toBe('Cancelled: nothing was saved.');
    expect(existsSync(r.file())).toBe(false);
  });

  it('a callback that never comes ends in one line and nothing saved', async () => {
    const r = rig({ open: () => undefined });
    r.deps.timeoutMs = 80;
    expect(await run(['connect', fake.url], r)).toBe(1);
    expect(r.lines.at(-1)).toMatch(/No answer came from Moodle/);
    expect(existsSync(r.file())).toBe(false);
  });

  it('a refused code says so, saves nothing and prints no key', async () => {
    const r = rig({ open: async url => { await fake.approveConnect(url, 'teacher'); fake.expireConnectCodes(); } });
    expect(await run(['connect', fake.url], r)).toBe(1);
    expect(r.lines.at(-1)).toMatch(/refused the connection code/);
    expect(existsSync(r.file())).toBe(false);
    expect(holdsNoKey(allText(r))).toBe(true);
  });

  it('a person who cannot publish still connects, and the summary is the plugin\'s', async () => {
    const r = rig({ open: url => fake.approveConnect(url, 'noneditor').then(() => undefined) });
    expect(await run(['connect', fake.url], r)).toBe(0);
    expect(allText(r)).toContain('route: Studium plugin');
  });

  it('a browser that cannot be opened prints the address and goes on waiting', async () => {
    const r = rig({ open: () => { throw new Error('no browser'); }, onPrint: line => { if (line.includes('/local/studium/connect.php?')) void fake.approveConnect(line, 'teacher'); } });
    expect(await run(['connect', fake.url], r)).toBe(0);
    expect(allText(r)).toMatch(/Could not open a browser/);
  });
});

describe('moodle status and disconnect, plugin route', () => {
  it('status prints the route line for a plugin connection only', async () => {
    const plain = await startFakeMoodle({ token: TOKEN }); extra.push(plain);
    const r = rig();
    await run(['connect', fake.url], r);
    const store = new MoodleSiteStore(moodleStoreRoot(r.home));
    expect(store.list()).toHaveLength(1);
    const mobile = rig({ site: plain });
    mobile.deps.env = r.deps.env;
    await run(['connect', plain.url, '--no-browser'], mobile);
    expect(store.list()).toHaveLength(2);
    r.lines.length = 0;
    expect(await run(['status', fake.url], r)).toBe(0);
    expect(allText(r)).toContain('route: Studium plugin');
    r.lines.length = 0;
    expect(await run(['status', plain.url], r)).toBe(0);
    expect(allText(r)).not.toContain('route: Studium plugin');
    expect(holdsNoKey(allText(r))).toBe(true);
  });

  it('disconnect revokes this connection\'s key at Moodle, then deletes the file', async () => {
    const r = rig();
    await run(['connect', fake.url], r);
    const store = new MoodleSiteStore(moodleStoreRoot(r.home));
    const { client } = store.open(fake.url)!;
    r.lines.length = 0;
    expect(await run(['disconnect', fake.url], r)).toBe(0);
    expect(existsSync(r.file())).toBe(false);
    expect(allText(r)).toContain('Revoked the key at Moodle');
    expect(fake.requests.some(q => q.wsfunction === 'local_studium_revoke_token')).toBe(true);
    await expect(client.call('core_webservice_get_site_info')).rejects.toMatchObject({ code: 'token_invalid' });
    expect(allText(r)).not.toMatch(/reset the key of the Moodle mobile web service/);
    expect(holdsNoKey(allText(r))).toBe(true);
  });

  it('when the revocation fails it still deletes the file and says how to revoke by hand', async () => {
    const r = rig();
    await run(['connect', fake.url], r);
    r.lines.length = 0;
    await fake.close();
    expect(await run(['disconnect', fake.url], r)).toBe(0);
    expect(existsSync(r.file())).toBe(false);
    const text = allText(r);
    expect(text).toMatch(/could not revoke it at Moodle/i);
    expect(text).toMatch(/Security keys/);
    expect(holdsNoKey(text)).toBe(true);
  });

  it('disconnect of an unknown site still says nothing was removed and makes no request', async () => {
    const r = rig();
    expect(await run(['disconnect', fake.url], r)).toBe(1);
    expect(fake.requests).toEqual([]);
  });
});
