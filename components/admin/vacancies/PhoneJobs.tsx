"use client";

/**
 * Stage 3 phone Jobs list, translated from the design sheet (project/PA_Jobs.dc.html). Same real data and the same
 * URL filters as the desktop board (useVacancies + useUrlParams), so switching width keeps the view.
 *   search ............... the sheet's search field (same 250 ms pause), plus a Filters button (lead: the sheet has none,
 *                          the old filter block was too bulky)
 *   Open / Drafts / Closed  the sheet's segmented control with counts; Waiting approval, Paused and All are in Filters
 *   list ................. the lead's liked job photo card (JobGrid), kept instead of the sheet's plain rows
 *   New job / Shortlisting / Settings  the sheet's outline buttons under the list (each only when allowed)
 *   Filters sheet ........ Show, Client, Department, Recruiter, Location, Sort: tap to choose, "Show N jobs" closes
 *   show more / empty / error / restricted ... kept
 */
import Link from "next/link";
import { useRef, useState } from "react";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import "@/components/admin/phone/pa.css";
import { useBatch } from "@/components/admin/listKit";
import { useUrlParams } from "@/components/admin/applicants/url";
import { NEW_VACANCY_HREF } from "@/lib/admin/links";
import { useVacancies } from "@/lib/admin/vacancies/hooks";
import { VACANCY_SORTS, type VacanciesPage, type VacancyQuery, type VacancyStatus, type VacancyTab } from "@/lib/admin/vacancies/types";
import { QUICK_LABEL, STATUS_ORDER, TAB_ORDER } from "./meta";
import { JobGrid } from "./JobGrid";

const SEG: { key: VacancyTab; label: string }[] = [
  { key: "open", label: "Open" },
  { key: "draft", label: "Drafts" },
  { key: "ended", label: "Closed" },
];
const isStatus = (v: string): v is VacancyStatus => (STATUS_ORDER as string[]).includes(v);
const isTab = (v: string): v is VacancyTab => (TAB_ORDER as string[]).includes(v);
const SETTINGS_LINK = process.env.NEXT_PUBLIC_VACANCIES_BACKEND_ENABLED === "true";

const Ic = ({ d, s = 18 }: { d: React.ReactNode; s?: number }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;

export function PhoneJobs() {
  const url = useUrlParams();
  const rawTab = url.get("tab");
  const rawStatus = url.get("status");
  const rawState = url.get("state");
  // Phone opens on Open, like the sheet (desktop opens on All). ?status=published (Home's "Open jobs") also means Open.
  const tab: VacancyTab = isTab(rawTab) ? rawTab : "open";
  const sort = VACANCY_SORTS.some((o) => o.value === url.get("sort")) ? url.get("sort") : "newest";
  const loc = url.get("loc");
  const batch = useBatch([url.get("q"), tab, rawStatus, rawState, url.get("dept"), url.get("client"), url.get("recruiter"), sort].join("|"));
  const query: VacancyQuery = {
    search: url.get("q"),
    tab,
    status: isStatus(rawState) ? rawState : isStatus(rawStatus) && rawStatus !== "published" ? rawStatus : "",
    department: url.get("dept"),
    clientId: url.get("client"),
    recruiterId: url.get("recruiter"),
    sort,
    page: 1,
    pageSize: batch.limit,
  };
  const live = useVacancies(query);
  const [shown, setShown] = useState<VacanciesPage | null>(null);
  if (live.data && live.data !== shown) setShown(live.data);
  const page = live.data ?? shown;

  const [text, setText] = useState(query.search);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSearch = (v: string) => {
    setText(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => url.set({ q: v.trim() || undefined }), 250);
  };
  const [filters, setFilters] = useState(false);
  const setTab = (t: VacancyTab) => url.set({ tab: t === "open" ? undefined : t, status: undefined, state: undefined });
  const pick = (key: string, v: string) => url.set({ [key]: v || undefined });
  const clearAll = () => {
    setText("");
    url.set({ q: undefined, tab: undefined, status: undefined, state: undefined, dept: undefined, client: undefined, recruiter: undefined, loc: undefined, sort: undefined });
  };

  // How many choices in the Filters sheet differ from the plain view (Open, newest, nothing narrowed).
  const extraTab = !SEG.some((s) => s.key === tab);
  const narrowed = [query.department, query.clientId, query.recruiterId, loc, sort !== "newest" ? sort : "", extraTab ? tab : ""].filter(Boolean).length;
  const rows = page ? (loc ? page.rows.filter((r) => r.location.trim() === loc) : page.rows) : [];
  const total = page ? (loc ? rows.length : page.total) : 0;
  const locations = page ? [...new Set([...page.rows.map((r) => r.location.trim()).filter(Boolean), ...(loc ? [loc] : [])])].sort((a, b) => a.localeCompare(b)) : [];
  const counts = page?.tabCounts;
  const segLabel = (k: VacancyTab, l: string) => (counts && counts[k] ? `${l} ${counts[k]}` : l);
  const refreshing = live.status === "loading" && !!page;

  return (
    <div className="pa pa-body ad-jobs" style={{ gap: 12 }}>
      {/* ad-jobs: the job card's own colours (fill, champagne ring) live on that class. */}
      <div className="flex gap-2">
        <label className="pa-search">
          <Ic d={<><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></>} />
          <span className="sr-only">Search jobs</span>
          <input type="search" value={text} maxLength={100} onChange={(e) => onSearch(e.target.value)} placeholder="Search jobs" autoComplete="off" />
          {text ? <button type="button" aria-label="Clear search" onClick={() => onSearch("")} className="flex size-8 items-center justify-center"><Ic d={<path d="M6 6l12 12M18 6L6 18" />} /></button> : null}
        </label>
        <button type="button" className="pa-gbtn flex-none" style={{ height: 48, borderRadius: 24, padding: "0 14px", ...(narrowed ? { borderColor: "var(--admin-primary)", color: "var(--admin-primary)" } : {}) }} onClick={() => setFilters(true)} aria-label={narrowed ? `Filters, ${narrowed} on` : "Filters"}>
          <Ic d={<path d="M4 6h16M7 12h10M10 18h4" />} />
          {narrowed ? `Filters · ${narrowed}` : "Filters"}
        </button>
      </div>
      <div className="pa-seg" role="group" aria-label="Show jobs">
        {SEG.map((s) => (
          <button key={s.key} type="button" aria-pressed={tab === s.key} onClick={() => setTab(s.key)}>
            {segLabel(s.key, s.label)}
          </button>
        ))}
      </div>

      {live.status === "error" ? (
        <div className="pa-card">
          <p className="pa-empty">We could not load the jobs. Check your connection and try again.</p>
          <div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={live.retry}>Try again</button></div>
        </div>
      ) : live.status === "restricted" ? (
        <div className="pa-card"><p className="pa-empty">Your role cannot open Jobs. If you think this is a mistake, contact a Beeliv administrator.</p></div>
      ) : !page ? (
        <div className="grid gap-3" role="status" aria-label="Loading jobs">{[0, 1].map((i) => <div key={i} className="ap-shimmer h-[260px] rounded-[22px]" />)}</div>
      ) : page.workspaceEmpty ? (
        <div className="pa-card"><p className="pa-empty">No jobs yet. Create a job to start receiving applications. Drafts stay private until they are published.</p></div>
      ) : rows.length === 0 ? (
        <div className="pa-card">
          <p className="pa-empty">{query.search ? `No jobs match "${query.search}".` : "No jobs in this view."}</p>
          {query.search || narrowed ? <div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={clearAll}>Clear search and filters</button></div> : null}
        </div>
      ) : (
        <div className={`transition-opacity ${refreshing ? "opacity-60" : ""}`} aria-busy={refreshing}>
          <JobGrid rows={rows} />
        </div>
      )}
      {page && !loc && page.rows.length < page.total ? <div className="pa-more"><button type="button" className="pa-gbtn" onClick={batch.more}>Show more</button></div> : null}

      {page ? (
        <div className="flex flex-wrap gap-2.5">
          {page.capabilities.canCreate ? <Link href={NEW_VACANCY_HREF} className="pa-gbtn"><Ic d={<path d="M12 5v14M5 12h14" />} />New job</Link> : null}
          <Link href="/admin/recruitment/shortlisting" className="pa-gbtn">Shortlisting</Link>
          {SETTINGS_LINK && page.capabilities.canEdit ? <Link href="/admin/recruitment/vacancies/settings" className="pa-gbtn">Settings</Link> : null}
        </div>
      ) : null}

      <PaSheet title="Filters" open={filters} onClose={() => setFilters(false)}>
        <p className="pa-cap" style={{ margin: "4px 0 2px" }}>Show</p>
        {TAB_ORDER.map((t) => (
          <PaSheetRow key={t} title={QUICK_LABEL[t]} sub={counts ? `${counts[t]} ${counts[t] === 1 ? "job" : "jobs"}` : undefined} selected={tab === t} onClick={() => setTab(t)} />
        ))}
        {page && page.facets.clients.length > 0 ? (
          <>
            <p className="pa-cap" style={{ margin: "14px 0 2px" }}>Client</p>
            <PaSheetRow title="All clients" selected={!query.clientId} onClick={() => pick("client", "")} />
            {page.facets.clients.map((c) => <PaSheetRow key={c.id} title={c.name} selected={query.clientId === c.id} onClick={() => pick("client", c.id)} />)}
          </>
        ) : null}
        {page && page.facets.departments.length > 0 ? (
          <>
            <p className="pa-cap" style={{ margin: "14px 0 2px" }}>Department</p>
            <PaSheetRow title="All departments" selected={!query.department} onClick={() => pick("dept", "")} />
            {page.facets.departments.map((d) => <PaSheetRow key={d} title={d} selected={query.department === d} onClick={() => pick("dept", d)} />)}
          </>
        ) : null}
        {page && page.facets.recruiters.length > 0 ? (
          <>
            <p className="pa-cap" style={{ margin: "14px 0 2px" }}>Recruiter</p>
            <PaSheetRow title="All recruiters" selected={!query.recruiterId} onClick={() => pick("recruiter", "")} />
            {page.facets.recruiters.map((r) => <PaSheetRow key={r.id} title={r.name} selected={query.recruiterId === r.id} onClick={() => pick("recruiter", r.id)} />)}
            <PaSheetRow title="Unassigned" selected={query.recruiterId === "none"} onClick={() => pick("recruiter", "none")} />
          </>
        ) : null}
        {locations.length > 0 ? (
          <>
            <p className="pa-cap" style={{ margin: "14px 0 2px" }}>Location</p>
            <PaSheetRow title="All locations" selected={!loc} onClick={() => pick("loc", "")} />
            {locations.map((l) => <PaSheetRow key={l} title={l} selected={loc === l} onClick={() => pick("loc", l)} />)}
          </>
        ) : null}
        <p className="pa-cap" style={{ margin: "14px 0 2px" }}>Sort</p>
        {VACANCY_SORTS.map((o) => <PaSheetRow key={o.value} title={o.label} selected={sort === o.value} onClick={() => url.set({ sort: o.value === "newest" ? undefined : o.value })} />)}
        <div className="sticky bottom-0 mt-3 flex flex-col gap-2 bg-inherit pt-2 pb-1">
          <button type="button" className="pa-pbtn" onClick={() => setFilters(false)}>{page ? `Show ${total} ${total === 1 ? "job" : "jobs"}` : "Show jobs"}</button>
          {narrowed ? <button type="button" className="pa-link-btn" onClick={clearAll}>Clear filters</button> : null}
        </div>
      </PaSheet>
    </div>
  );
}
