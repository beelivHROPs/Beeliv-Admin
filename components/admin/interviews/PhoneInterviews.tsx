"use client";

/**
 * Stage 3 phone Interviews, from the design sheet (PA_Interviews): segment Today / This week / Past, one card of rows
 * (photo, name, role · time · method, one status chip), "Schedule interview" under the list. A row opens the
 * interview. Desktop parity sits behind Filters (status, stage, job, interviewer, sort). Same hooks and dialogs as desktop.
 */
import Link from "next/link";
import { useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import "@/components/admin/phone/pa.css";
import { useInterviews } from "@/lib/admin/interviews/hooks";
import { INTERVIEW_SORTS, METHOD_LABEL, type InterviewRow, type InterviewsPage, type InterviewsQuery, type InterviewTab } from "@/lib/admin/interviews/types";
import { InterviewDialogs, type Intent } from "./InterviewDialogs";
import { NoticeBanner, type Notice } from "./ui";

const STEP = 30;
type When = "today" | "week" | "past" | "any";
const SEG: { key: Exclude<When, "any">; label: string }[] = [{ key: "today", label: "Today" }, { key: "week", label: "This week" }, { key: "past", label: "Past" }];
const TABS: { key: InterviewTab; label: string }[] = [{ key: "all", label: "Any status" }, { key: "to-schedule", label: "To schedule" }, { key: "upcoming", label: "Upcoming" }, { key: "needs-outcome", label: "Needs outcome" }, { key: "completed", label: "Completed" }];

function rangeOf(w: When): InterviewsQuery["range"] {
  if (w === "any") return null;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const day = 86_400_000;
  if (w === "today") return { from: start.toISOString(), to: new Date(start.getTime() + day).toISOString() };
  if (w === "week") return { from: start.toISOString(), to: new Date(start.getTime() + 7 * day).toISOString() };
  return { from: new Date(start.getTime() - 365 * day).toISOString(), to: new Date().toISOString() };
}

export function chipOfInterview(r: Pick<InterviewRow, "status" | "at">): { tone: string; text: string } {
  if (r.status === "to-schedule" || !r.at) return { tone: "wn", text: "To schedule" };
  if (r.status === "completed") return { tone: "ok", text: "Done" };
  if (r.status === "cancelled") return { tone: "mu", text: "Cancelled" };
  return new Date(r.at) < new Date() ? { tone: "wn", text: "Needs outcome" } : { tone: "in", text: "Booked" };
}

const timeText = (iso: string | null, w: When) => {
  if (!iso) return "Not booked";
  const d = new Date(iso);
  const t = d.toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit" }).toLowerCase();
  return w === "today" ? t : `${d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}, ${t}`;
};

export function PhoneInterviews() {
  const sp = useSearchParams();
  const initialTab = ((): InterviewTab => { const v = sp.get("status"); return v === "pending" || v === "upcoming" ? "upcoming" : v === "to-schedule" || v === "needs-outcome" || v === "completed" ? v : "all"; })();
  const [when, setWhen] = useState<When>(initialTab === "all" ? "today" : "any");
  const [tab, setTab] = useState<InterviewTab>(initialTab);
  const [stageId, setStageId] = useState("");
  const [vacancyId, setVacancyId] = useState("");
  const [interviewerId, setInterviewerId] = useState("");
  const [sort, setSort] = useState(INTERVIEW_SORTS.some((o) => o.value === sp.get("sort")) ? (sp.get("sort") as string) : "soonest");
  const [limit, setLimit] = useState(STEP);
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [filters, setFilters] = useState(false);
  const [intent, setIntent] = useState<Intent | null>(() => (sp.get("schedule") === "1" ? { kind: "schedule", row: null } : null));
  const [notice, setNotice] = useState<Notice | null>(null);

  const query: InterviewsQuery = { search, tab, stageId, vacancyId, interviewerId, range: rangeOf(when), sort: when === "past" && sort === "soonest" ? "latest" : sort, page: 1, pageSize: limit };
  if (!INTERVIEW_SORTS.some((o) => o.value === query.sort)) query.sort = sort;
  const live = useInterviews(query);
  const [shown, setShown] = useState<InterviewsPage | null>(null);
  if (live.data && live.data !== shown) setShown(live.data);
  const page = live.data ?? shown;
  const reset = () => setLimit(STEP);
  const onSearch = (v: string) => { setText(v); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => { setSearch(v.trim()); reset(); }, 250); };
  const narrowed = [tab !== "all" ? tab : "", stageId, vacancyId, interviewerId, sort !== "soonest" ? sort : ""].filter(Boolean).length;
  const canManage = page?.canManage !== false;

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <div className="flex gap-2">
        <label className="pa-search">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
          <input type="search" aria-label="Search interviews" placeholder="Search name or role" value={text} onChange={(e) => onSearch(e.target.value)} />
        </label>
        <button type="button" className="pa-gbtn flex-none" onClick={() => setFilters(true)} style={narrowed ? { borderColor: "var(--admin-primary)", color: "var(--admin-primary)" } : undefined}>{narrowed ? `Filters · ${narrowed}` : "Filters"}</button>
      </div>
      <div className="pa-seg" role="group" aria-label="When">
        {SEG.map((s) => <button key={s.key} type="button" aria-pressed={when === s.key} onClick={() => { setWhen(when === s.key ? "any" : s.key); reset(); }}>{s.label}{when === s.key && page ? ` ${page.total}` : ""}</button>)}
      </div>
      <NoticeBanner notice={notice} onClose={() => setNotice(null)} />
      {live.status === "restricted" ? <div className="pa-card"><p className="pa-empty">Your role cannot open Interviews.</p></div>
        : live.status === "error" && !page ? <div className="pa-card"><p className="pa-empty">Interviews could not load. Check your connection and try again.</p><div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={live.retry}>Try again</button></div></div>
        : !page ? <div className="pa-card" role="status" aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="pa-row"><span className="ap-shimmer size-10 rounded-full" /><span className="flex-1"><span className="ap-shimmer block h-3.5 w-2/5 rounded" /><span className="ap-shimmer mt-2 block h-3 w-3/5 rounded" /></span></div>)}</div>
        : page.workspaceEmpty ? <div className="pa-card"><p className="pa-empty">No interviews yet. When a shortlisted applicant reaches an interview, it shows here to book and score.</p></div>
        : page.total === 0 ? <div className="pa-card"><p className="pa-empty">{when === "today" ? "No interviews today." : when === "week" ? "Nothing booked this week." : when === "past" ? "No past interviews." : "Nothing matches. Try another name or clear the filters."}</p></div>
        : (
          <>
            <div className="pa-card overflow-hidden">
              {page.rows.map((r) => {
                const c = chipOfInterview(r);
                return (
                  <Link key={r.id} href={`/admin/recruitment/interviews/${r.id}`} className="pa-row">
                    <AdminAvatar name={r.candidateName} placementId={r.applicantId} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="pa-nm block">{r.candidateName}</span>
                      <span className="pa-sub block">{r.vacancy} · {timeText(r.at, when)}{r.method ? ` · ${METHOD_LABEL[r.method]}` : ""}</span>
                    </span>
                    <span className={`pa-chip ${c.tone} flex-none`}><span className="pa-dot" aria-hidden="true" />{c.text}</span>
                  </Link>
                );
              })}
            </div>
            {page.rows.length < page.total ? <div className="pa-more"><button type="button" className="pa-gbtn" onClick={() => setLimit((n) => n + STEP)}>Show more</button></div> : null}
          </>
        )}
      {page && canManage && page.schedulable.length > 0 ? (
        <button type="button" className="pa-gbtn self-start" onClick={() => setIntent({ kind: "schedule", row: null })}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          Schedule interview
        </button>
      ) : null}

      <PaSheet title="Filters" open={filters} onClose={() => setFilters(false)} foot={<button type="button" className="pa-pbtn" onClick={() => setFilters(false)}>{page ? `Show ${page.total} ${page.total === 1 ? "interview" : "interviews"}` : "Done"}</button>}>
        <p className="pa-cap mt-1">Status</p>
        {TABS.map((t) => <PaSheetRow key={t.key} title={`${t.label}${page && t.key !== "all" ? ` · ${page.tabCounts[t.key]}` : ""}`} selected={tab === t.key} onClick={() => { setTab(t.key); if (t.key === "to-schedule") setWhen("any"); reset(); }} />)}
        {page && page.facets.stages.length > 1 ? (<><p className="pa-cap mt-4">Stage</p><PaSheetRow title="All stages" selected={!stageId} onClick={() => { setStageId(""); reset(); }} />{page.facets.stages.map((s) => <PaSheetRow key={s.id} title={s.name} selected={stageId === s.id} onClick={() => { setStageId(s.id); reset(); }} />)}</>) : null}
        {page && page.facets.vacancies.length > 1 ? (<><p className="pa-cap mt-4">Job</p><PaSheetRow title="All jobs" selected={!vacancyId} onClick={() => { setVacancyId(""); reset(); }} />{page.facets.vacancies.map((v) => <PaSheetRow key={v.id} title={v.name} selected={vacancyId === v.id} onClick={() => { setVacancyId(v.id); reset(); }} />)}</>) : null}
        {page && page.facets.interviewers.length > 1 ? (<><p className="pa-cap mt-4">Interviewer</p><PaSheetRow title="Anyone" selected={!interviewerId} onClick={() => { setInterviewerId(""); reset(); }} />{page.facets.interviewers.map((p) => <PaSheetRow key={p.id} title={p.name} selected={interviewerId === p.id} onClick={() => { setInterviewerId(p.id); reset(); }} />)}</>) : null}
        <p className="pa-cap mt-4">Sort</p>
        {INTERVIEW_SORTS.map((o) => <PaSheetRow key={o.value} title={o.label} selected={sort === o.value} onClick={() => { setSort(o.value); reset(); }} />)}
      </PaSheet>

      {intent && page ? (
        <InterviewDialogs
          key={`${intent.kind}-${intent.row?.id ?? "new"}`}
          intent={intent}
          interviewers={page.facets.interviewers}
          schedulable={page.schedulable}
          onClose={() => setIntent(null)}
          onSaved={(_d, t, sound) => { setIntent(null); setNotice({ kind: "ok", text: t, sound }); live.retry(); }}
          onFailed={(t) => { setIntent(null); setNotice({ kind: "error", text: t }); }}
        />
      ) : null}
    </div>
  );
}
