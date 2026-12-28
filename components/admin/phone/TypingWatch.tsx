"use client";

/**
 * Lead 2026-12-28: on phones the keyboard pushed the floating bottom buttons (job, invite, offer and other forms) up over the
 * fields. While a field on the page has focus, <html data-pa-typing> is set and admin.css hides those bars; they come back
 * when the keyboard closes. Fields inside a sheet or dialog don't count: their own button stays where it is.
 */
import { useEffect } from "react";

const FIELD = "input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=file]):not([type=range]), textarea, select, [contenteditable=\"true\"]";

export function PhoneTypingWatch() {
  useEffect(() => {
    const root = document.documentElement;
    const phone = window.matchMedia("(max-width: 767px)");
    let off: ReturnType<typeof setTimeout> | undefined;
    const typing = (el: EventTarget | null) =>
      phone.matches && el instanceof Element && el.matches(FIELD) && !el.closest("[role=dialog], .pa-sheet-wrap, [data-keep-bar]");
    const onIn = (e: FocusEvent) => {
      clearTimeout(off);
      if (typing(e.target)) root.setAttribute("data-pa-typing", "");
      else root.removeAttribute("data-pa-typing");
    };
    // A short wait so moving from one field to the next doesn't flash the bar.
    const onOut = () => {
      clearTimeout(off);
      off = setTimeout(() => { if (!typing(document.activeElement)) root.removeAttribute("data-pa-typing"); }, 120);
    };
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      clearTimeout(off);
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
      root.removeAttribute("data-pa-typing");
    };
  }, []);
  return null;
}
