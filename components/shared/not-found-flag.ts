"use client";

/**
 * "The in-app 404 is on screen" flag. The 404 (AreaError inShell) turns it on while it is shown, so an app frame
 * that decides per address whether to show its phone bottom nav can show it on the 404 too.
 */
import { useEffect, useSyncExternalStore } from "react";

let on = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function useNotFoundFlag(): boolean {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => on,
    () => false,
  );
}

export function useMarkNotFound(active: boolean) {
  useEffect(() => {
    if (!active) return;
    on = true;
    emit();
    return () => {
      on = false;
      emit();
    };
  }, [active]);
}
