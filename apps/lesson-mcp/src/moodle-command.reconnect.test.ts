// apps/lesson-mcp/src/moodle-command.reconnect.test.ts
//
// Review m6, in the terminal: `moodle connect` again over a saved plugin-route key says what became of the old key, and,
// when Moodle could not revoke it, that it may still be live and how to revoke it by hand. No key is printed. The fake
// Moodle with the plugin, on loopback; the home is a temporary STUDIUM_HOME.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type FakeMoodle, startFakeMoodle } from '@studium/moodle-client/fake-moodle';
import { parseMoodleArgs, runMoodleCommand, type MoodleDeps } from './moodle-command.js';

const PLUGIN = randomBytes(16).toString('hex');
const dirs: string[] = [];
let fake: FakeMoodle;
beforeEach(async () => { fake = await startFakeMoodle({ token: randomBytes(16).toString('hex'), plugin: {}, pluginToken: PLUGIN }); });
afterEach(async () => {
  await fake.close().catch(() => undefined);
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function deps(home: string, lines: string[], fetchImpl?: typeof fetch): MoodleDeps {
  return {
    env: { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: '1' }, home: '/nonexistent-home', interactive: true,
    askHidden: async () => { throw new Error('no prompt on the plugin route'); },
    openBrowser: async (url: string) => { await fake.approveConnect(url, 'teacher'); },
    print: (line: string) => { lines.push(line); },
    ...(fetchImpl === undefined ? {} : { fetch: fetchImpl }),
  };
}
const keysIn = (home: string): string[] => {
  const file = join(home, 'moodle', `127.0.0.1_${new URL(fake.url).port}.json`);
  return [(JSON.parse(readFileSync(file, 'utf8')) as { token: string }).token];
};

describe('moodle connect again, plugin route', () => {
  it('says the previous key was revoked at Moodle', async () => {
    const home = mkdtempSync(join(tmpdir(), 'studium-moodle-reconnect-cli-')); dirs.push(home);
    const first: string[] = [];
    expect(await runMoodleCommand(parseMoodleArgs(['connect', fake.url]), deps(home, first))).toBe(0);
    expect(first.join('\n')).not.toMatch(/previous key/i);
    const old = keysIn(home);
    const lines: string[] = [];
    expect(await runMoodleCommand(parseMoodleArgs(['connect', fake.url]), deps(home, lines))).toBe(0);
    const text = lines.join('\n');
    expect(text).toMatch(/previous key .*revoked at Moodle/i);
    for (const key of [...old, ...keysIn(home)]) expect(text.includes(key)).toBe(false);
  });

  it('when Moodle cannot revoke it: connected, the old key may still be live, and how to revoke it by hand', async () => {
    const home = mkdtempSync(join(tmpdir(), 'studium-moodle-reconnect-cli-')); dirs.push(home);
    expect(await runMoodleCommand(parseMoodleArgs(['connect', fake.url]), deps(home, []))).toBe(0);
    const old = keysIn(home);
    const failing: typeof fetch = async (input, init) => {
      const body = typeof init?.body === 'string' ? init.body : init?.body instanceof URLSearchParams ? init.body.toString() : '';
      if (body.includes('local_studium_revoke_token')) throw new TypeError('fetch failed');
      return fetch(input, init);
    };
    const lines: string[] = [];
    expect(await runMoodleCommand(parseMoodleArgs(['connect', fake.url]), deps(home, lines, failing))).toBe(0);
    const text = lines.join('\n');
    expect(text).toContain('Connected.');
    expect(text).toMatch(/may still be live/);
    expect(text).toMatch(/Preferences, Security keys/);
    for (const key of [...old, ...keysIn(home)]) expect(text.includes(key)).toBe(false);
  });
});
