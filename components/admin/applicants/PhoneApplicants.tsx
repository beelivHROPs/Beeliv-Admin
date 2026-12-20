"use client";

/**
 * Stage 3 phone Applicants, translated from the design sheet (project/PA_Applicants.dc.html):
 *   search + Filters, stage pills with counts (All / New / Shortlisted / Interview / ...), ONE card of rows:
 *   photo, name, role · when, one stage chip. A row opens the applicant.
 * Same service and URL params as desktop (useApplicantsList, ?q ?stage ?vacancy ?client ?recruiter ?sort), so links
 * from Home / Jobs land on the same view. Filters sheet = Job, Client, Recruiter, Sort (desktop parity).
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import "@/components/admin/phone/pa.css";
import { applicantHref } from "@/lib/admin/links";
import { resolveStageParam, STAGE_TABS } from "@/lib/admin/applicants/filters";
import { useApplicantsList } from "@/lib/admin/applicants/hooks";
import { APPLICANT_SORTS, type ApplicantRow, type ApplicantsPage, type ApplicantsQuery } from "@/lib/admin/applicants/types";
import { timeAgo } from "@/lib/client/format";
import { useUrlParams } from "./url";

const STEP = 30;
const STAGE_CHIP = ["New", "Review", "Interview", "Documents", "Verification", "Approval", "Onboarding", "Placed"];

export function chipOf(r: Pick<ApplicantRow, "stage" | "status" | "shortlisted">): { tone: string; text: string } {
  if (r.status === "hold") return { tone: "wn", text: "On hold" };
  if (r.status === "rejected") return { tone: "ro", text: "Declined" };
  if (r.status === "talent-pool") return { tone: "mu", text: "Talent pool" };
  if (r.stage === 1 && r.shortlisted) return { tone: "ok", text: "Shortlisted" };
  if (r.stage >= 6) return { tone: "ok", text: STAGE_CHIP[r.stage] };
  return { tone: "in", text: STAGE_CHIP[r.stage] ?? "In progress" };
}

export function PhoneApplicants() {
  const url = useUrlParams();
  const resolved = resolveStageParam(url.get("stage"));
  const sort = APPLICANT_SORTS.some((o) => o.value === url.get("sort")) ? url.get("sort") : "newest";
  const [limit, setLimit] = useState(STEP);
  const [text, setText] = useState(url.get("q"));
  const [tick, setTick] = useState(0); // url.set uses replaceState (no re-render), so bump after each change
  const set = (p: Record<string, string | undefined>) => { url.set(p); setLimit(STEP); setTick((t) => t + 1); };
  useEffect(() => { const t = setTimeout(() => { if (text !== url.get("q")) set({ q: text || undefined }); }, 250); return () => clearTimeout(t); });
  const query: ApplicantsQuery = { search: url.get("q"), tab: resolved.tab, stage: url.get("at") || resolved.stage, vacancyId: url.get("vacancy"), clientId: url.get("client"), recruiterId: url.get("recruiter"), sort, page: 1, pageSize: limit };
  void tick;
  const live = useApplicantsList(query);
  const [shown, setShown] = useState<ApplicantsPage | null>(null);
  if (live.data && live.data !== shown) setShown(live.data);
  const page = live.data ?? shown;
  const [filters, setFilters] = useState(false);
  const narrowed = [query.vacancyId, query.clientId, query.recruiterId, sort !== "newest" ? sort : ""].filter(Boolean).length;
  const f = page?.facets;

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <div className="flex gap-2">
        <label className="pa-search">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
          <input type="search" aria-label="Search name or role" placeholder="Search name or role" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <button type="button" className="pa-gbtn flex-none" onClick={() => setFilters(true)} style={narrowed ? { borderColor: "var(--admin-primary)", color: "var(--admin-primary)" } : undefined}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>
          {narrowed ? `Filters · ${narrowed}` : "Filters"}
        </button>
      </div>
      <div role="group" aria-label="Stage" className="pa-pills">
        {STAGE_TABS.map((t) => (
          <button key={t.key} type="button" className="pa-pill" aria-pressed={query.tab === t.key && !url.get("at")} onClick={() => set({ stage: t.key === "all" ? undefined : t.key, at: undefined })}>
            {t.label}{page ? ` ${page.tabCounts[t.key]}` : ""}
          </button>
        ))}
      </div>

      {live.status === "restricted" ? <div className="pa-card"><p className="pa-empty">Your role cannot open Applicants.</p></div>
        : live.status === "error" && !page ? <div className="pa-card"><p className="pa-empty">Applicants could not load. Check your connection and try again.</p><div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={live.retry}>Try again</button></div></div>
        : !page ? <div className="pa-card" role="status" aria-label="Loading">{[0, 1, 2, 3].map((i) => <div key={i} className="pa-row"><span className="ap-shimmer size-10 rounded-full" /><span className="flex-1"><span className="ap-shimmer block h-3.5 w-2/5 rounded" /><span className="ap-shimmer mt-2 block h-3 w-3/5 rounded" /></span></div>)}</div>
        : page.rows.length === 0 ? <div className="pa-card"><p className="pa-empty">{page.workspaceEmpty ? "No applicants yet. They show here when people apply to your jobs." : "Nobody matches. Try another stage or clear the filters."}</p></div>
        : (
          <>
            <div className="pa-card overflow-hidden">
              {page.rows.map((r) => {
                const c = chipOf(r);
                return (
                  <Link key={r.id} href={applicantHref(r.id)} className="pa-row">
                    <AdminAvatar name={r.name} placementId={r.id} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="pa-nm flex items-center gap-1.5">{r.name}{r.needsAttention ? <span aria-label="Needs attention" className="size-2 flex-none rounded-full bg-[#b4233c]" /> : null}</span>
                      <span className="pa-sub">{r.vacancy} · {r.nextAction ?? timeAgo(r.appliedAt)}</span>
                    </span>
                    <span className={`pa-chip ${c.tone}`}><span className="pa-dot" aria-hidden="true" />{c.text}</span>
                  </Link>
                );
              })}
            </div>
            {page.rows.length < page.total ? <div className="pa-more"><button type="button" className="pa-gbtn" onClick={() => setLimit((l) => l + STEP)}>Show more</button></div> : null}
          </>
        )}

      <PaSheet title="Filters" open={filters} onClose={() => setFilters(false)} foot={<button type="button" className="pa-pbtn" onClick={() => setFilters(false)}>{page ? `Show ${page.total} ${page.total === 1 ? "applicant" : "applicants"}` : "Done"}</button>}>
        {f && f.vacancies.length > 1 ? (<><p className="pa-cap mt-1">Job</p><PaSheetRow title="All jobs" selected={!query.vacancyId} onClick={() => set({ vacancy: undefined })} />{f.vacancies.map((v) => <PaSheetRow key={v.id} title={v.name} selected={query.vacancyId === v.id} onClick={() => set({ vacancy: v.id })} />)}</>) : null}
        {f && f.clients.length > 1 ? (<><p className="pa-cap mt-4">Client</p><PaSheetRow title="All clients" selected={!query.clientId} onClick={() => set({ client: undefined })} />{f.clients.map((c) => <PaSheetRow key={c.id} title={c.name} selected={query.clientId === c.id} onClick={() => set({ client: c.id })} />)}</>) : null}
        {f && f.recruiters.length > 1 ? (<><p className="pa-cap mt-4">Recruiter</p><PaSheetRow title="Anyone" selected={!query.recruiterId} onClick={() => set({ recruiter: undefined })} />{f.recruiters.map((p) => <PaSheetRow key={p.id} title={p.name} selected={query.recruiterId === p.id} onClick={() => set({ recruiter: p.id })} />)}</>) : null}
        <p className="pa-cap mt-4">Sort</p>
        {APPLICANT_SORTS.map((o) => <PaSheetRow key={o.value} title={o.label} selected={sort === o.value} onClick={() => set({ sort: o.value === "newest" ? undefined : o.value })} />)}
      </PaSheet>
    </div>
  );
}
