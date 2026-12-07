"use client";

/**
 * LIVE bell notifications (docs/contracts/notifications.sql) for the Client and Talent (Staff + Applicant) apps.
 * One small store per app, shared by the bell and the Notifications page so both always agree:
 *   - fetches when the first screen subscribes, then every 60 s while the tab is visible, and again on window focus;
 *   - opening an item marks it read at once (optimistic), "Mark all read" too; the server's unread count wins after;
 *   - "Show more" asks for the page older than the last item it holds.
 * Sample (localhost / prototype) mode never uses this: pass `enabled = false` and it stays idle with no requests.
 */
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { EVENT_CATALOG, eventFor, type EventCode } from "./catalog";
import type { SharedNotification } from "./types";

export type LiveNotificationsApp = "client" | "talent" | "admin";
type Item = { id: string; kind: string; title: string; body: string; link: string | null; createdAt: string; readAt: string | null };
export type LiveNotificationsState = {
  status: "loading" | "ready" | "error" | "restricted";
  items: SharedNotification[];
  unread: number;
  hasMore: boolean;
  loadingMore: boolean;
};

const ENDPOINT: Record<LiveNotificationsApp, string> = { client: "/api/client/notifications", talent: "/api/staff/notifications", admin: "/api/admin/notifications" };
const PAGE = 20;
const POLL_MS = 60_000;

/** Server kinds -> the catalogue events the shared cards already know (icon, tint, action label). Unknown -> generic. */
const KIND: Record<string, EventCode> = {
  "leave.decided": "leave.updated",
  "leave.approved": "leave.updated",
  "leave.declined": "leave.updated",
  "payroll.due": "client.payroll",
  "payroll.sent": "client.payroll",
  "payroll.paid": "client.payroll",
  "payroll.reminder": "client.payroll",
  "payroll.overdue": "client.payroll",
  "request.reply": "client.request_updated",
  "request.updated": "client.request_updated",
  "support.reply": "client.request_updated",
  "document.verified": "document.verified",
  "recruitment.stage": "application.status_changed",
  // Admin (HR / Ops) kinds: each keeps the sound the catalogue gives its event.
  "request.new": "client.request",
  "support.new": "inbox.assigned",
  "leave.requested": "leave.request",
  "approval.waiting": "approval.waiting",
  "inbox.message": "inbox.assigned",
  "inbox.assigned": "inbox.assigned",
  "inbox.escalated": "inbox.assigned",
  "enquiry.new": "inbox.assigned",
  "inbox.talent": "inbox.assigned", // a new message from an applicant or staff member (support-chat.sql)
};

export function sharedKindOf(n: Pick<Item, "kind" | "title">): EventCode {
  // One server kind covers every document decision; the title says which (verified, or a new upload is needed).
  if (n.kind === "document.decided") return /verified/i.test(n.title) ? "document.verified" : "document.requested";
  if (KIND[n.kind]) return KIND[n.kind];
  if (n.kind in EVENT_CATALOG) return n.kind as EventCode;
  return "general.notice";
}

function toShared(n: Item): SharedNotification {
  const kind = sharedKindOf(n);
  const def = eventFor(kind);
  return { id: n.id, kind, title: n.title, body: n.body, createdAt: n.createdAt, readAt: n.readAt, href: n.link, required: def.required, channels: def.channels, severity: def.severity };
}

/* ------------------------------------------------ store ------------------------------------------------ */

type Store = { state: LiveNotificationsState; listeners: Set<() => void>; timer: ReturnType<typeof setInterval> | null; inflight: boolean; paged: boolean };
const INITIAL: LiveNotificationsState = { status: "loading", items: [], unread: 0, hasMore: false, loadingMore: false };
const stores: Record<LiveNotificationsApp, Store> = {
  client: { state: INITIAL, listeners: new Set(), timer: null, inflight: false, paged: false },
  talent: { state: INITIAL, listeners: new Set(), timer: null, inflight: false, paged: false },
  admin: { state: INITIAL, listeners: new Set(), timer: null, inflight: false, paged: false },
};

function set(app: LiveNotificationsApp, patch: Partial<LiveNotificationsState>) {
  const s = stores[app];
  s.state = { ...s.state, ...patch };
  for (const l of s.listeners) l();
}

async function fetchPage(app: LiveNotificationsApp, before: string | null): Promise<{ unread: number; items: SharedNotification[] } | "restricted"> {
  const url = before ? `${ENDPOINT[app]}?before=${encodeURIComponent(before)}` : ENDPOINT[app];
  const res = await fetch(url, { credentials: "same-origin", cache: "no-store" });
  const body = (await res.json().catch(() => null)) as { ok?: boolean; unread?: unknown; items?: unknown; reason?: unknown } | null;
  if (res.status === 403 && (body?.reason === "no_access" || body?.reason === "agreement_required")) return "restricted";
  if (!res.ok || body?.ok !== true || !Array.isArray(body.items)) throw new Error("unavailable");
  return { unread: typeof body.unread === "number" ? body.unread : 0, items: (body.items as Item[]).map(toShared) };
}

/** Newest page; older pages already loaded with "Show more" are kept below it. A failed poll keeps what is shown. */
async function refresh(app: LiveNotificationsApp) {
  const s = stores[app];
  if (s.inflight) return;
  s.inflight = true;
  try {
    const page = await fetchPage(app, null);
    if (page === "restricted") return set(app, { status: "restricted", items: [], unread: 0, hasMore: false });
    const oldest = page.items.at(-1)?.createdAt;
    const older = s.paged && oldest ? s.state.items.filter((n) => n.createdAt < oldest && !page.items.some((p) => p.id === n.id)) : [];
    set(app, { status: "ready", items: [...page.items, ...older], unread: page.unread, hasMore: s.paged ? s.state.hasMore : page.items.length >= PAGE });
  } catch {
    if (s.state.status === "loading") set(app, { status: "error" });
  } finally {
    s.inflight = false;
  }
}

async function loadMore(app: LiveNotificationsApp) {
  const s = stores[app];
  const last = s.state.items.at(-1);
  if (!last || s.state.loadingMore) return;
  set(app, { loadingMore: true });
  try {
    const page = await fetchPage(app, last.createdAt);
    if (page === "restricted") return set(app, { status: "restricted", items: [], unread: 0, hasMore: false, loadingMore: false });
    s.paged = true;
    const known = new Set(s.state.items.map((n) => n.id));
    set(app, { items: [...s.state.items, ...page.items.filter((n) => !known.has(n.id))], unread: page.unread, hasMore: page.items.length >= PAGE, loadingMore: false });
  } catch {
    set(app, { loadingMore: false });
  }
}

async function postRead(app: LiveNotificationsApp, ids: string[] | null) {
  const res = await fetch(ENDPOINT[app], {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(ids ? { ids } : {}),
  });
  const body = (await res.json().catch(() => null)) as { ok?: boolean; unread?: unknown } | null;
  if (!res.ok || body?.ok !== true) throw new Error("unavailable");
  if (typeof body.unread === "number") set(app, { unread: body.unread });
}

/** Marks one item read: at once on screen, then on the server (a failure re-reads the truth). */
async function markRead(app: LiveNotificationsApp, id: string) {
  const s = stores[app];
  const target = s.state.items.find((n) => n.id === id);
  if (!target || target.readAt !== null) return;
  const now = new Date().toISOString();
  set(app, { items: s.state.items.map((n) => (n.id === id ? { ...n, readAt: now } : n)), unread: Math.max(0, s.state.unread - 1) });
  try {
    await postRead(app, [id]);
  } catch {
    void refresh(app);
  }
}

/** "Mark all read": at once on screen, then on the server. Throws on failure (the page shows its toast) after re-reading. */
async function markAll(app: LiveNotificationsApp) {
  const s = stores[app];
  const now = new Date().toISOString();
  set(app, { items: s.state.items.map((n) => (n.readAt === null ? { ...n, readAt: now } : n)), unread: 0 });
  try {
    await postRead(app, null);
  } catch (e) {
    void refresh(app);
    throw e;
  }
}

function subscribe(app: LiveNotificationsApp, listener: () => void) {
  const s = stores[app];
  s.listeners.add(listener);
  if (s.listeners.size === 1) {
    void refresh(app);
    s.timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh(app);
    }, POLL_MS);
  }
  return () => {
    s.listeners.delete(listener);
    if (s.listeners.size === 0 && s.timer) {
      clearInterval(s.timer);
      s.timer = null;
    }
  };
}

const noop = () => () => {};
const idle = () => INITIAL;

/**
 * The live bell for one app. `enabled = false` (sample / prototype mode) = idle: no requests, nothing to show.
 */
export function useLiveNotifications(app: LiveNotificationsApp, enabled = true) {
  const sub = useCallback((l: () => void) => (enabled ? subscribe(app, l) : noop()), [app, enabled]);
  const get = useCallback(() => (enabled ? stores[app].state : INITIAL), [app, enabled]);
  const state = useSyncExternalStore(sub, get, idle);

  // Coming back to the tab (focus, or the tab becoming visible) re-reads at once.
  useEffect(() => {
    if (!enabled) return;
    const again = () => {
      if (document.visibilityState === "visible") void refresh(app);
    };
    window.addEventListener("focus", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.removeEventListener("focus", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [app, enabled]);

  return {
    ...state,
    retry: useCallback(() => {
      set(app, { status: "loading" });
      void refresh(app);
    }, [app]),
    markRead: useCallback((id: string) => markRead(app, id), [app]),
    markAllRead: useCallback(() => markAll(app), [app]),
    loadMore: useCallback(() => loadMore(app), [app]),
  };
}
