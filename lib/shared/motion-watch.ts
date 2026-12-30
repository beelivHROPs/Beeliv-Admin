/**
 * App-wide motion (lead 2026-12-30, picked from the motion demo): one watcher for every app, so no screen needs
 * its own code. Mounted once in app/layout.tsx (components/shared/MotionWatch.tsx).
 *
 * 1. Content in: when loading blocks (the shimmer classes) are replaced by real content, the new content fades
 *    in and rises 4px (240ms). Page changes themselves slide in (applicant.css, "Page navigation").
 * 2. Numbers count up: a big number (26px or larger) that appears with new content, or within 4 seconds of a
 *    page opening (its data often arrives a moment after the page), rolls up to its value once (700ms). "₦1,245,000", "82", "41%" count; dates, times and anything inside
 *    [data-no-countup] never do. If the app changes the number meanwhile, the count stops and the app's value
 *    stays.
 * 3. Press: buttons, links and rows press in slightly while held (about 8px narrower, never below 97%).
 * 4. Screen swap (lead 2026-12-30): when a screen changes without the address changing (a form becomes its
 *    "Request sent" screen, a tab shows its content, a step moves on), the new screen slides in like a page
 *    does (240ms, from 28px right). Only big blocks (a third of the window or more) that replace other
 *    content; pop-ups and menus keep their own motion.
 *
 * Only opacity, translate and scale are animated, with the Web Animations API, so no class or style the app
 * sets is touched. Everything is skipped under Reduce motion (the app setting or the device setting).
 */

const SHIMMER = ".bv-sk, .ap-shimmer, .ap-sk-box, .animate-shimmer, .animate-shimmer-inverse, .skel";
const PRESSABLE = 'button, a[href], [role="button"], [role="tab"], [role="option"], summary, label[for]';
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const NUMBER = /^([₦$€£]\s?)?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(%|[kKmM])?$/;

const reduced = () =>
  document.documentElement.hasAttribute("data-ap-reduce-motion") || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const isShimmer = (n: Node) => n instanceof Element && (n.matches(SHIMMER) || !!n.querySelector(SHIMMER));
const isPage = (n: Node) => n instanceof Element && (n.classList.contains("ap-page") || !!n.querySelector(".ap-page"));

function reveal(el: Element) {
  if (!(el instanceof HTMLElement) || el.matches(SHIMMER)) return;
  el.animate([{ opacity: 0, translate: "0 4px" }, { opacity: 1, translate: "0 0" }], { duration: 240, easing: EASE, fill: "backwards" });
}

const counted = new WeakSet<Text>();
function countUp(root: Element) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const found: Text[] = [];
  for (let n = walker.nextNode(); n && found.length < 24; n = walker.nextNode()) {
    const t = n as Text;
    const el = t.parentElement;
    if (counted.has(t) || !el || !NUMBER.test((t.nodeValue ?? "").trim())) continue;
    if (el.closest("[data-no-countup], input, textarea, select, [contenteditable]")) continue;
    if (parseFloat(getComputedStyle(el).fontSize) >= 26) found.push(t); // big numbers only
  }
  for (const text of found) {
    const raw = (text.nodeValue ?? "").trim();
    const m = NUMBER.exec(raw);
    if (!m) continue;
    const [, pre = "", whole, frac = "", suf = ""] = m;
    const target = Number(whole.replace(/,/g, "") + frac);
    if (!Number.isFinite(target) || target === 0 || target > 1e12) continue;
    counted.add(text);
    const decimals = frac ? frac.length - 1 : 0;
    const commas = whole.includes(",");
    const show = (v: number) => {
      const s = decimals ? v.toFixed(decimals) : String(Math.round(v));
      const [i, d] = s.split(".");
      return pre + (commas ? Number(i).toLocaleString("en-US") : i) + (d ? `.${d}` : "") + suf;
    };
    const lead = text.nodeValue!.slice(0, text.nodeValue!.indexOf(raw));
    const trail = text.nodeValue!.slice(text.nodeValue!.indexOf(raw) + raw.length);
    const original = text.nodeValue!;
    let last = lead + show(0) + trail;
    text.nodeValue = last;
    const t0 = performance.now() + 80;
    const tick = (now: number) => {
      if (text.nodeValue !== last) return; // the app changed it: keep the app's value
      const p = Math.min(1, Math.max(0, (now - t0) / 700));
      last = p >= 1 ? original : lead + show(target * (1 - Math.pow(1 - p, 3))) + trail;
      text.nodeValue = last;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

const OWN_MOTION = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-slot$="-content"], [data-sonner-toaster]';
function slideIn(el: HTMLElement) {
  el.animate([{ opacity: 0, translate: "28px 0" }, { opacity: 1, translate: "0 0" }], { duration: 240, delay: 20, easing: EASE, fill: "backwards" });
}
function isSwap(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement) || isPage(el)) return false;
  if (el.closest(OWN_MOTION) || el.closest("[data-no-swap]")) return false;
  const box = el.getBoundingClientRect();
  return box.height >= window.innerHeight / 3 && box.width >= Math.min(320, window.innerWidth * 0.6);
}

let pressed: { el: HTMLElement; anim: Animation } | null = null;
function pressFactor(el: HTMLElement): number {
  const w = el.getBoundingClientRect().width || 1;
  return Math.max(0.97, Math.min(0.995, 1 - 8 / w));
}
function release() {
  if (!pressed) return;
  const { el } = pressed;
  pressed.anim.cancel();
  el.animate([{ scale: String(pressFactor(el)) }, { scale: "1" }], { duration: 140, easing: EASE });
  pressed = null;
}
function press(e: PointerEvent) {
  if (e.button !== 0 || reduced()) return;
  const el = (e.target as Element | null)?.closest<HTMLElement>(PRESSABLE);
  if (!el || el.closest("[data-no-press]") || el.matches(":disabled, [aria-disabled='true']")) return;
  if (getComputedStyle(el).display === "inline") return; // a link inside a sentence
  const r = el.getBoundingClientRect();
  if (r.height > 480) return; // whole panels don't press
  release();
  pressed = { el, anim: el.animate([{ scale: "1" }, { scale: String(pressFactor(el)) }], { duration: 90, easing: EASE, fill: "forwards" }) };
}

let installed = false;
export function installMotionWatch(): () => void {
  if (installed || typeof window === "undefined" || typeof MutationObserver === "undefined" || !("animate" in Element.prototype)) return () => {};
  installed = true;
  let pageUntil = performance.now() + 4000; // first load: the page's data is still arriving
  const mo = new MutationObserver((records) => {
    if (reduced()) return;
    // React removes the old content and adds the new in separate records of the same batch, so the removals
    // are collected first, by parent.
    const lostLoading = new Set<Node>();
    const lostContent = new Set<Node>();
    for (const r of records)
      for (const n of r.removedNodes) {
        if (!(n instanceof Element)) continue;
        (isShimmer(n) ? lostLoading : lostContent).add(r.target);
      }
    for (const r of records) {
      if (!r.addedNodes.length) continue;
      const added = [...r.addedNodes].filter((n): n is Element => n instanceof Element && !isShimmer(n));
      if (!added.length) continue;
      const fromLoading = lostLoading.has(r.target);
      if (added.some(isPage)) pageUntil = performance.now() + 4000;
      if (fromLoading) added.forEach(reveal);
      else if (lostContent.has(r.target) && performance.now() > pageUntil - 3600) for (const el of added) if (isSwap(el)) slideIn(el);
      if (fromLoading || performance.now() < pageUntil) added.forEach(countUp);
    }
  });
  mo.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("pointerdown", press, { passive: true });
  ["pointerup", "pointercancel", "dragstart"].forEach((t) => document.addEventListener(t, release, { passive: true }));
  window.addEventListener("blur", release);
  return () => {
    mo.disconnect();
    document.removeEventListener("pointerdown", press);
    ["pointerup", "pointercancel", "dragstart"].forEach((t) => document.removeEventListener(t, release));
    window.removeEventListener("blur", release);
    installed = false;
  };
}
