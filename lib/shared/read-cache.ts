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
 *
 * Warm-up (lead 2026-12-30: "as fast as native apps"): the app also notes WHICH reads each page makes (the request
 * only: method, path and the small request body such as a person id; never the answer). After sign-in, and shortly
 * after any change, warmPages() repeats those reads for the menu pages in the background, so opening a tab finds its
 * data already in memory. The answers still live in tab memory only; the server checks access on every read as usual.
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

/** Window events after a change call: saved (2xx) or failed (no connection, or a server error 5xx). components/shared/ActionGuards.tsx listens. */
export const CHANGE_SAVED = "bv:change-saved";
export const CHANGE_FAILED = "bv:change-failed";
const QUIET_CHANGE = /^\/api\/(client-errors|internal)(\/|$)/; // background reports: never a pop-up

const RECIPES_KEY = "bv-warm-reads:v1";
const RECIPES_PER_PAGE = 8;
const RECIPE_PAGES = 40;
const WARM_MAX = 24; // most reads one warm-up sends

type Recipe = { m: string; p: string; b: string };
let recipes: Record<string, Recipe[]> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let changeListener: (() => void) | null = null;
let warming = false; // true while warmPages() starts a read, so it isn't noted as the open page's own

function loadRecipes(): Record<string, Recipe[]> {
  if (recipes) return recipes;
  try {
    const raw = JSON.parse(localStorage.getItem(RECIPES_KEY) ?? "{}") as unknown;
    recipes = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, Recipe[]>) : {};
  } catch {
    recipes = {};
  }
  return recipes;
}

/** Notes that the page now open made this read. */
function remember(m: string, p: string, b: string) {
  if (warming || b.length > 2000) return;
  const page = location.pathname;
  const all = loadRecipes();
  const list = all[page] ?? [];
  if (list.some((r) => r.m === m && r.p === p && r.b === b)) return;
  delete all[page]; // re-insert so the most recently used pages are kept
  all[page] = [...list, { m, p, b }].slice(-RECIPES_PER_PAGE);
  const pages = Object.keys(all);
  for (const old of pages.slice(0, Math.max(0, pages.length - RECIPE_PAGES))) delete all[old];
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(RECIPES_KEY, JSON.stringify(all));
    } catch {
      /* storage full or blocked: the warm-up simply has less to do */
    }
  }, 1500);
}

/** Called (once) after every change, so the warm-up can fill the memory again. */
export function onReadCacheChange(fn: () => void): void {
  changeListener = fn;
}

/**
 * Quietly repeats the reads the given pages made last time, for any that aren't in memory yet. Sent one after the
 * other (never a burst), at most WARM_MAX in all; a read that fails is simply left for the page to make itself.
 */
export async function warmPages(pages: string[]): Promise<void> {
  if (typeof window === "undefined" || !installed) return;
  const all = loadRecipes();
  const seen = new Set<string>();
  let sent = 0;
  for (const page of pages) {
    for (const r of all[page] ?? []) {
      const key = `${r.m} ${r.p} ${r.b}`;
      if (seen.has(key) || memory.has(key)) continue;
      seen.add(key);
      if (++sent > WARM_MAX) return;
      try {
        warming = true; // the wrapped fetch notes reads synchronously, before its first await
        const sending = window.fetch(r.p, { method: r.m, credentials: "same-origin", ...(r.m === "GET" ? {} : { headers: { "Content-Type": "application/json" }, body: r.b }) });
        warming = false;
        await sending;
      } catch {
        /* offline or refused: nothing to warm */
      } finally {
        warming = false;
      }
    }
  }
}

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
      const tell = (name: string) => {
        if (!QUIET_CHANGE.test(path)) window.dispatchEvent(new Event(name));
      };
      try {
        const res = await original(input, init);
        if (res.ok) tell(CHANGE_SAVED);
        else if (res.status >= 500) tell(CHANGE_FAILED);
        return res;
      } catch (e) {
        if (!(e instanceof DOMException && e.name === "AbortError")) tell(CHANGE_FAILED);
        throw e;
      } finally {
        clearReadCache(); // also drop anything read while the change was running
        changeListener?.();
      }
    }
    const body = typeof init?.body === "string" ? init.body : "";
    const key = `${method} ${path} ${body}`;
    remember(method, path, body);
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
