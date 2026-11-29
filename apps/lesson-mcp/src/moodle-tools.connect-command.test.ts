// Trial report of 2026-11-29, point 1: studium-mcp ran through `npx -y studium-mcp`, not on the PATH, and connect_hint
// told the person to run `studium-mcp moodle connect <site>`, a command their shell did not have. The rule: every text
// that tells a person to run a `moodle` command gives the npx form, which works whether or not studium-mcp is installed.
// Checked on what the assistant reads (tool descriptions, moodle_status, the no_site and reconnect errors) and on what
// the terminal prints.
import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { hostFromEnvironment } from "./index.js";
import { buildMcpServer } from "./server.js";
import { connectHint, moodleToolsContext } from "./moodle-tools.js";
import { parseMoodleArgs, runMoodleCommand } from "./moodle-command.js";

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const tempDir = (prefix: string) => { const d = realpathSync(mkdtempSync(join(tmpdir(), prefix))); dirs.push(d); return d; };

/** Each place `studium-mcp moodle <verb>` is written, with what precedes it on its line. */
function commandsIn(text: string): string[] {
  return [...text.matchAll(/(\S*\s*\S*\s*)studium-mcp moodle (?:connect|status|disconnect|--help)/g)].map((m) => m[0]);
}
/** True when the text names a moodle command and every one of them is the npx form. */
function onlyNpx(text: string): boolean {
  const found = commandsIn(text);
  return found.length > 0 && found.every((c) => /npx -y studium-mcp moodle/.test(c));
}

describe("the connect command given to the person is the npx form", () => {
  it("connectHint, with and without a site", () => {
    expect(connectHint()).toContain("npx -y studium-mcp moodle connect <site address>");
    expect(connectHint("https://moodle.example.edu/2026")).toContain("npx -y studium-mcp moodle connect https://moodle.example.edu/2026");
    expect(onlyNpx(connectHint())).toBe(true);
  });

  it("over MCP: moodle_status, the no_site error and every Moodle tool description", async () => {
    const home = tempDir("moodle-cmd-home-");
    const env = { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1", BUNDLES_ROOT: tempDir("moodle-cmd-bundles-"), STUDIUM_MOODLE_DOWNLOADS: tempDir("moodle-cmd-dl-"), LITELLM_BASE_URL: "" };
    const { host } = hostFromEnvironment(env, home);
    const server = buildMcpServer(host, { moodle: moodleToolsContext(env, home) });
    const [clientT, serverT] = InMemoryTransport.createLinkedPair();
    await server.connect(serverT);
    const client = new Client({ name: "moodle-cmd", version: "1" });
    await client.connect(clientT);
    try {
      const text = async (name: string, args: Record<string, unknown>) =>
        ((await client.callTool({ name, arguments: args })) as { content: Array<{ text: string }> }).content[0]!.text;
      expect(onlyNpx(await text("moodle_status", {}))).toBe(true);
      expect(onlyNpx(await text("list_moodle_courses", {}))).toBe(true);
      expect(onlyNpx(await text("list_moodle_courses", { site: "https://moodle.example.edu" }))).toBe(true);
      const descriptions = (await client.listTools()).tools.map((t) => t.description ?? "").join("\n");
      for (const c of commandsIn(descriptions)) expect(c).toMatch(/npx -y studium-mcp moodle/);
    } finally { await client.close(); await server.close(); }
  });

  it("in the terminal: status with no site, and the usage errors", async () => {
    const lines: string[] = [];
    const home = tempDir("moodle-cmd-cli-");
    const code = await runMoodleCommand(parseMoodleArgs(["status"]), {
      env: { STUDIUM_HOME: home, STUDIUM_EPHEMERAL: "1" }, home: "/nonexistent-home", interactive: false,
      askHidden: async () => "", openBrowser: () => {}, print: (l) => { lines.push(l); },
    });
    expect(code).toBe(0);
    expect(onlyNpx(lines.join("\n"))).toBe(true);
    for (const argv of [[], ["frobnicate"], ["connect"], ["connect", "a", "--bogus"]]) {
      let message = "";
      try { parseMoodleArgs(argv); } catch (e) { message = (e as Error).message; }
      expect(onlyNpx(message), JSON.stringify(argv)).toBe(true);
    }
  });
});
