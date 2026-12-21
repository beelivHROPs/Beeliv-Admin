"use client";

/**
 * Shared approved phone list pieces (pa.css), so every phone list page looks the same:
 * pills (one line), search, ONE card of rows (tile or photo, title, grey line, badge right, arrow),
 * and the quiet "+ New ..." pill at the END of the page (never floating, never at the top).
 */
import Link from "next/link";
import type { ReactNode } from "react";
import "./pa.css";

export function PaArrow() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="flex-none text-(--ap-faint)">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

export function PaTile({ d }: { d: string }) {
  return (
    <span className="pa-tile-ic" aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
    </span>
  );
}

export const PA_ICON = {
  megaphone: "M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15 9a3 3 0 0 1 0 6M18 6a7 7 0 0 1 0 12",
  book: "M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5",
  play: "M6 4l14 8-14 8z",
  doc: "M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5",
  chart: "M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-8",
  people: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c1-4 4-6 7-6s6 2 7 6M17 11a3 3 0 1 0 0-6M22 21c-.5-3-2-4.5-4-5",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  door: "M6 21V4h10v17M16 4l3 1v16M13 12h.01",
  wallet: "M4 7h15v12H4zM4 7l11-3v3M16 13h.01",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
} as const;

export function PaPills<K extends string>({ label, value, onChange, options }: { label: string; value: K; onChange: (k: K) => void; options: [K, string, number?][] }) {
  return (
    <div role="group" aria-label={label} className="pa-pills">
      {options.map(([k, l, n]) => (
        <button key={k} type="button" className="pa-pill" aria-pressed={value === k} onClick={() => onChange(k)}>
          {l}{n === undefined ? "" : ` ${n}`}
        </button>
      ))}
    </div>
  );
}

/** THE phone tab control (Jobs pattern, locked 2026-12-21): ONE segmented row of 3 (max 4) short options.
 *  Under it, at most ONE pill row (PaPills) if needed. Never two pill rows. */
export function PaSeg<K extends string>({ label, value, onChange, options }: { label: string; value: K; onChange: (k: K) => void; options: [K, string, number?][] }) {
  return (
    <div className="pa-seg" role="group" aria-label={label}>
      {options.map(([k, l, n]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}>
          {l}{n ? ` ${n}` : ""}
        </button>
      ))}
    </div>
  );
}

export function PaSearch({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  return (
    <label className="pa-search">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} />
    </label>
  );
}

export function PaRow({ href, lead, title, sub, badge }: { href: string; lead: ReactNode; title: ReactNode; sub?: ReactNode; badge?: ReactNode }) {
  return (
    <Link href={href} className="pa-row">
      {lead}
      <span className="min-w-0 flex-1">
        <span className="pa-nm block truncate">{title}</span>
        {sub ? <span className="pa-sub block truncate">{sub}</span> : null}
      </span>
      {badge}
      <PaArrow />
    </Link>
  );
}

export function PaEmpty({ children }: { children: ReactNode }) {
  return <div className="pa-card"><p className="pa-empty">{children}</p></div>;
}

/** The quiet "+ New ..." pill at the end of a list page. */
export function PaAddLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="pa-gbtn self-start">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      {children}
    </Link>
  );
}

export function PaMore({ onMore }: { onMore: (() => void) | null }) {
  return onMore ? <button type="button" className="pa-gbtn w-full justify-center" onClick={onMore}>Show more</button> : null;
}
