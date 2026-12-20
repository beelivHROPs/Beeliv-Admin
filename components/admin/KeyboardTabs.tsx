"use client";

/**
 * Left / Right arrow keys move between the tabs of the record on screen (lead 2026-12-20: "swipe through using my
 * keypad"). Works anywhere on the page except while typing, inside a dialog, or with a modifier key held. Picks the
 * first visible tab bar in the main content; the tab is clicked (so the page's own state and URL update) and focused.
 */
import { useEffect } from "react";

const TYPING = "input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='combobox'], [role='slider']";

export function KeyboardTabs() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest(TYPING) || document.querySelector("[aria-modal='true']")) return;
      const own = t?.closest<HTMLElement>("[role='tablist']");
      const list = own ?? [...document.querySelectorAll<HTMLElement>("main [role='tablist']")].find((l) => l.offsetParent !== null);
      if (!list) return;
      const tabs = [...list.querySelectorAll<HTMLElement>("[role='tab']")].filter((b) => b.offsetParent !== null && !b.hasAttribute("disabled"));
      const at = tabs.findIndex((b) => b.getAttribute("aria-selected") === "true");
      if (at < 0) return;
      const next = tabs[at + (e.key === "ArrowRight" ? 1 : -1)];
      if (!next) return;
      e.preventDefault();
      next.click();
      next.focus();
      next.scrollIntoView({ block: "nearest", inline: "nearest" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return null;
}
