"use client";

import { useSyncExternalStore } from "react";

/** Stage 3: one tree per size, so a page never loads its data twice. null until the browser answers (server render). */
const QUERY = "(max-width: 767px)";
const subscribe = (cb: () => void) => {
  const m = window.matchMedia(QUERY);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
export function useIsPhone(): boolean | null {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => null);
}
