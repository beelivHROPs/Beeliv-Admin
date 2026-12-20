"use client";

/**
 * Move between the tabs of the record on screen without clicking (lead 2026-12-20):
 *  - Left / Right arrow keys, anywhere on the page except while typing or with a dialog open.
 *  - A sideways two-finger touchpad swipe (like scrolling the filter pills), or a finger swipe on a touch screen.
 * Swipes over something that scrolls sideways itself (pill rows, wide tables) are left alone. The browser's own
 * "swipe = back" gesture is stopped only when a swipe actually changes the tab.
 * Picks the first visible tab bar in the main content; the tab is clicked (so the page's own state and URL update).
 */
import { useEffect } from "react";

const TYPING = "input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='combobox'], [role='slider']";
const WHEEL_STEP = 90; // accumulated sideways pixels that count as one swipe
const COOLDOWN = 550; // one tab per swipe gesture

function tabBar(from: HTMLElement | null) {
  const own = from?.closest<HTMLElement>("[role='tablist']");
  const list = own ?? [...document.querySelectorAll<HTMLElement>("main [role='tablist']")].find((l) => l.offsetParent !== null);
  if (!list) return null;
  const tabs = [...list.querySelectorAll<HTMLElement>("[role='tab']")].filter((b) => b.offsetParent !== null && !b.hasAttribute("disabled"));
  const at = tabs.findIndex((b) => b.getAttribute("aria-selected") === "true");
  return at < 0 ? null : { tabs, at };
}

/** Moves one tab; returns false when there is no tab bar or no tab that way. */
function step(dir: 1 | -1, from: HTMLElement | null, focus: boolean): boolean {
  const bar = tabBar(from);
  const next = bar?.tabs[bar.at + dir];
  if (!next) return false;
  next.click();
  if (focus) next.focus();
  next.scrollIntoView({ block: "nearest", inline: "nearest" });
  return true;
}

/** True when the pointer is over something that can itself scroll sideways (then the swipe belongs to it). */
function scrollsSideways(el: HTMLElement | null): boolean {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 2) {
      const o = getComputedStyle(n).overflowX;
      if (o === "auto" || o === "scroll") return true;
    }
  }
  return false;
}

const blocked = (t: HTMLElement | null) => !!t?.closest(TYPING) || !!document.querySelector("[aria-modal='true']") || !t?.closest("main");

export function KeyboardTabs() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest(TYPING) || document.querySelector("[aria-modal='true']")) return;
      if (step(e.key === "ArrowRight" ? 1 : -1, t, true)) e.preventDefault();
    };

    let acc = 0;
    let lastAt = 0;
    let quietUntil = 0;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || e.ctrlKey) return;
      const t = e.target as HTMLElement | null;
      if (blocked(t) || scrollsSideways(t) || !tabBar(t)) return;
      e.preventDefault(); // keep the browser's swipe-back gesture from firing over a record with tabs
      const now = performance.now();
      if (now < quietUntil) return;
      if (now - lastAt > 250) acc = 0;
      lastAt = now;
      acc += e.deltaX;
      if (Math.abs(acc) < WHEEL_STEP) return;
      step(acc > 0 ? 1 : -1, t, false);
      acc = 0;
      quietUntil = now + COOLDOWN;
    };

    let start: { x: number; y: number; t: HTMLElement | null } | null = null;
    const onTouchStart = (e: TouchEvent) => {
      const p = e.touches[0];
      start = e.touches.length === 1 && p ? { x: p.clientX, y: p.clientY, t: e.target as HTMLElement | null } : null;
    };
    const onTouchEnd = (e: TouchEvent) => {
      const p = e.changedTouches[0];
      const s = start;
      start = null;
      if (!s || !p || blocked(s.t) || scrollsSideways(s.t)) return;
      const dx = p.clientX - s.x;
      const dy = p.clientY - s.y;
      if (Math.abs(dx) < 70 || Math.abs(dy) > 45) return;
      step(dx < 0 ? 1 : -1, s.t, false);
    };

    window.addEventListener("keydown", onKey);
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchend", onTouchEnd);
    };
  }, []);
  return null;
}
