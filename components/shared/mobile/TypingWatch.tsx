"use client";

/**
 * Lead 2026-12-28: on phones the keyboard pushed the bottom buttons and tab bars up over the page while typing. On EVERY page:
 * when a field gets focus, anything pinned to the bottom of the screen (fixed or sticky) hides, and it comes back when the
 * keyboard closes. Kept: anything inside a sheet or dialog (its own buttons), and the bar that holds the field being typed in
 * (e.g. a chat reply box). Phones only; desktop is never touched.
 */
import { useEffect } from "react";

const FIELD = "input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]):not([type=file]):not([type=range]):not([type=color]), textarea, select, [contenteditable=\"true\"]";
const KEEP = "[role=dialog], [aria-modal=true], .pa-sheet-wrap, .pt-sheet-wrap, [data-keep-bar]";
const MARK = "data-kb-hide";

export function TypingWatch() {
  useEffect(() => {
    const phone = window.matchMedia("(max-width: 767px)");
    let off: ReturnType<typeof setTimeout> | undefined;
    const isField = (el: Element | null): el is Element => !!el && el.matches(FIELD) && !el.closest(KEEP);
    const show = () => document.querySelectorAll(`[${MARK}]`).forEach((el) => el.removeAttribute(MARK));
    const hide = (field: Element) => {
      const h = window.innerHeight;
      for (const el of document.body.querySelectorAll<HTMLElement>("body *")) {
        const s = getComputedStyle(el);
        if (s.position !== "fixed" && s.position !== "sticky") continue;
        if (s.bottom === "auto" || s.display === "none") continue;
        const r = el.getBoundingClientRect();
        // Pinned to the bottom part of the screen, not a full-screen layer, not the bar being typed in.
        if (r.height === 0 || r.top < h * 0.45 || r.bottom < h - 140) continue;
        if (el.contains(field) || el.closest(KEEP)) continue;
        el.setAttribute(MARK, "");
      }
    };
    const onIn = (e: FocusEvent) => {
      clearTimeout(off);
      const t = e.target instanceof Element ? e.target : null;
      if (phone.matches && isField(t)) hide(t);
      else show();
    };
    // A short wait so moving from one field to the next doesn't flash the bars.
    const onOut = () => {
      clearTimeout(off);
      off = setTimeout(() => { if (!isField(document.activeElement)) show(); }, 150);
    };
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      clearTimeout(off);
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
      show();
    };
  }, []);
  return null;
}
