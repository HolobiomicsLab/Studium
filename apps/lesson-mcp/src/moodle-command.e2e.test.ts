// `studium-mcp moodle connect` on a site whose Studium plugin has its connection switch off (e2e F9, plan
// 2026-11-28-connecteur-moodle-lots2-3): the fallback to the mobile route is said in one line. Fake Moodle only, temporary
// STUDIUM_HOME; the keys are invented and never printed.
import { afterEach, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type FakeMoodle, type FakeMoodleOptions, startFakeMoodle } from '@studium/moodle-client/fake-moodle';
import { parseMoodleArgs, runMoodleCommand } from './moodle-command.js';

const TOKEN = randomBytes(16).toString('hex');
const dirs: string[] = [];
const fakes: FakeMoodle[] = [];
afterEach(async () => {
  for (const f of fakes.splice(0)) await f.close().catch(() => undefined);
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function connectLines(options: Partial<FakeMoodleOptions>, extra: string[] = []): Promise<{ code: number; lines: string[] }> {
  const fake = await startFakeMoodle({ token: TOKEN, ...options });
  fakes.push(fake);
  const home = mkdtempSync(join(tmpdir(), 'studium-moodle-cli-e2e-')); dirs.push(home);
  const lines: string[] = [];
  const passport = (): string => /passport=([0-9a-f]{32})/.exec(lines.join('\n'))?.[1] ?? '';
  const code = await runMoodleCommand(parseMoodleArgs(['connect', fake.url, ...extra]), {
    env: { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: '1' }, home: '/nonexistent-home', interactive: true,
    askHidden: async () => fake.tokenAddress(passport(), 'teacher'),
    openBrowser: () => undefined,
    print: (line) => { lines.push(line); },
  });
  return { code, lines };
}
const SWITCHED_OFF = /has the Studium plugin, but its administrators switched connections off/;

describe('moodle connect, plugin with connections switched off', () => {
  it('says so in one line, then connects through the mobile route, reading only', async () => {
    const { code, lines } = await connectLines({ plugin: { connect: false } });
    expect(code).toBe(0);
    const said = lines.filter((l) => SWITCHED_OFF.test(l));
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/reading only/);
    expect(lines.join('\n')).not.toContain(TOKEN);
  });

  it('says nothing of the kind on a site without the plugin, or with --mobile', async () => {
    for (const [options, extra] of [[{}, []], [{ plugin: { connect: false } }, ['--mobile']]] as const) {
      const { lines } = await connectLines(options, [...extra]);
      expect(lines.some((l) => SWITCHED_OFF.test(l))).toBe(false);
    }
  });
});

// Docs item b of the e2e repairs: a Studium key is not revoked under Preferences, Security keys (Moodle lists keys there
// only to people allowed to create web service keys). By hand, the person uses the plugin's page /local/studium/keys.php;
// an administrator revokes under Site administration, Server, Web services, Manage tokens.
describe('where a Studium key is revoked by hand', () => {
  const failingRevoke: typeof fetch = async (input, init) => {
    const body = typeof init?.body === 'string' ? init.body : init?.body instanceof URLSearchParams ? init.body.toString() : '';
    if (body.includes('local_studium_revoke_token')) throw new TypeError('fetch failed');
    return fetch(input, init);
  };
  async function pluginRig(): Promise<{ fake: FakeMoodle; run: (argv: string[], fetchImpl?: typeof fetch) => Promise<string> }> {
    const fake = await startFakeMoodle({ token: TOKEN, plugin: {} });
    fakes.push(fake);
    const home = mkdtempSync(join(tmpdir(), 'studium-moodle-cli-e2e-')); dirs.push(home);
    const run = async (argv: string[], fetchImpl?: typeof fetch): Promise<string> => {
      const lines: string[] = [];
      await runMoodleCommand(parseMoodleArgs(argv), {
        env: { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: '1' }, home: '/nonexistent-home', interactive: true,
        askHidden: async () => '', openBrowser: (url) => fake.approveConnect(url, 'teacher').then(() => undefined),
        print: (line) => { lines.push(line); }, ...(fetchImpl === undefined ? {} : { fetch: fetchImpl }),
      });
      return lines.join('\n');
    };
    return { fake, run };
  }
  const byHand = (text: string, site: string): void => {
    expect(text).toContain(`${site}/local/studium/keys.php`);
    expect(text).toContain('Your Studium connections on this site');
    expect(text).toContain('Site administration, Server, Web services, Manage tokens');
    expect(text).not.toMatch(/reset the (older )?key of the Studium service/);
  };

  it('a disconnect whose revocation failed names the plugin page and the administrators\' page', async () => {
    const { fake, run } = await pluginRig();
    await run(['connect', fake.url]);
    byHand(await run(['disconnect', fake.url], failingRevoke), fake.url);
  });

  it('a reconnect that could not revoke the previous key names them too', async () => {
    const { fake, run } = await pluginRig();
    await run(['connect', fake.url]);
    byHand(await run(['connect', fake.url], failingRevoke), fake.url);
  });
});
