"use client";

/**
 * Stage 3 phone Client review list (sheet PA_ClientReviews): search + Filters drawer (client, job), status pills with
 * counts, one card of rows (photo, name, "job · sent to client", status chip). Same hook and URL params as desktop.
 */
import Link from "next/link";
import { useRef, useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { useUrlParams } from "@/components/admin/applicants/url";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import "@/components/admin/phone/pa.css";
import { useClientReviews } from "@/lib/admin/client-review/hooks";
import type { ClientReviewQuery, ClientReviewRow, ReviewTab } from "@/lib/admin/client-review/types";

const STEP = 30;
const TABS: ReviewTab[] = ["all", "ready", "awaiting", "feedback", "closed"];
const LABEL: Record<ReviewTab, string> = { all: "All", ready: "Ready to send", awaiting: "Waiting", feedback: "Answered", closed: "Closed" };
const isTab = (v: string): v is ReviewTab => (TABS as string[]).includes(v);

/** Chip wording and tone (pa-chip ok / wn / in / ro / mu). */
export function chip(r: Pick<ClientReviewRow, "status" | "decision">): [string, string] {
  if (r.status === "ready") return ["Ready to send", "wn"];
  if (r.status === "withdrawn") return ["Withdrawn", "mu"];
  if (r.status === "returned") return ["Returned", "mu"];
  if (r.decision === "awaiting") return ["Waiting", "wn"];
  if (r.decision === "interested") return ["Interested", "ok"];
  if (r.decision === "not-suitable") return ["Not suitable", "ro"];
  return ["Wants interview", "in"];
}
const where = (r: ClientReviewRow) => (r.status === "ready" ? r.client : `sent to ${r.client}`);

function Box({ children }: { children: React.ReactNode }) {
  return <div className="pa-card"><p className="pa-empty">{children}</p></div>;
}

export function PhoneClientReviews() {
  const url = useUrlParams();
  const rawTab = url.get("tab");
  const query: ClientReviewQuery = { search: url.get("q"), tab: isTab(rawTab) ? rawTab : "all", clientId: url.get("client"), vacancyId: url.get("vacancy"), limit: 500 };
  const live = useClientReviews(query);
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
          <input type="search" aria-label="Search client review" placeholder="Search name or job" value={text} onChange={(e) => onSearch(e.target.value)} />
        </label>
        <button type="button" className="pa-gbtn flex-none" onClick={() => setFilters(true)} style={narrowed ? { borderColor: "var(--admin-primary)", color: "var(--admin-primary)" } : undefined}>{narrowed ? `Filters · ${narrowed}` : "Filters"}</button>
      </div>
      <div role="group" aria-label="Status" className="pa-pills">
        {TABS.filter((t) => t === "all" || t === query.tab || (page?.tabCounts[t] ?? 0) > 0).map((t) => (
          <button key={t} type="button" className="pa-pill" aria-pressed={query.tab === t} onClick={() => set({ tab: t === "all" ? undefined : t })}>{LABEL[t]}{page ? ` ${page.tabCounts[t]}` : ""}</button>
        ))}
      </div>
      {live.status === "restricted" ? <Box>Your role cannot open Client review.</Box>
        : live.status === "error" && !page ? <div className="pa-card"><p className="pa-empty">Client review could not load. Check your connection and try again.</p><div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={live.retry}>Try again</button></div></div>
        : !page ? <div className="pa-card" role="status" aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="pa-row"><span className="ap-shimmer size-10 rounded-full" /><span className="flex-1"><span className="ap-shimmer block h-3.5 w-2/5 rounded" /><span className="ap-shimmer mt-2 block h-3 w-3/5 rounded" /></span></div>)}</div>
        : page.workspaceEmpty ? <div className="pa-card"><p className="pa-empty">Nothing has gone to a client yet. Shortlisted candidates the client needs to see show here, ready to send.</p><div className="px-3.5 pb-3.5"><Link href="/admin/recruitment/shortlisting" className="pa-gbtn">Go to Shortlisting</Link></div></div>
        : page.total === 0 ? <Box>{narrowed || query.search ? "Nothing matches. Try another name or clear the filters." : `Nothing in ${LABEL[query.tab].toLowerCase()}.`}</Box>
        : (
          <>
            <div className="pa-card overflow-hidden">
              {page.rows.slice(0, limit).map((r) => {
                const [label, tone] = chip(r);
                return (
                  <Link key={r.id} href={`/admin/recruitment/applicants/${r.id.startsWith("app:") ? r.id.slice(4) : r.applicantId}?tab=client-review`} className="pa-row">
                    <AdminAvatar name={r.candidateName} photoUrl={r.photoUrl} placementId={r.applicantId} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="pa-nm block">{r.candidateName}</span>
                      <span className="pa-sub block">{r.vacancy} · {where(r)}</span>
                    </span>
                    {r.overdue ? <span className="size-2 flex-none rounded-full bg-[#b4233c]" aria-label="Overdue" /> : null}
                    <span className={`pa-chip ${tone} flex-none`}><span className="pa-dot" aria-hidden="true" />{label}</span>
                  </Link>
                );
              })}
            </div>
            {limit < page.rows.length ? <button type="button" className="pa-gbtn self-center" onClick={() => setLimit((n) => n + STEP)}>Show more</button> : null}
          </>
        )}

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
