"use client";

/**
 * Pill rows (`.pill-row`) never wrap; they scroll sideways. Renders nothing. A plain mouse has no sideways wheel, so a
 * wheel turn over a row that overflows moves the row (the page scrolls as usual once the row reaches its end), and the
 * chosen pill is brought into view. Mounted once in app/layout.tsx.
 */
import { useEffect } from "react";
import "./pill-row.css";

const ON = '[aria-selected="true"],[aria-pressed="true"],[aria-current="page"]';

/** Moves only the row, never the page. */
function reveal(row: HTMLElement) {
  const on = row.querySelector<HTMLElement>(ON);
  if (!on || row.scrollWidth <= row.clientWidth) return;
  const r = row.getBoundingClientRect();
  const b = on.getBoundingClientRect();
  if (b.left < r.left + 32) row.scrollLeft -= r.left + 32 - b.left;
  else if (b.right > r.right - 32) row.scrollLeft += b.right - (r.right - 32);
}

export function PillScroll() {
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const row = (e.target as Element | null)?.closest?.<HTMLElement>(".pill-row");
      if (!row) return;
      const max = row.scrollWidth - row.clientWidth;
      if (max <= 1 || (e.deltaY > 0 ? row.scrollLeft >= max - 1 : row.scrollLeft <= 0)) return;
      e.preventDefault();
      row.scrollLeft += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    };
    let frame = 0;
    const revealAll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => document.querySelectorAll<HTMLElement>(".pill-row").forEach(reveal));
    };
    const seen = new MutationObserver(revealAll);
    seen.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["aria-selected", "aria-pressed"] });
    document.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("resize", revealAll);
    revealAll();
    return () => {
      cancelAnimationFrame(frame);
      seen.disconnect();
      document.removeEventListener("wheel", onWheel);
      window.removeEventListener("resize", revealAll);
    };
  }, []);
  return null;
}
