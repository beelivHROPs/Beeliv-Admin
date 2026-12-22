"use client";

import { useState } from "react";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";

/**
 * Phone Team & Access: the same "Filters" button + Beeliv sheet the other Admin lists use (Applicants, Jobs),
 * instead of the phone's own select picker (which drew in the browser's colours).
 */
export function PhoneStatusFilter<S extends string>({ value, order, label, counts, onChange, noun }: { value: S; order: readonly S[]; label: (s: S) => string; counts: Partial<Record<S, number>>; onChange: (s: S) => void; noun: [string, string] }) {
  const [open, setOpen] = useState(false);
  const narrowed = value !== order[0];
  const shown = counts[value] ?? 0;
  return (
    <>
      <button type="button" className="pa-gbtn flex-none" onClick={() => setOpen(true)} style={narrowed ? { borderColor: "var(--admin-primary)", color: "var(--admin-primary)" } : undefined}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
        {narrowed ? "Filters · 1" : "Filters"}
      </button>
      <PaSheet title="Filters" open={open} onClose={() => setOpen(false)} foot={<button type="button" className="pa-pbtn" onClick={() => setOpen(false)}>{`Show ${shown} ${shown === 1 ? noun[0] : noun[1]}`}</button>}>
        <p className="pa-cap mt-1">Status</p>
        {order.map((s) => <PaSheetRow key={s} title={`${label(s)} ${counts[s] ?? 0}`} selected={value === s} onClick={() => onChange(s)} />)}
      </PaSheet>
    </>
  );
}
