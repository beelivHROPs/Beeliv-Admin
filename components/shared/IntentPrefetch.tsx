"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { onReadCacheChange, warmPages } from "@/lib/shared/read-cache";

/**
 * Speed (lead 2026-12-30: "pages should be instant"): a page starts loading the moment a finger touches its link or
 * row (or the mouse rests on it for a moment), not only when the tap ends. By the time the finger lifts, most of the
 * page is already here. App-wide, mounted once in app/layout.tsx; no screen needs its own code.
 *
 * Only this app's own pages are loaded (same origin, not /api, not files or downloads), each at most once a minute.
 * Rows that open on click (components/admin/RowClick.tsx) are covered through the first link inside them.
 *
 * Warm-up (lead 2026-12-30: "as fast as native apps"): shortly after the app opens, after any change, and when the
 * tab comes back into view, the menu pages (every link in the app's navigation) are loaded in the background, code
 * and data both (lib/shared/read-cache.ts warmPages), so a tab opens with its data already there.
 */
const NAV = "nav a[href], [role='navigation'] a[href], .pt-nav a[href]";
const ROW = "tr, li, [data-row], [role='row']";
const SKIP = /^\/(api|_next)\/|\.[a-z0-9]{2,5}$/i;

export function IntentPrefetch() {
  const router = useRouter();
  useEffect(() => {
    const done = new Map<string, number>();
    const hrefOf = (target: EventTarget | null): string | null => {
      if (!(target instanceof Element)) return null;
      const a = target.closest<HTMLAnchorElement>("a[href]") ?? target.closest(ROW)?.querySelector<HTMLAnchorElement>("a[href]") ?? null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return null;
      let url: URL;
      try {
        url = new URL(a.href, location.href);
      } catch {
        return null;
      }
      if (url.origin !== location.origin || SKIP.test(url.pathname)) return null;
      const href = url.pathname + url.search;
      return href === location.pathname + location.search ? null : href;
    };
    const warm = (target: EventTarget | null) => {
      const href = hrefOf(target);
      if (!href) return;
      const now = Date.now();
      if (now - (done.get(href) ?? 0) < 60_000) return;
      done.set(href, now);
      try {
        router.prefetch(href);
      } catch {
        /* a failed warm-up only means the normal tap loads it */
      }
    };
    let hover: ReturnType<typeof setTimeout> | undefined;
    const onDown = (e: PointerEvent) => warm(e.target);
    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      clearTimeout(hover);
      const t = e.target;
      hover = setTimeout(() => warm(t), 80);
    };
    let warmTimer: ReturnType<typeof setTimeout> | undefined;
    const warmMenu = (delay: number) => {
      clearTimeout(warmTimer);
      warmTimer = setTimeout(() => {
        if (document.visibilityState !== "visible") return;
        const pages = [location.pathname];
        for (const a of document.querySelectorAll<HTMLAnchorElement>(NAV)) {
          const href = hrefOf(a)?.split("?")[0];
          if (!href || pages.includes(href)) continue;
          pages.push(href);
          warm(a); // the page's code, at most once a minute
        }
        void warmPages(pages);
      }, delay);
    };
    const onVisible = () => warmMenu(800);
    onReadCacheChange(() => warmMenu(2000));
    warmMenu(1500);
    document.addEventListener("visibilitychange", onVisible);
    document.addEventListener("pointerdown", onDown, { passive: true, capture: true });
    document.addEventListener("pointerover", onOver, { passive: true });
    return () => {
      clearTimeout(hover);
      clearTimeout(warmTimer);
      onReadCacheChange(() => undefined);
      document.removeEventListener("visibilitychange", onVisible);
      document.removeEventListener("pointerdown", onDown, { capture: true });
      document.removeEventListener("pointerover", onOver);
    };
  }, [router]);
  return null;
}
