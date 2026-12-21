"use client";

/**
 * Move between the tabs of the record on screen without clicking (lead 2026-12-20):
 *  - Left / Right arrow keys, anywhere on the page except while typing or with a dialog open.
 *  - A sideways two-finger touchpad swipe (like scrolling the filter pills), or a finger swipe on a touch screen.
 * Swipes over something that scrolls sideways itself (pill rows, wide tables) are left alone. The browser's own
 * "swipe = back" gesture is stopped only when a swipe actually changes the tab.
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

/** Moves one tab; returns false when there is no tab bar or no tab that way. `from` is where the swipe/key happened. */
function step(dir: 1 | -1, from: HTMLElement | null, focus: boolean, offset = 0): boolean {
  const bar = tabBar(from);
  if (!bar) return false;
  // Nothing picked yet (e.g. a segment bar showing everything): a forward swipe picks the first one.
  const next = bar.at < 0 ? (dir === 1 ? bar.tabs[0] : undefined) : bar.tabs[bar.at + dir];
  if (!next) return false;
  turn(dir, from, offset, () => {
    next.click();
    if (focus) next.focus();
    next.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  });
  return true;
}

/* ---------- Motion (lead 2026-12-20: "make the swipe real", no bounce) ----------
 * The content moves 1:1 with the fingers. When the tab changes, the old content carries on out the way it was
 * going and the new content comes in from the other side. A swipe let go too early glides back. */
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE = "cubic-bezier(.25, .8, .25, 1)"; // smooth stop, no overshoot
const SHIFT = 0.35; // how far (share of the width) content travels when it leaves or arrives

/** What moves with the swipe: the open tab panel, or else everything after the tab bar on the page. */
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
const fade = (x: number, w: number) => String(Math.max(0.35, 1 - Math.abs(x) / w));

/** While the fingers move: the content follows them exactly (x = how far, + is right). */
function drag(els: HTMLElement[], x: number) {
  if (still()) return;
  const w = widthOf(els);
  for (const el of els) { el.style.transition = "none"; el.style.transform = `translateX(${x}px)`; el.style.opacity = fade(x, w); }
}

/** Let go before the switch point (or no tab that way): glide back. */
function release(els: HTMLElement[]) {
  for (const el of els) {
    if (!el.style.transform) continue;
    el.style.transition = `transform 260ms ${EASE}, opacity 260ms ${EASE}`;
    el.style.transform = "";
    el.style.opacity = "";
    window.setTimeout(() => { el.style.transition = ""; }, 280);
  }
}

/** Old content leaves (from where the fingers left it), the tab switches, new content arrives from the other side. */
function turn(dir: 1 | -1, from: HTMLElement | null, offset: number, change: () => void) {
  const els = contentOf(from);
  if (still() || els.length === 0) { change(); return; }
  const w = widthOf(els);
  const out = -dir * w * SHIFT;
  const left = Math.abs(out - offset) / (w * SHIFT); // share of the leaving trip still to go
  for (const el of els) { el.style.transition = `transform ${Math.round(150 * left)}ms ease-in, opacity ${Math.round(150 * left)}ms ease-in`; el.style.transform = `translateX(${out}px)`; el.style.opacity = "0"; }
  window.setTimeout(() => {
    for (const el of els) { el.style.transition = ""; el.style.transform = ""; el.style.opacity = ""; }
    change();
    // Wait for React to draw the new tab, then bring it in.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      for (const el of contentOf(from)) el.animate([{ transform: `translateX(${dir * w * SHIFT}px)`, opacity: 0 }, { transform: "translateX(0)", opacity: 1 }], { duration: 300, easing: EASE });
    }));
  }, Math.round(150 * left));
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
      if (blocked(t) || scrollsSideways(t) || !tabBar(t)) return;
      e.preventDefault(); // keep the browser's swipe-back gesture from firing over a record with tabs
      const now = performance.now();
      const gap = now - lastAt;
      lastAt = now;
      // One switch per gesture: after a switch, ignore the momentum tail until the wheel goes quiet.
      if (spent && gap < 200) return;
      if (spent || gap > 200) { spent = false; acc = 0; moving = contentOf(t); }
      acc += e.deltaX;
      window.clearTimeout(backTimer);
      const limit = Math.min(WHEEL_STEP * 2, widthOf(moving) * 0.25);
      if (Math.abs(acc) < limit) {
        drag(moving, -acc);
        backTimer = window.setTimeout(() => release(moving), 140);
        return;
      }
      if (!step(acc > 0 ? 1 : -1, t, false, -acc)) release(moving);
      acc = 0;
      spent = true;
    };

    // Touch screens: the content follows the finger; let go past 25% of the width (or a quick flick) to switch.
    let start: { x: number; y: number; at: number; t: HTMLElement | null; els: HTMLElement[] | null } | null = null;
    const onTouchStart = (e: TouchEvent) => {
      const p = e.touches[0];
      const t = e.target as HTMLElement | null;
      start = e.touches.length === 1 && p && !blocked(t) && !scrollsSideways(t) && tabBar(t) ? { x: p.clientX, y: p.clientY, at: performance.now(), t, els: null } : null;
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
      if ((Math.abs(dx) < widthOf(s.els) * 0.25 && !fast) || !step(dx < 0 ? 1 : -1, s.t, false, dx)) release(s.els);
    };

    window.addEventListener("keydown", onKey);
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.clearTimeout(backTimer);
    };
  }, []);
  return null;
}
