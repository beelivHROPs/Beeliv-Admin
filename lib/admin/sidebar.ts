"use client";

/** Desktop sidebar collapsed / expanded, remembered on this device only. */
import { useSyncExternalStore } from "react";

const KEY = "bv-admin-sidebar-collapsed";
let collapsed = false;
/** A screen that wants the room (the Inbox) holds the menu closed; the person's own saved choice is untouched. */
let held: boolean | null = null;
let hydrated = false;
const listeners = new Set<() => void>();

function hydrate() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  try {
    collapsed = window.localStorage.getItem(KEY) === "1";
  } catch {
    // Storage unavailable - stay expanded.
  }
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function getSnapshot() {
  hydrate();
  return held ?? collapsed;
}

export const useSidebarCollapsed = () => useSyncExternalStore(subscribe, getSnapshot, () => false);

/** Closes the menu until the returned function runs. The arrow still works while it is held. */
export function holdSidebarCollapsed() {
  held = true;
  listeners.forEach((l) => l());
  return () => {
    held = null;
    listeners.forEach((l) => l());
  };
}

export function setSidebarCollapsed(next: boolean) {
  if (held !== null) {
    held = next;
    listeners.forEach((l) => l());
    return;
  }
  collapsed = next;
  try {
    window.localStorage.setItem(KEY, next ? "1" : "0");
  } catch {
    // Keep in memory only.
  }
  listeners.forEach((l) => l());
}
