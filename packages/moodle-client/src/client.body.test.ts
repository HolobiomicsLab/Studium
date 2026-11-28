// Body reads and time limits (review finding 3): a failure while the body is read is a MoodleError like any other; a
// download has its own, longer time limit while a REST call keeps 30 s; a REST answer is capped in size (too_large).
import { randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_TIMEOUT_MS, DOWNLOAD_TIMEOUT_MS, MAX_REST_BYTES, MoodleClient } from "./client.js";
import { MoodleError } from "./errors.js";

const TOKEN = randomBytes(16).toString("hex");
const SITE = "http://127.0.0.1:9";
/** The cap, or 20 MiB while it is not exported (the stream below must end either way). */
const CAP: number = typeof MAX_REST_BYTES === "number" ? MAX_REST_BYTES : 20 * 1024 * 1024;
const servers: Server[] = [];
afterEach(async () => {
  for (const s of servers.splice(0)) await new Promise<void>((resolve) => s.close(() => resolve()));
});

async function caught(p: Promise<unknown>): Promise<MoodleError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof MoodleError) {
      expect(`${e.message}${e.stack ?? ""}`.includes(TOKEN)).toBe(false);
      return e;
    }
    throw new Error(`not a MoodleError: ${(e as { name?: string } | null)?.name ?? typeof e}`);
  }
  throw new Error("expected a failure");
}

/** A response whose body fails after a first chunk, with a message that holds the token. */
const brokenBody = (type: string): typeof fetch =>
  (async () => {
    let sent = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (!sent) { sent = true; controller.enqueue(new TextEncoder().encode("[")); return; }
        controller.error(new Error(`socket reset while reading wstoken=${TOKEN}`));
      },
    });
    return new Response(body, { status: 200, headers: { "Content-Type": type } });
  }) as typeof fetch;

/** A stream of `total` bytes, made as it is read. */
const bigBody = (total: number, declare: boolean): typeof fetch =>
  (async () => {
    let left = total;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (left <= 0) { controller.close(); return; }
        const n = Math.min(left, 1024 * 1024);
        left -= n;
        controller.enqueue(new Uint8Array(n).fill(0x20));
      },
    });
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (declare) headers["Content-Length"] = String(total);
    return new Response(body, { status: 200, headers });
  }) as typeof fetch;

/** A loopback server that sends its body in pieces, `gapMs` apart. */
async function slowServer(pieces: number, gapMs: number): Promise<string> {
  const server = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      const json = req.url?.startsWith("/webservice/rest/");
      res.writeHead(200, { "Content-Type": json ? "application/json" : "application/pdf" });
      let n = 0;
      const tick = () => {
        if (res.destroyed) return;
        if (n === pieces) { res.end(json ? "]" : ""); return; }
        n += 1;
        res.write(json ? (n === 1 ? "[1" : ",1") : "%PDF");
        setTimeout(tick, gapMs);
      };
      tick();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  servers.push(server);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe("limits are named", () => {
  it("a download has a longer limit than a REST call, which keeps 30 s; a REST answer is capped at 20 MiB", () => {
    expect(DEFAULT_TIMEOUT_MS).toBe(30_000);
    expect(DOWNLOAD_TIMEOUT_MS).toBeGreaterThan(DEFAULT_TIMEOUT_MS);
    expect(MAX_REST_BYTES).toBe(20 * 1024 * 1024);
  });
});

describe("a failure while the body is read", () => {
  it("is a MoodleError for a REST call", async () => {
    const e = await caught(new MoodleClient({ siteUrl: SITE, token: TOKEN, fetch: brokenBody("application/json") }).call("core_webservice_get_site_info"));
    expect(e.code).toBe("unreachable");
  });
  it("is a MoodleError for a download", async () => {
    const e = await caught(new MoodleClient({ siteUrl: SITE, token: TOKEN, fetch: brokenBody("application/pdf") }).download(`${SITE}/webservice/pluginfile.php/1/x.pdf`, 1000));
    expect(e.code).toBe("unreachable");
  });
});

describe("the size of a REST answer", () => {
  it("is too_large over MAX_REST_BYTES, declared or not", async () => {
    for (const declare of [true, false]) {
      const e = await caught(new MoodleClient({ siteUrl: SITE, token: TOKEN, fetch: bigBody(CAP + 1, declare) }).call("core_course_get_contents"));
      expect(e.code).toBe("too_large");
    }
  });
});

describe("time limits", () => {
  it("a REST answer whose body comes too slowly is a timeout MoodleError", async () => {
    const site = await slowServer(10, 40);
    const e = await caught(new MoodleClient({ siteUrl: site, token: TOKEN, timeoutMs: 100 }).call("core_webservice_get_site_info"));
    expect(e.code).toBe("timeout");
  });
  it("a download may take longer than the REST limit, up to its own", async () => {
    const site = await slowServer(6, 40);
    const client = new MoodleClient({ siteUrl: site, token: TOKEN, timeoutMs: 50, downloadTimeoutMs: 5000 });
    const got = await client.download(`${site}/webservice/pluginfile.php/1/x.pdf`, 1000);
    expect(got.bytes.byteLength).toBe(24);
  });
  it("a download over its own limit is a timeout MoodleError", async () => {
    const site = await slowServer(20, 40);
    const client = new MoodleClient({ siteUrl: site, token: TOKEN, downloadTimeoutMs: 100 });
    expect((await caught(client.download(`${site}/webservice/pluginfile.php/1/x.pdf`, 1000))).code).toBe("timeout");
  });
});
