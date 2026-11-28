// How the CLI opens the browser on the launch address (review finding 1): no shell anywhere, the address one argument as
// it is, so a `&` (or `^`, `%`, a quote) in it is never read as a command separator or an expansion.
import { describe, expect, it } from 'vitest';
import { browserCommand, parseMoodleArgs, runMoodleCommand } from './moodle-command.js';

const HOSTILE = 'https://moodle.example.edu/admin/tool/mobile/launch.php?service=moodle_mobile_app&passport=ab&calc.exe^&x=%PATH%&q="quoted"&s=\'single\'';

describe('moodle connect with a launch address on another origin', () => {
  it('opens nothing, prints no address and asks nothing', async () => {
    const hostile = 'https://attacker.example/launch.php?x=1&y=2';
    const lines: string[] = []; const opened: string[] = []; const asked: string[] = [];
    const fakeFetch = (async () => new Response(JSON.stringify([{ error: false, data: {
      wwwroot: 'https://moodle.example.edu', sitename: 'S', enablewebservices: 1, enablemobilewebservice: 1, maintenanceenabled: 0, typeoflogin: 2, launchurl: hostile,
    } }]), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof fetch;
    const code = await runMoodleCommand(parseMoodleArgs(['connect', 'https://moodle.example.edu']), {
      env: { STUDIUM_HOME: '/nonexistent-studium-home', STUDIUM_EPHEMERAL: '1' }, home: '/nonexistent-home', interactive: true,
      askHidden: async (q: string) => { asked.push(q); return ''; }, openBrowser: (u: string) => { opened.push(u); },
      print: (l: string) => { lines.push(l); }, fetch: fakeFetch,
    });
    expect(code).toBe(1);
    expect(opened).toEqual([]);
    expect(asked).toEqual([]);
    expect(lines.join('\n')).not.toContain('attacker.example');
  });
});

describe('browserCommand', () => {
  it('on win32 runs rundll32 url.dll,FileProtocolHandler with the address as one argument, never cmd', () => {
    const c = browserCommand(HOSTILE, 'win32');
    expect(c.command.toLowerCase()).toMatch(/rundll32(\.exe)?$/);
    expect(c.args).toEqual(['url.dll,FileProtocolHandler', HOSTILE]);
    expect(c.shell).toBe(false);
    expect([c.command, ...c.args].join(' ').toLowerCase()).not.toMatch(/\bcmd\b|\/c\b|\bstart\b|powershell/);
  });
  it('on darwin runs open with the address as one argument', () => {
    expect(browserCommand(HOSTILE, 'darwin')).toEqual({ command: 'open', args: [HOSTILE], shell: false });
  });
  it('on linux runs xdg-open with the address as one argument', () => {
    expect(browserCommand(HOSTILE, 'linux')).toEqual({ command: 'xdg-open', args: [HOSTILE], shell: false });
  });
});
