"use client";

/**
 * Stage 3 phone Staff documents list (sheet PA_StaffDocs): search, status pills, one card of rows
 * (photo, name, "document · when", status chip). Shared by the preview and live views; each passes its own rows.
 * Phone only: the desktop list is untouched.
 */
import Link from "next/link";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import "@/components/admin/phone/pa.css";

export type PaTone = "ok" | "wn" | "in" | "ro" | "mu";
export const TONE: Record<"ok" | "warn" | "bad" | "info" | "mute", PaTone> = { ok: "ok", warn: "wn", bad: "ro", info: "in", mute: "mu" };

export type PhoneDocRow = {
  key: string;
  name: string;
  personId: string;
  reference: string;
  sub: string;
  chip: [string, PaTone];
  href?: string;
  onOpen?: () => void;
};

/** "today" / "yesterday" / "3 days ago" / "on 14 Dec". */
export function when(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(new Date()) - day(d)) / 86400000);
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days > 1 && days < 7) return `${days} days ago`;
  return `on ${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
}

function Row({ r }: { r: PhoneDocRow }) {
  const inner = (
    <>
      <AdminAvatar name={r.name} personId={r.personId} staffReference={r.reference} size={40} />
      <span className="min-w-0 flex-1">
        <span className="pa-nm block">{r.name}</span>
        <span className="pa-sub block">{r.sub}</span>
      </span>
      <span className={`pa-chip ${r.chip[1]} flex-none`}><span className="pa-dot" aria-hidden="true" />{r.chip[0]}</span>
    </>
  );
  if (r.href) return <Link href={r.href} className="pa-row">{inner}</Link>;
  if (r.onOpen) return <button type="button" className="pa-row w-full text-left" onClick={r.onOpen}>{inner}</button>;
  return <div className="pa-row">{inner}</div>;
}

export function PhoneStaffDocuments({
  pills, active, onPill, text, onSearch, rows, total, status, error, onRetry, empty, filtered, onClear, more, notice,
}: {
  pills: { key: string; label: string }[];
  active: string;
  onPill: (k: string) => void;
  text: string;
  onSearch: (v: string) => void;
  rows: PhoneDocRow[];
  total: number;
  status: "loading" | "ready" | "error" | "restricted";
  error?: string;
  onRetry?: () => void;
  empty: boolean;
  filtered: boolean;
  onClear: () => void;
  more?: React.ReactNode;
  notice?: string;
}) {
  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <label className="pa-search">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
        <input type="search" aria-label="Search staff documents" placeholder="Search name or document" value={text} onChange={(e) => onSearch(e.target.value)} />
      </label>
      <div role="group" aria-label="Status" className="pa-pills">
        {pills.map((p) => (
          <button key={p.key} type="button" className="pa-pill" aria-pressed={active === p.key} onClick={() => onPill(p.key)}>{p.label}</button>
        ))}
      </div>
      {notice ? <p role="status" className="pa-card pa-empty">{notice}</p> : null}
      {status === "restricted" ? (
        <div className="pa-card"><p className="pa-empty">Your role cannot open staff documents.</p></div>
      ) : status === "error" && rows.length === 0 ? (
        <div className="pa-card">
          <p className="pa-empty">{error || "Staff documents could not load. Check your connection and try again."}</p>
          {onRetry ? <div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={onRetry}>Try again</button></div> : null}
        </div>
      ) : status === "loading" && rows.length === 0 ? (
        <div className="pa-card" role="status" aria-label="Loading">
          {[0, 1, 2].map((i) => <div key={i} className="pa-row"><span className="ap-shimmer size-10 rounded-full" /><span className="flex-1"><span className="ap-shimmer block h-3.5 w-2/5 rounded" /><span className="ap-shimmer mt-2 block h-3 w-3/5 rounded" /></span></div>)}
        </div>
      ) : empty ? (
        <div className="pa-card"><p className="pa-empty">No staff documents yet. They show here once staff upload them.</p></div>
      ) : rows.length === 0 ? (
        <div className="pa-card">
          <p className="pa-empty">{filtered ? "Nothing matches. Try another name or status." : "Nothing here."}</p>
          {filtered ? <div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={onClear}>Clear search and filters</button></div> : null}
        </div>
      ) : (
        <>
          <p className="pa-cap" style={{ margin: "4px 4px 0" }}>{total} {total === 1 ? "document" : "documents"}</p>
          <div className="pa-card overflow-hidden">
            {rows.map((r) => <Row key={r.key} r={r} />)}
          </div>
          {more}
        </>
      )}
    </div>
  );
}
