"use client";

/**
 * Move between the tabs of the record on screen without clicking (lead 2026-12-20):
 *  - Left / Right arrow keys, anywhere on the page except while typing or with a dialog open.
 *  - A sideways two-finger touchpad swipe (like scrolling the filter pills), or a finger swipe on a touch screen.
 * Swipes over something that scrolls sideways itself (pill rows, wide tables) are left alone. The browser's own
 * "swipe = back" gesture still works: a swipe is taken only when there is a tab that way (first tab + back swipe = back).
 * Works on every tab design (record tabs, phone segment bars, pill rows, list quick tabs). Picks the bar under the
 * pointer, else the first visible one on the page; the tab is clicked (so the page's own state and URL update).
 */
import { useEffect } from "react";

const TYPING = "input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='combobox'], [role='slider']";
const WHEEL_STEP = 90; // touchpad switch point = up to 2x this, or 25% of the content width

/** Every tab design: record tabs (role=tablist), phone segment bars (.pa-seg), pill rows (.pa-pills, desktop .pill-row) and list quick tabs (.ad-quick). */
const BARS = "[role='tablist'], .pa-seg, .pa-pills, .ad-quick, .pill-row[role='group']";
const visible = (el: HTMLElement) => el.offsetParent !== null || getComputedStyle(el).position === "fixed";

function tabBar(from: HTMLElement | null) {
  const own = from?.closest<HTMLElement>(BARS);
  const scope = from?.closest<HTMLElement>("main, .applicant-shell") ?? document;
  const list = own ?? [...scope.querySelectorAll<HTMLElement>(BARS)].find(visible);
  if (!list) return null;
  const tabs = [...list.querySelectorAll<HTMLElement>("[role='tab'], button[aria-pressed], a[aria-current]")].filter((b) => visible(b) && !b.hasAttribute("disabled"));
  if (tabs.length < 2) return null;
  const at = tabs.findIndex((b) => b.getAttribute("aria-selected") === "true" || b.getAttribute("aria-pressed") === "true" || (b.hasAttribute("aria-current") && b.getAttribute("aria-current") !== "false"));
  return { tabs, at };
}

/**
 * Touchpad (desktop) only (lead 2026-12-21): filter pill rows are swiped only with the pointer ON the row, as before;
 * over the list a sideways swipe is the browser's back/forward. Real tabs (role=tablist, phone segment bars) still
 * switch from anywhere on the page.
 */
function wheelTarget(t: HTMLElement | null): boolean {
  if (t?.closest(BARS)) return true;
  const scope = t?.closest<HTMLElement>("main, .applicant-shell") ?? document;
  const first = [...scope.querySelectorAll<HTMLElement>(BARS)].find(visible);
  return !!first && first.matches("[role='tablist'], .pa-seg");
}

/** Moves one tab; returns false when there is no tab bar or no tab that way. `from` is where the swipe/key happened. */
function step(dir: 1 | -1, from: HTMLElement | null, focus: boolean): boolean {
  const bar = tabBar(from);
  if (!bar) return false;
  // Nothing picked yet (e.g. a segment bar showing everything): a forward swipe picks the first one.
  const next = bar.at < 0 ? (dir === 1 ? bar.tabs[0] : undefined) : bar.tabs[bar.at + dir];
  if (!next) return false;
  turn(from, () => {
    next.click();
    if (focus) next.focus();
    next.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  });
  return true;
}

/* ---------- Motion (lead 2026-12-21: "just normal fade motion is fine") ----------
 * Nothing slides. While the fingers move the content dims a little (so the swipe is felt); when the tab changes the
 * old content fades out and the new one fades in. A swipe let go too early just fades back to full. */
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE = "ease";
const OUT_MS = 160;
const IN_MS = 260;

/** What fades with the swipe: the open tab panel, or else everything after the tab bar on the page. */
function contentOf(from: HTMLElement | null): HTMLElement[] {
  const scope = from?.closest<HTMLElement>("main, .applicant-shell") ?? document.querySelector<HTMLElement>("main");
  if (!scope) return [];
  const panel = [...scope.querySelectorAll<HTMLElement>("[role='tabpanel']")].find(visible);
  if (panel) return [panel];
  const bar = from?.closest<HTMLElement>(BARS) ?? [...scope.querySelectorAll<HTMLElement>(BARS)].find(visible);
  const out: HTMLElement[] = [];
  for (let n: HTMLElement | null = bar ?? null; n && n !== scope && out.length === 0; n = n.parentElement) {
    for (let sib = n.nextElementSibling; sib; sib = sib.nextElementSibling) if (sib instanceof HTMLElement && visible(sib)) out.push(sib);
  }
  return out;
}

const widthOf = (els: HTMLElement[]) => els[0]?.getBoundingClientRect().width || window.innerWidth;

/** While the fingers move: a light dim, deeper the further they go (x = how far). No movement. */
function drag(els: HTMLElement[], x: number) {
  if (still()) return;
  const o = String(Math.max(0.7, 1 - (Math.abs(x) / widthOf(els)) * 0.6));
  for (const el of els) { el.style.transition = "none"; el.style.opacity = o; }
}

/** Let go before the switch point (or no tab that way): fade back to full. */
function release(els: HTMLElement[]) {
  for (const el of els) {
    if (!el.style.opacity) continue;
    el.style.transition = `opacity ${IN_MS}ms ${EASE}`;
    el.style.opacity = "";
    window.setTimeout(() => { el.style.transition = ""; }, IN_MS + 20);
  }
}

/** Old content fades out, the tab switches, the new content fades in. */
function turn(from: HTMLElement | null, change: () => void) {
  const els = contentOf(from);
  if (still() || els.length === 0) { change(); return; }
  for (const el of els) { el.style.transition = `opacity ${OUT_MS}ms ${EASE}`; el.style.opacity = "0"; }
  window.setTimeout(() => {
    change();
    // Wait for React to draw the new tab, then fade it in (stays hidden until then, so nothing flashes).
    requestAnimationFrame(() => requestAnimationFrame(() => {
      for (const el of els) { el.style.transition = ""; el.style.opacity = ""; }
      for (const el of contentOf(from)) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: IN_MS, easing: EASE });
    }));
  }, OUT_MS);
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

const blocked = (t: HTMLElement | null) => !!t?.closest(TYPING) || !!document.querySelector("[aria-modal='true']") || !t?.closest("main, .applicant-shell");

/** Touches that start this close to the screen edge are left to the phone's back gesture. */
const EDGE = 24;

export function KeyboardTabs() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest(TYPING) || document.querySelector("[aria-modal='true']")) return;
      if (step(e.key === "ArrowRight" ? 1 : -1, t, true)) e.preventDefault();
    };

    // Touchpad: the content follows the two-finger swipe; past the switch point the tab changes.
    let acc = 0;
    let lastAt = 0;
    let spent = false; // this gesture already switched a tab
    let moving: HTMLElement[] = [];
    let backTimer = 0;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || e.ctrlKey) return;
      const t = e.target as HTMLElement | null;
      if (blocked(t) || scrollsSideways(t) || !wheelTarget(t)) return;
      const bar = tabBar(t);
      if (!bar) return;
      // Keep both gestures: only take the swipe when there is a tab that way. On the first tab a back swipe
      // (fingers moving right, deltaX < 0) has nowhere to go, so the browser's own back gesture runs as usual.
      const now = performance.now();
      const gap = now - lastAt;
      lastAt = now;
      if (gap > 200) { spent = false; moving = []; } // a new gesture
      const way: 1 | -1 = e.deltaX > 0 ? 1 : -1;
      const room = bar.at < 0 ? way === 1 : !!bar.tabs[bar.at + way];
      if (!room && !spent && !moving.length) return; // nothing that way: the browser's back/forward runs
      e.preventDefault(); // a tab is changing: keep the browser's back/forward gesture from firing too
      // One switch per gesture: after a switch, ignore the momentum tail until the wheel goes quiet.
      if (spent && gap < 200) return;
      if (spent || !moving.length) { spent = false; acc = 0; moving = contentOf(t); }
      acc += e.deltaX;
      window.clearTimeout(backTimer);
      const limit = Math.min(WHEEL_STEP * 2, widthOf(moving) * 0.25);
      if (Math.abs(acc) < limit) {
        drag(moving, -acc);
        backTimer = window.setTimeout(() => { release(moving); moving = []; }, 140);
        return;
      }
      if (!step(acc > 0 ? 1 : -1, t, false)) release(moving);
      acc = 0;
      spent = true;
    };

    // Touch screens: the content follows the finger; let go past 25% of the width (or a quick flick) to switch.
    let start: { x: number; y: number; at: number; t: HTMLElement | null; els: HTMLElement[] | null } | null = null;
    const onTouchStart = (e: TouchEvent) => {
      const p = e.touches[0];
      const t = e.target as HTMLElement | null;
      // The outer 24px on each side belong to the phone's own back gesture (iOS left edge, Android both edges).
      const edge = !!p && (p.clientX < EDGE || p.clientX > window.innerWidth - EDGE);
      start = e.touches.length === 1 && p && !edge && !blocked(t) && !scrollsSideways(t) && tabBar(t) ? { x: p.clientX, y: p.clientY, at: performance.now(), t, els: null } : null;
    };
    const onTouchMove = (e: TouchEvent) => {
      const p = e.touches[0];
      if (!start || !p) return;
      const dx = p.clientX - start.x;
      const dy = p.clientY - start.y;
      if (!start.els) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { start = null; return; } // a scroll, not a swipe
        if (Math.abs(dx) < 10) return;
        start.els = contentOf(start.t);
      }
      drag(start.els, dx);
    };
    const onTouchEnd = (e: TouchEvent) => {
      const p = e.changedTouches[0];
      const s = start;
      start = null;
      if (!s || !p || !s.els) return;
      const dx = p.clientX - s.x;
      const fast = Math.abs(dx) / Math.max(1, performance.now() - s.at) > 0.5 && Math.abs(dx) > 40;
      if ((Math.abs(dx) < widthOf(s.els) * 0.25 && !fast) || !step(dx < 0 ? 1 : -1, s.t, false)) release(s.els);
    };

    window.addEventListener("keydown", onKey);
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    // The system took the gesture (e.g. back swipe): put the content back where it was.
    const onTouchCancel = () => {
      const s = start;
      start = null;
      if (s?.els) release(s.els);
    };
    window.addEventListener("touchcancel", onTouchCancel, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchCancel);
      window.clearTimeout(backTimer);
    };
  }, []);
  return null;
}
