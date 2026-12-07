"use client";
/**
 * Admin Overview banner picture.
 * - Live: ONE banner for the whole Admin app, kept on Beeliv's server (docs/contracts/admin-banner.sql, POST /api/admin/banner/*).
 *   Everyone in Admin sees it; only the HR Manager and the Head of Operations may change it (the server decides; `canEdit`).
 * - Localhost preview: this browser only (a small resized data URL in localStorage), as before.
 */
import { useEffect, useSyncExternalStore } from "react";
import { useAuthLive } from "@/lib/ui/auth-live";

const KEY = "bv-admin-banner";
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_WIDTH = 1600;
const UPLOAD_MAX = 5 * 1024 * 1024;

type State = { url: string | null; canEdit: boolean; loaded: boolean };
let state: State = { url: null, canEdit: true, loaded: false };
let live = false;
let hydrated = false;
let inflight: Promise<void> | null = null;
let loadedAt = 0;
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
};

async function post(action: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  try {
    const res = await fetch(`/api/admin/banner/${action}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return ((await res.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function refresh(force = false): Promise<void> {
  if (!force && (inflight || (state.loaded && Date.now() - loadedAt < 50 * 60 * 1000))) return inflight ?? Promise.resolve();
  inflight = post("get", {})
    .then((j) => {
      loadedAt = Date.now();
      if (j.ok === true) set({ url: typeof j.url === "string" && /^https:\/\//.test(j.url) ? j.url : null, canEdit: j.canEdit === true, loaded: true });
      else set({ canEdit: false, loaded: true });
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

function hydratePreview() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  try {
    set({ url: window.localStorage.getItem(KEY), loaded: true });
  } catch {
    set({ loaded: true });
  }
}

function useBannerState(): State {
  const isLive = useAuthLive();
  const s = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
    () => ({ url: null, canEdit: false, loaded: false }),
  );
  useEffect(() => {
    live = isLive;
    if (isLive) void refresh();
    else hydratePreview();
  }, [isLive]);
  return s;
}

export function useAdminBanner(): string | null {
  return useBannerState().url;
}

/** Whether this person may change the banner (live: HR Manager / Head of Operations only). */
export function useAdminBannerCanEdit(): boolean {
  const s = useBannerState();
  return s.loaded && s.canEdit;
}

/** Removes the banner (back to the default design). Returns an error message, or null when done. */
export async function clearAdminBanner(): Promise<string | null> {
  if (live) {
    const r = await post("remove", {});
    if (r.ok !== true) return "The banner was not removed. Please try again.";
    set({ url: null });
    return null;
  }
  set({ url: null });
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Memory only.
  }
  return null;
}

/** Validates, resizes (max 1600px wide, JPEG) and saves the picture. Returns an error message, or null when saved. */
export async function setAdminBannerFromFile(file: File): Promise<string | null> {
  if (!file.type.startsWith("image/")) return "Please choose a picture (JPG, PNG or WebP).";
  if (file.size > MAX_BYTES) return "That picture is larger than 8 MB. Please choose a smaller one.";
  let canvas: HTMLCanvasElement;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_WIDTH / bitmap.width);
    canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  } catch {
    return "We couldn't read that picture. Please try another one.";
  }
  if (live) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob || blob.size > UPLOAD_MAX) return "That picture is too large. Please choose a smaller one.";
    const begin = await post("begin", { ext: "jpg" });
    if (begin.ok !== true || typeof begin.uploadUrl !== "string") return begin.reason === "no_access" ? "Only the HR Manager or Head of Operations can change the banner." : "The banner could not be uploaded. Please try again.";
    const put = await fetch(begin.uploadUrl, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: blob }).catch(() => null);
    if (!put?.ok) return "The banner could not be uploaded. Check your connection and try again.";
    const saved = await post("save", { key: begin.key });
    if (saved.ok !== true) return "The banner could not be saved. Please try again.";
    await refresh(true);
    return null;
  }
  const url = canvas.toDataURL("image/jpeg", 0.82);
  set({ url });
  try {
    window.localStorage.setItem(KEY, url);
  } catch {
    // Too big for storage: keep it for this visit only.
  }
  return null;
}
