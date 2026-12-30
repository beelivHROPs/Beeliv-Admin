/**
 * Short in-memory memory of the app's own READ calls (lead 2026-12-30: "make it super fast"), so a page opened again
 * within ten minutes shows its data at once instead of waiting on the server. Browser tab memory only: nothing is
 * written to disk, and a reload or sign-out starts empty.
 *
 * How it stays correct:
 * - Only same-origin `/api/...` calls that are clearly reads are remembered: GET, or a POST whose last path part
 *   is a read name (list, get, summary, ...). Everything else counts as a change.
 * - ANY change (a save, approve, upload, sign-in, sign-out, or any call not known to be a read) empties the
 *   memory first, so you never see your own old data after you change something.
 * - A remembered answer is used for at most ten minutes. When it is used, a fresh copy is fetched quietly
 *   behind it for next time.
 * - Never remembered: sign-in and account calls, notifications (they must stay live), sensitive details
 *   (NIN, bank), uploads, error reports.
 */

const FRESH_MS = 10 * 60 * 1000; // serve from memory for up to 10 minutes (lead 2026-12-30: pages instant)
const QUIET_MS = 10 * 1000; // no background refresh for answers younger than this
const MAX_ENTRIES = 300;

const READ_EXACT = new Set([
  "get", "list", "read", "summary", "me", "mine", "portal", "compliance", "shifts", "jobs", "outlets", "person", "prefill",
  "ledger", "settings", "fees", "roster", "staff", "attendance", "attendance-corrections", "leave-balance",
  "my-assignment", "my-shifts", "payslips-mine", "hr-queue", "client-ratings", "staff-photos", "candidate-profile",
]);
const READ_PATTERN = /^(get|list|read|my)-|-(get|list|read|mine|summary|choices|options|counts?)$/;
const NEVER = /^\/api\/(auth|account|client-errors|internal|webhooks)(\/|$)|notifications|sensitive|payroll-bank|upload|photo\/|signature|sign$/;

type Entry = { at: number; status: number; headers: [string, string][]; body: string };
const memory = new Map<string, Entry>();
const inFlight = new Map<string, Promise<Entry>>();

/** Empties the memory (called before every change; also usable directly). */
export function clearReadCache(): void {
  memory.clear();
  inFlight.clear();
}

function pathOf(input: RequestInfo | URL): string | null {
  try {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw, window.location.href);
    if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/")) return null;
    return url.pathname + url.search;
  } catch {
    return null;
  }
}

type Kind = "read" | "change" | "skip";
function kindOf(path: string, method: string, body: BodyInit | null | undefined): Kind {
  const pathname = path.split("?")[0];
  if (NEVER.test(pathname)) return method === "GET" ? "skip" : "change";
  if (method === "GET") return "read";
  if (method !== "POST") return "change";
  if (body != null && typeof body !== "string") return "change"; // files and forms are always changes
  const last = pathname.slice(pathname.lastIndexOf("/") + 1);
  return READ_EXACT.has(last) || READ_PATTERN.test(last) ? "read" : "change";
}

const toResponse = (e: Entry) => new Response(e.body, { status: e.status, headers: e.headers });

let installed = false;
/** Wraps window.fetch once per tab. Safe to call many times. */
export function installReadCache(): void {
  if (installed || typeof window === "undefined" || typeof window.fetch !== "function") return;
  installed = true;
  const original = window.fetch.bind(window);

  const load = (key: string, input: RequestInfo | URL, init?: RequestInit): Promise<Entry> => {
    const running = inFlight.get(key);
    if (running) return running;
    const p = original(input, init)
      .then(async (res) => {
        const entry: Entry = { at: Date.now(), status: res.status, headers: [...res.headers.entries()], body: await res.text() };
        // Only successful answers are kept, and only if nothing changed while loading (every change empties the memory).
        if (res.status === 200 && inFlight.get(key) === p) {
          memory.set(key, entry);
          if (memory.size > MAX_ENTRIES) memory.delete(memory.keys().next().value as string);
        }
        return entry;
      })
      .finally(() => {
        if (inFlight.get(key) === p) inFlight.delete(key);
      });
    inFlight.set(key, p);
    return p;
  };

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const path = pathOf(input);
    if (!path) return original(input, init);
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const kind = kindOf(path, method, init?.body);
    if (kind === "skip") return original(input, init);
    if (kind === "change") {
      clearReadCache();
      try {
        return await original(input, init);
      } finally {
        clearReadCache(); // also drop anything read while the change was running
      }
    }
    const key = `${method} ${path} ${typeof init?.body === "string" ? init.body : ""}`;
    const hit = memory.get(key);
    if (hit && Date.now() - hit.at < FRESH_MS) {
      if (Date.now() - hit.at > QUIET_MS) load(key, input, { ...init, signal: undefined }).catch(() => null);
      return toResponse(hit);
    }
    // Not remembered: fetch once (shared with any identical call already running) and hand back a copy.
    // A network failure rejects exactly as a plain fetch would.
    return toResponse(await load(key, input, init));
  };
}
