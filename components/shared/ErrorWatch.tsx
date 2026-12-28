"use client";

/**
 * Any error that appears where the person can't see it is brought into view, on every page, phone and desktop.
 * Watches the page for a new error: an alert (role="alert") or a field marked invalid (aria-invalid, data-ap-invalid).
 * If the first new one (in page order) is off screen, it scrolls to the middle of the screen. Errors already on
 * screen are left alone, so typing in a field that turns red never jumps the page. Toasts and other fixed or
 * sticky things are skipped (they are always on screen). Smooth scroll, or instant with reduced motion.
 * Mounted once in app/layout.tsx, next to TypingWatch.
 */
import { useEffect } from "react";

const ERROR = '[role="alert"], [aria-invalid="true"], [data-ap-invalid]';

function pinned(el: Element): boolean {
  for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
    const p = getComputedStyle(n).position;
    if (p === "fixed" || p === "sticky") return true;
  }
  return false;
}

function onScreen(el: Element): boolean {
  const r = el.getBoundingClientRect();
  // Leave room for a top bar and a bottom action bar.
  return r.height > 0 && r.top >= 64 && r.bottom <= window.innerHeight - 96;
}

export function ErrorWatch() {
  useEffect(() => {
    let raf = 0;
    let recent: Element | null = null;
    let clear = 0;

    const consider = (found: Element[]) => {
      const errors = found
        .filter((el) => el.isConnected && el.matches(ERROR) && (el.matches('[role="alert"]') ? !!el.textContent?.trim() : true))
        .filter((el) => !pinned(el))
        .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
      const el = errors[0];
      if (!el || el === recent || onScreen(el)) return;
      recent = el;
      window.clearTimeout(clear);
      clear = window.setTimeout(() => (recent = null), 1500);
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (!el.isConnected || onScreen(el)) return;
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
      });
    };

    const observer = new MutationObserver((records) => {
      const found: Element[] = [];
      for (const r of records) {
        if (r.type === "attributes" && r.target instanceof Element) found.push(r.target);
        r.addedNodes.forEach((n) => {
          if (!(n instanceof Element)) return;
          found.push(n, ...Array.from(n.querySelectorAll(ERROR)));
        });
      }
      if (found.length) consider(found);
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-invalid", "role", "data-ap-invalid"] });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
      window.clearTimeout(clear);
    };
  }, []);
  return null;
}
