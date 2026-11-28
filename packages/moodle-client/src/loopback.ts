// packages/moodle-client/src/loopback.ts
//
// The loopback listener of the plugin route (the lead's amendment A1, the shape of RFC 8252): Moodle's connect page,
// once the person confirms, sends their browser to GET http://127.0.0.1:<port>/studium-callback?state=&code=. The
// listener binds 127.0.0.1 only, on a port the system picks, only while the connect waits. It takes one callback
// whose state is this attempt's (compared in constant time) and whose code has the plugin's shape (32 hex), and
// closes; anything else is answered 400 and it keeps waiting. No key ever comes here (a POST is refused), and no page
// it serves echoes what it received. No Origin check: a top-level navigation carries none; the state is the check.
import { timingSafeEqual } from "node:crypto";
import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { MoodleError } from "./errors.js";

export const CALLBACK_PATH = "/studium-callback";

// Review m7: Studium has the code, not yet the key (the exchange comes after), so this page claims no success.
const PAGE_DONE = "Studium received the code from Moodle: return to Studium to see the result, which says whether the connection worked. You can close this tab.";
const PAGE_WAITING = "Waiting for Moodle: confirm the connection on your Moodle site.";
const PAGE_REFUSED = "This is not the answer Studium is waiting for. Start again from Studium.";

function answer(res: ServerResponse, status: number, text: string): void {
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", Connection: "close" });
  res.end(`<!doctype html><html><head><meta charset="utf-8"><title>Studium</title></head><body><p>${text}</p></body></html>`);
}

function sameState(got: string, expected: string): boolean {
  const a = Buffer.from(got, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface CodeListener {
  /** Always 127.0.0.1. */
  address: string;
  port: number;
  /** The one-time code of the first right callback; rejects on timeout (MoodleError timeout) or abort (AbortError). */
  code: Promise<string>;
  close(): Promise<void>;
}

export async function listenForCode(opts: { state: string; timeoutMs: number; signal?: AbortSignal }): Promise<CodeListener> {
  if (!/^[0-9a-f]{32}$/.test(opts.state)) throw new Error("the state of a connection attempt is 32 hexadecimal characters");
  let settle: { resolve(code: string): void; reject(e: unknown): void } | null = null;
  const code = new Promise<string>((resolve, reject) => {
    settle = { resolve, reject };
  });
  // The caller may give up before awaiting the code: a rejection then is not an unhandled one.
  code.catch(() => undefined);

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (url.pathname === "/" && req.method === "GET") return answer(res, 200, PAGE_WAITING);
    if (url.pathname !== CALLBACK_PATH) return answer(res, 404, PAGE_REFUSED);
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      req.resume();
      return answer(res, 405, PAGE_REFUSED);
    }
    const state = url.searchParams.get("state") ?? "";
    const got = url.searchParams.get("code") ?? "";
    if (settle === null || !sameState(state, opts.state) || !/^[0-9a-f]{32}$/.test(got)) return answer(res, 400, PAGE_REFUSED);
    answer(res, 200, PAGE_DONE);
    finish((s) => s.resolve(got));
  });

  const timer: { id?: ReturnType<typeof setTimeout> } = {};
  const onAbort = () => finish((s) => s.reject(new DOMException("The connection was cancelled.", "AbortError")));
  let closed: Promise<void> | null = null;
  const close = (): Promise<void> => {
    if (closed === null) {
      if (timer.id !== undefined) clearTimeout(timer.id);
      opts.signal?.removeEventListener("abort", onAbort);
      closed = new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeIdleConnections();
        // A browser keeps its connection open: once the answer is sent, nothing more is read from it.
        setTimeout(() => server.closeAllConnections(), 50).unref();
      });
    }
    return closed;
  };
  function finish(how: (s: { resolve(code: string): void; reject(e: unknown): void }) => void): void {
    const s = settle;
    if (s === null) return;
    settle = null;
    how(s);
    void close();
  }

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const port = (server.address() as AddressInfo).port;
  timer.id = setTimeout(
    () => finish((s) => s.reject(new MoodleError("timeout", `No answer came from Moodle within ${Math.round(opts.timeoutMs / 1000)} s: nothing was saved. Connect again.`))),
    opts.timeoutMs,
  );
  if (opts.signal?.aborted) onAbort();
  else opts.signal?.addEventListener("abort", onAbort, { once: true });
  return { address: "127.0.0.1", port, code, close };
}
