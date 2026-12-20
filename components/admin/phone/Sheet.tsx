"use client";

/**
 * The design sheet's bottom sheet (PA_Add / PA_More): dim backdrop, white panel with 24px top corners, grab handle,
 * 18px bold title, 36px round close button, then rows. Escape and the backdrop close it; focus moves into it.
 */
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import "./pa.css";

export function PaSheet({ title, open, onClose, children, foot }: { title: string; open: boolean; onClose: () => void; children: ReactNode; /** Pinned under the scrolling body (e.g. a Done button). */ foot?: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const html = document.documentElement;
    const was = html.style.overflow;
    html.style.overflow = "hidden";
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      html.style.overflow = was;
      back?.focus?.();
    };
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="pa pa-sheet-wrap">
      <div className="pa-sheet-dim" onClick={onClose} aria-hidden="true" />
      <div ref={panel} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className="pa-sheet">
        <span className="pa-sheet-grab" aria-hidden="true" />
        <div className="pa-sheet-head">
          <b>{title}</b>
          <button type="button" className="pa-rb pa-rb-36" aria-label="Close" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        <div className="pa-sheet-body">{children}</div>
        {foot ? <div className="flex-none pt-3">{foot}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

const Chev = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>;

/** One sheet row: title, optional grey line under it, chevron (link) or tick (selected option). */
export function PaSheetRow({ href, onClick, title, sub, selected, trailing }: { href?: string; onClick?: () => void; title: ReactNode; sub?: ReactNode; selected?: boolean; trailing?: ReactNode }) {
  const inner = (
    <>
      <span className="flex-1">{title}{sub ? <span className="pa-sheet-sub">{sub}</span> : null}</span>
      {trailing ?? (selected !== undefined ? (selected ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--admin-primary)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg> : null) : <Chev />)}
    </>
  );
  return href ? <Link href={href} className="pa-sheet-row" onClick={onClick}>{inner}</Link> : <button type="button" className="pa-sheet-row" aria-pressed={selected} onClick={onClick}>{inner}</button>;
}
