// How the CLI opens the browser on the launch address (review finding 1): no shell anywhere, the address one argument as
// it is, so a `&` (or `^`, `%`, a quote) in it is never read as a command separator or an expansion.
import { describe, expect, it } from 'vitest';
import { browserCommand } from './moodle-command.js';

const HOSTILE = 'https://moodle.example.edu/admin/tool/mobile/launch.php?service=moodle_mobile_app&passport=ab&calc.exe^&x=%PATH%&q="quoted"&s=\'single\'';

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
