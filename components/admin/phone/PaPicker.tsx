"use client";

import { useState } from "react";
import { PaSheet, PaSheetRow } from "./Sheet";

/**
 * A quiet picker field for phone pages: looks like the search field, opens the Beeliv bottom sheet of choices.
 * Replaces the phone's own <select> picker, which drew in the browser's colours, not Admin's.
 */
export function PaPicker({ label, value, options, onChange, className = "min-w-0 flex-1" }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value)?.label ?? label;
  return (
    <>
      <button type="button" className={`pa-search relative text-left ${className}`} aria-haspopup="dialog" aria-label={`${label}: ${current}`} onClick={() => setOpen(true)}>
        <span className="min-w-0 flex-1 truncate pr-6 text-[15px] font-semibold text-(--ap-ink)">{current}</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="pointer-events-none absolute right-3.5 text-(--ap-muted)"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      <PaSheet title={label} open={open} onClose={() => setOpen(false)}>
        {options.map((o) => <PaSheetRow key={o.value} title={o.label} selected={o.value === value} onClick={() => { onChange(o.value); setOpen(false); }} />)}
      </PaSheet>
    </>
  );
}
