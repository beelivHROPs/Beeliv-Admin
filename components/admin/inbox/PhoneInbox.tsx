"use client";

/**
 * Stage 3 phone Inbox list, translated from the design sheet (project/PA_Inbox.dc.html). Same real data as the
 * desktop list (useList). Desktop parity:
 *   search .............. search field (same 300 ms debounce)
 *   10 views + counts ... the sheet's 4 pills; the other 6 (with counts) under the sheet's "Filters" button
 *   row ................. avatar / business tile, name, type · subject, one chip (late > unread > status)
 *   preview + time ...... on the conversation page (keeps rows to the sheet's two lines)
 *   show more / empty / error / loading ... kept
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import "@/components/admin/phone/pa.css";
import { CASE_TYPES, typeFromUrl, type CaseRow, type CaseStatus, type CaseType, type CaseView } from "@/lib/admin/inbox/cases";
import { CHIPS, InboxScreen, SOURCE, title, useList, waited } from "./InboxScreen";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";

/** /admin/inbox: the phone list on phones, the desktop split view otherwise (one tree, one data load). */
export function InboxEntry() {
  const phone = useIsPhone();
  if (phone === null) return null;
  return phone ? <PhoneInbox /> : <InboxScreen />;
}

const PILLS: { key: CaseView; label: string }[] = [
  { key: "all", label: "All" }, { key: "mine", label: "Mine" }, { key: "waiting", label: "Waiting" }, { key: "resolved", label: "Resolved" },
];
const STATUS_CHIP: Record<CaseStatus, { tone: string; text: string }> = {
  new: { tone: "in", text: "New" }, open: { tone: "mu", text: "Open" }, waiting: { tone: "wn", text: "Waiting" },
  escalated: { tone: "ro", text: "Escalated" }, resolved: { tone: "ok", text: "Resolved" },
};
const ENQUIRY = new Set(["enquiry", "training-enquiry"]);

const Ic = ({ d }: { d: React.ReactNode }) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;

export function Face({ c }: { c: CaseRow }) {
  // Decision: the sheet shows business initials; the standing rule is never initials, so a business gets the sheet's tile with a building.
  if (ENQUIRY.has(c.source) && !c.clientName) return <span className="pa-tile-ic soft" aria-hidden="true"><Ic d={<><path d="M4 6h16v12H4z" /><path d="M4 7l8 6 8-6" /></>} /></span>;
  if (c.clientName) return <span className="pa-tile-ic" aria-hidden="true"><Ic d={<><path d="M5 20V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15" /><path d="M15 10h3a1 1 0 0 1 1 1v9M3 20h18M8.5 8h3M8.5 12h3M8.5 16h3" /></>} /></span>;
  return <AdminAvatar name={c.senderName} size={40} />;
}

export function chipOf(c: CaseRow) {
  if (c.late && c.status !== "resolved") return { tone: "ro", text: `${waited(c.waitingSince)} late` };
  if (c.unread > 0) return { tone: "in", text: c.unread === 1 ? "1 new" : `${c.unread} new` };
  return STATUS_CHIP[c.status];
}

export function PhoneInbox() {
  const [view, setView] = useState<CaseView>("all");
  // ?q= opens the list already searched ("Other conversations with this client", a client's Requests link).
  const [text, setText] = useState(() => (typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("q") ?? "").slice(0, 100)));
  const [search, setSearch] = useState(text);
  const [filters, setFilters] = useState(false);
  const [type, setType] = useState<CaseType | null>(typeFromUrl);
  const list = useList(view, search, type);
  useEffect(() => {
    const t = window.setTimeout(() => setSearch(text.trim()), 300);
    return () => window.clearTimeout(t);
  }, [text]);
  const counts = list.data?.counts ?? {};
  const extraOn = !PILLS.some((p) => p.key === view);
  const typeLabel = CASE_TYPES.find((t) => t.value === type)?.label;
  const label = (k: CaseView, l: string) => (counts[k] ? `${l} ${counts[k]}` : l);

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <div className="flex gap-2">
        <label className="pa-search">
          <Ic d={<><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></>} />
          <span className="sr-only">Search messages</span>
          <input type="search" value={text} maxLength={100} onChange={(e) => setText(e.target.value)} placeholder="Search messages" autoComplete="off" />
          {text ? <button type="button" aria-label="Clear search" onClick={() => setText("")} className="flex size-8 items-center justify-center"><Ic d={<path d="M6 6l12 12M18 6L6 18" />} /></button> : null}
        </label>
        <button type="button" className="pa-gbtn" style={{ height: 48, borderRadius: 24, padding: "0 14px", ...(extraOn || type ? { borderColor: "var(--admin-primary)", color: "var(--admin-primary)" } : {}) }} onClick={() => setFilters(true)} aria-label={extraOn || type ? `Filters, showing ${[extraOn ? CHIPS.find((c) => c.key === view)?.label : "", typeLabel ?? ""].filter(Boolean).join(", ")}` : "Filters"}>
          <Ic d={<path d="M4 6h16M7 12h10M10 18h4" />} />Filters
        </button>
      </div>
      <div role="group" aria-label="Show" className="pa-pills">
        {PILLS.map((p) => <button key={p.key} type="button" className="pa-pill" aria-pressed={view === p.key} onClick={() => setView(p.key)}>{label(p.key, p.label)}</button>)}
        {extraOn ? <button type="button" className="pa-pill" aria-pressed onClick={() => setFilters(true)}>{label(view, CHIPS.find((c) => c.key === view)?.label ?? "")}</button> : null}
        {typeLabel ? <button type="button" className="pa-pill" aria-pressed onClick={() => setFilters(true)}>{typeLabel}</button> : null}
      </div>

      {list.error ? (
        <div className="pa-card">
          <p className="pa-empty">{list.error === "restricted" ? "Your role cannot open the Inbox. If you think this is a mistake, contact a Beeliv administrator." : "We could not load the Inbox. Check your connection and try again."}</p>
          {list.error === "restricted" ? null : <div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={list.retry}>Try again</button></div>}
        </div>
      ) : !list.data ? (
        <div className="pa-card" role="status" aria-label="Loading conversations">{[0, 1, 2, 3].map((i) => <div key={i} className="pa-row"><span className="ap-shimmer size-10 rounded-full" /><span className="flex-1"><span className="ap-shimmer block h-3.5 w-2/5 rounded" /><span className="ap-shimmer mt-2 block h-3 w-3/5 rounded" /></span></div>)}</div>
      ) : list.data.items.length === 0 ? (
        <div className="pa-card">
          <p className="pa-empty">{search ? `Nothing matches "${search}".` : view === "all" && !type ? "Your Inbox is clear. Client requests, support messages and website enquiries show up here." : "No conversations in this view."}</p>
          {search || view !== "all" || type ? <div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={() => { setText(""); setView("all"); setType(null); }}>Show all</button></div> : null}
        </div>
      ) : (
        <>
          <div className="pa-card">
            {list.data.items.map((c) => {
              const chip = chipOf(c);
              return (
                <Link key={c.id} href={`/admin/inbox/${c.id}`} prefetch={false} className="pa-row">
                  <Face c={c} />
                  <span className="min-w-0 flex-1"><span className="pa-nm" style={c.unread ? undefined : { fontWeight: 600 }}>{title(c)}</span><span className="pa-sub">{SOURCE[c.source] ?? "Message"} · {c.subject}</span></span>
                  <span className={`pa-chip ${chip.tone}`}><span className="pa-dot" aria-hidden="true" />{chip.text}</span>
                </Link>
              );
            })}
          </div>
          {list.data.more ? <div className="pa-more"><button type="button" className="pa-gbtn" onClick={list.more}>Show more</button></div> : null}
        </>
      )}

      <PaSheet title="Show" open={filters} onClose={() => setFilters(false)}>
        {CHIPS.map((c) => (
          <PaSheetRow key={c.key} title={c.label} sub={counts[c.key] ? `${counts[c.key]} ${counts[c.key] === 1 ? "conversation" : "conversations"}` : undefined} selected={view === c.key} onClick={() => { setView(c.key); setFilters(false); }} />
        ))}
        <p className="pa-cap" style={{ margin: "16px 0 4px" }}>Type</p>
        {[{ value: null, label: "All types" }, ...CASE_TYPES].map((t) => (
          <PaSheetRow key={t.value ?? "all"} title={t.label} selected={type === t.value} onClick={() => { setType(t.value); setFilters(false); }} />
        ))}
      </PaSheet>
    </div>
  );
}
