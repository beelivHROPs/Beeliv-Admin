"use client";

/**
 * Stage 3 phone Offers list (sheet PA_Offers): search + Filters drawer (client, vacancy), status pills with counts,
 * one card of rows (photo, name, "role · what happens next", status chip), "New offer" under the list.
 * Same hook and URL params as desktop (useOffers, tab / client / vacancy / q).
 */
import Link from "next/link";
import { useRef, useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { useUrlParams } from "@/components/admin/applicants/url";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import "@/components/admin/phone/pa.css";
import { useOffers } from "@/lib/admin/offers/hooks";
import type { OfferQuery, OfferRow, OfferStatus } from "@/lib/admin/offers/types";
import { isTab, NEW_OFFER_HREF, offerEditHref, offerHref, STATUS_LABEL, TAB_LABEL, TAB_ORDER } from "./meta";

const STEP = 30;
const TONE: Record<OfferStatus, string> = { draft: "mu", "pending-approval": "wn", approved: "in", sent: "in", viewed: "in", accepted: "ok", declined: "ro", expired: "mu", withdrawn: "mu" };
const SHORT: Partial<Record<OfferStatus, string>> = { "pending-approval": "Waiting approval" };
const PLUS = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;

function day(ymdOrIso: string): string {
  const d = new Date(ymdOrIso.length === 10 ? `${ymdOrIso}T12:00:00` : ymdOrIso);
  return d.toLocaleDateString("en-GB", d.getFullYear() === new Date().getFullYear() ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" }).replace("Sept", "Sep");
}
/** What happens next, or when it ended (same wording as the desktop board). */
function nextLine(r: OfferRow): string {
  switch (r.status) {
    case "pending-approval": return "with Head of Ops";
    case "approved": return "ready to send";
    case "sent":
    case "viewed": return r.expiresAt ? `respond by ${day(r.expiresAt)}` : `starts ${day(r.startDate)}`;
    case "expired": return `ended ${day(r.expiresAt ?? r.updatedAt)}`;
    case "declined": return `said no ${day(r.updatedAt)}`;
    case "withdrawn": return `withdrawn ${day(r.updatedAt)}`;
    default: return `starts ${day(r.startDate)}`;
  }
}
function Box({ children }: { children: React.ReactNode }) {
  return <div className="pa-card"><p className="pa-empty">{children}</p></div>;
}

export function PhoneOffers() {
  const url = useUrlParams();
  const rawTab = url.get("tab");
  const query: OfferQuery = { search: url.get("q"), tab: isTab(rawTab) ? rawTab : "all", clientId: url.get("client"), vacancyId: url.get("vacancy") };
  const live = useOffers(query);
  const [last, setLast] = useState<typeof live.data>(null);
  if (live.data && live.data !== last) setLast(live.data);
  const page = live.data ?? last;
  const [limit, setLimit] = useState(STEP);
  const [text, setText] = useState(query.search);
  const [filters, setFilters] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const set = (p: Record<string, string | undefined>) => { url.set(p); setLimit(STEP); };
  const onSearch = (v: string) => { setText(v); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => set({ q: v.trim() || undefined }), 250); };
  const narrowed = [query.clientId, query.vacancyId].filter(Boolean).length;

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <div className="flex gap-2">
        <label className="pa-search">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
          <input type="search" aria-label="Search offers" placeholder="Search name, role or client" value={text} onChange={(e) => onSearch(e.target.value)} />
        </label>
        <button type="button" className="pa-gbtn flex-none" onClick={() => setFilters(true)} style={narrowed ? { borderColor: "var(--admin-primary)", color: "var(--admin-primary)" } : undefined}>{narrowed ? `Filters · ${narrowed}` : "Filters"}</button>
      </div>
      <div role="group" aria-label="Status" className="pa-pills">
        {TAB_ORDER.filter((t) => t === "all" || t === query.tab || (page?.tabCounts[t] ?? 0) > 0).map((t) => (
          <button key={t} type="button" className="pa-pill" aria-pressed={query.tab === t} onClick={() => set({ tab: t === "all" ? undefined : t })}>{t === "pending-approval" ? "Waiting approval" : TAB_LABEL[t]}{page ? ` ${page.tabCounts[t]}` : ""}</button>
        ))}
      </div>
      {live.status === "restricted" ? <Box>Your role cannot open Offers.</Box>
        : live.status === "error" && !page ? <div className="pa-card"><p className="pa-empty">Offers could not load. Check your connection and try again.</p><div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={live.retry}>Try again</button></div></div>
        : !page ? <div className="pa-card" role="status" aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="pa-row"><span className="ap-shimmer size-10 rounded-full" /><span className="flex-1"><span className="ap-shimmer block h-3.5 w-2/5 rounded" /><span className="ap-shimmer mt-2 block h-3 w-3/5 rounded" /></span></div>)}</div>
        : page.workspaceEmpty ? <Box>No offers yet. Create one from an applicant&apos;s page once they are selected. Operations approves it before it can be sent.</Box>
        : page.total === 0 ? <Box>{narrowed || query.search ? "Nothing matches. Try another name or clear the filters." : `No ${TAB_LABEL[query.tab].toLowerCase()} offers.`}</Box>
        : (
          <>
            <div className="pa-card overflow-hidden">
              {page.rows.slice(0, limit).map((r) => (
                <Link key={r.id} href={r.status === "draft" ? offerEditHref(r.id) : offerHref(r.id)} className="pa-row">
                  <AdminAvatar name={r.applicant.name} photoUrl={r.applicant.photoUrl} placementId={r.applicant.id} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="pa-nm block">{r.applicant.name}</span>
                    <span className="pa-sub block">{r.role} · {nextLine(r)}</span>
                  </span>
                  {r.needsAttention ? <span className="size-2 flex-none rounded-full bg-[#b4233c]" aria-label="Needs your attention" /> : null}
                  <span className={`pa-chip ${TONE[r.status]} flex-none`}><span className="pa-dot" aria-hidden="true" />{SHORT[r.status] ?? STATUS_LABEL[r.status]}</span>
                </Link>
              ))}
            </div>
            {limit < page.total ? <button type="button" className="pa-gbtn self-center" onClick={() => setLimit((n) => n + STEP)}>Show more</button> : null}
          </>
        )}
      {page?.canCreate ? <Link href={NEW_OFFER_HREF} className="pa-gbtn self-start">{PLUS}New offer</Link> : null}

      <PaSheet title="Filters" open={filters} onClose={() => setFilters(false)} foot={<button type="button" className="pa-pbtn w-full" onClick={() => setFilters(false)}>Show results</button>}>
        <p className="pa-cap">Client</p>
        <PaSheetRow title="All clients" selected={!query.clientId} onClick={() => set({ client: undefined })} />
        {(page?.facets.clients ?? []).map((c) => <PaSheetRow key={c.id} title={c.name} selected={query.clientId === c.id} onClick={() => set({ client: c.id })} />)}
        <p className="pa-cap">Job</p>
        <PaSheetRow title="All jobs" selected={!query.vacancyId} onClick={() => set({ vacancy: undefined })} />
        {(page?.facets.vacancies ?? []).map((v) => <PaSheetRow key={v.id} title={v.name} selected={query.vacancyId === v.id} onClick={() => set({ vacancy: v.id })} />)}
      </PaSheet>
    </div>
  );
}
