"use client";
/**
 * The signed-in person's OWN profile photo (docs/contracts/profile-photos.sql) for the header and Settings, per app.
 * Live: GET via POST /api/<app>/profile-photo/self (a short-lived signed link). Localhost preview: kept in memory only.
 */
import { useEffect, useSyncExternalStore } from "react";

type App = "admin" | "client";
type State = { url: string | null; loaded: boolean };
const stores: Record<App, { state: State; listeners: Set<() => void>; inflight: boolean }> = {
  admin: { state: { url: null, loaded: false }, listeners: new Set(), inflight: false },
  client: { state: { url: null, loaded: false }, listeners: new Set(), inflight: false },
};
const set = (app: App, next: State) => {
  stores[app].state = next;
  stores[app].listeners.forEach((l) => l());
};

export async function refreshOwnPhoto(app: App): Promise<void> {
  const s = stores[app];
  if (s.inflight) return;
  s.inflight = true;
  try {
    const res = await fetch(`/api/${app}/profile-photo/self`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: "{}" });
    const j = (await res.json().catch(() => null)) as { ok?: boolean; url?: unknown } | null;
    set(app, { url: j?.ok === true && typeof j.url === "string" && /^https:\/\//.test(j.url) ? j.url : null, loaded: true });
  } catch {
    set(app, { ...s.state, loaded: true });
  } finally {
    s.inflight = false;
  }
}

/** Localhost preview: show the chosen picture for this visit only. */
export function setPreviewOwnPhoto(app: App, url: string | null) {
  set(app, { url, loaded: true });
}

export function useOwnPhoto(app: App, live: boolean): string | null {
  const state = useSyncExternalStore(
    (l) => {
      stores[app].listeners.add(l);
      return () => stores[app].listeners.delete(l);
    },
    () => stores[app].state,
    () => stores[app].state,
  );
  useEffect(() => {
    if (live && !stores[app].state.loaded) void refreshOwnPhoto(app);
  }, [app, live]);
  return state.url;
}
