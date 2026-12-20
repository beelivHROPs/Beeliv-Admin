"use client";

/**
 * Interviews (HR, spec 6.4 / 14): list (default) and a calendar-style week
 * view. Stages are DATA from the adapter (configurable), never hard-coded
 * columns. Scores and recommendations are shown beside, never instead of, the
 * human outcome. HR schedules and records; it does not approve selection.
 * Reused: PageHeading, FilterTabs, Client FilterSelect/SearchField/StatusChip,
 * RowMenu, Initials, AttentionBadge, EmptyState, ErrorPanel, RelativeTime.
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Calendar, ChevronRight, FileText, Menu, Plus, Search, X } from "@/components/applicant/icons";
import { EmptyState, PageHeading } from "@/components/applicant/primitives";
import { ScopeGate, ScopeNote } from "@/components/admin/ScopeNote";
import { BODY_ROW, CARD_ITEM, CARD_LIST, EMPTY_CARD, TABLE_CARD, useBatch, ListCard, ListToolbar } from "@/components/admin/listKit";
import { ShowMore } from "@/components/admin/ShowMore";
import { formatDateTime } from "@/lib/admin/sort";
import { RowMenu, type RowMenuItem } from "@/components/admin/overview/RowMenu";
import { Initials } from "@/components/admin/overview/Sections";
import { ErrorPanel } from "@/components/staff/ErrorPanel";
import { applicantHref } from "@/lib/admin/links";
import { interviewsLive, useInterviews } from "@/lib/admin/interviews/hooks";
import { INTERVIEW_SORTS, METHOD_LABEL, type InterviewRow, type InterviewsPage, type InterviewsQuery, type InterviewTab } from "@/lib/admin/interviews/types";
import { InterviewDialogs, type Intent } from "./InterviewDialogs";
import { addDays, InterviewWeek, mondayOf, weekRange } from "./InterviewWeek";
import { InterviewStatusChip, ListSkeleton, NoticeBanner, RecommendationChip, RestrictedPanel, type Notice } from "./ui";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { PhoneInterviews } from "./PhoneInterviews";

const ANY = "__any";
type Filters = Omit<InterviewsQuery, "pageSize">;
const BASE: Filters = { search: "", tab: "all", stageId: "", vacancyId: "", interviewerId: "", range: null, sort: "soonest", page: 1 };

/** Overview drill-through uses ?status=pending. Which tab "pending" means needs Beeliv confirmation: the fixture uses Upcoming. */
function tabFromParam(v: string | null): InterviewTab {
  if (v === "pending" || v === "upcoming") return "upcoming";
  if (v === "to-schedule" || v === "needs-outcome" || v === "completed") return v;
  return "all";
}

export function InterviewsList() {
  const phone = useIsPhone();
  if (phone === null) return null;
  return phone ? <PhoneInterviews /> : <DesktopInterviews />;
}

function DesktopInterviews() {
  const sp = useSearchParams();
  const [view, setView] = useState<"list" | "week">("list");
  const [weekStart, setWeekStart] = useState(() => mondayOf(new Date()));
  const [filters, setFilters] = useState<Filters>(() => ({ ...BASE, tab: tabFromParam(sp.get("status")), sort: INTERVIEW_SORTS.some((o) => o.value === sp.get("sort")) ? (sp.get("sort") as string) : "soonest" }));
  const batch = useBatch(JSON.stringify(filters));
  const query: InterviewsQuery = view === "week" ? { ...filters, tab: "all", range: weekRange(weekStart), page: 1, pageSize: 200 } : { ...filters, pageSize: batch.limit };
  const live = useInterviews(query);
  const [shown, setShown] = useState<InterviewsPage | null>(null);
  if (live.data && live.data !== shown) setShown(live.data);
  const page = live.data ?? shown;

  const [searchText, setSearchText] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Arriving from the Calendar's "Schedule interview" button (?schedule=1) opens the pop-up straight away.
  const [intent, setIntent] = useState<Intent | null>(() => (sp.get("schedule") === "1" ? { kind: "schedule", row: null } : null));
  useEffect(() => {
    const next = new URLSearchParams(window.location.search);
    if (next.get("schedule") !== "1") return;
    next.delete("schedule");
    const qs = next.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
  }, []);
  const [notice, setNotice] = useState<Notice | null>(null);

  const patch = (p: Partial<Filters>) => setFilters((q) => ({ ...q, ...p, page: 1 }));
  const onSearch = (v: string) => {
    setSearchText(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => patch({ search: v.trim() }), 250);
  };
  const clearAll = () => {
    setSearchText("");
    setFilters((q) => ({ ...BASE, sort: q.sort }));
  };
  const setSort = (v: string) => {
    patch({ sort: v });
    const next = new URLSearchParams(window.location.search);
    if (v === "soonest") next.delete("sort");
    else next.set("sort", v);
    const qs = next.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
  };
  const anyFilter = !!(filters.search || filters.stageId || filters.vacancyId || filters.interviewerId);

  if (live.status === "restricted") return <RestrictedPanel title="Interviews" what="Interviews" />;
  if (live.status === "error") {
    return (
      <>
        <PageHeading title="Interviews" />
        <ErrorPanel title="We could not load interviews" retry={live.retry} />
      </>
    );
  }
  if (!page) return <ListSkeleton title="Interviews" />;

  if (page.workspaceEmpty) {
    return (
      <>
        <PageHeading title="Interviews" />
        <ScopeNote />
        <ScopeGate>
        <div className={EMPTY_CARD}>
          <EmptyState
            icon={Calendar}
            title="No interviews yet"
            description="When a shortlisted applicant reaches an interview stage, it shows here to schedule and score."
            action={
              <Link href={interviewsLive() ? "/admin/recruitment/applicants" : "/admin/recruitment/shortlisting"} className="ap-btn ap-btn-s ap-btn-sm">
                {interviewsLive() ? "Go to Applicants" : "Go to Shortlisting"}
              </Link>
            }
          />
        </div>
        </ScopeGate>
      </>
    );
  }

  const refreshing = live.status === "loading";
  const interviewers = page.facets.interviewers;
  // Live: the server says whether this account may change interviews (canManage); a cancelled interview is not
  // rescheduled there (the applicant goes back to "To schedule" and gets a new booking).
  const liveMode = interviewsLive();
  const canManage = page.canManage !== false;
  const menuFor = (r: InterviewRow) => {
    const items: RowMenuItem[] = [{ label: "View interview", href: `/admin/recruitment/interviews/${r.id}` }, { label: "View applicant", href: applicantHref(r.applicantId) }];
    if (canManage && r.status === "to-schedule") items.push({ label: "Schedule", onSelect: () => setIntent({ kind: "schedule", row: r }) });
    if (canManage && (r.status === "scheduled" || (!liveMode && r.status === "cancelled"))) items.push({ label: "Reschedule", onSelect: () => setIntent({ kind: "reschedule", row: r }) });
    if (canManage && r.status === "scheduled") items.push({ label: "Cancel interview", tone: "danger", onSelect: () => setIntent({ kind: "cancel", row: r }) });
    return <RowMenu label={`Actions for ${r.candidateName}, ${r.stageName}`} items={items} />;
  };

  return (
    <div>
      <PageHeading
        title="Interviews"
        right={
          <div className="flex items-center gap-2.5">
          <button type="button" onClick={() => setView(view === "list" ? "week" : "list")} aria-pressed={view === "week"} className="ap-btn ap-btn-s h-11 max-[767px]:hidden">
            {view === "list" ? <><Calendar className="size-4" aria-hidden="true" /> Calendar</> : <><Menu className="size-4" aria-hidden="true" /> List</>}
          </button>
          {page.canManage === false ? null : <button type="button" onClick={() => setIntent({ kind: "schedule", row: null })} disabled={page.schedulable.length === 0} title={page.schedulable.length === 0 ? "No one is waiting to be scheduled" : undefined} className="ap-btn ap-btn-p h-11 text-white!">
            <Plus className="size-4" aria-hidden="true" /> Schedule interview
          </button>}
          </div>
        }
      />
      <ScopeNote />
      <NoticeBanner notice={notice} onClose={() => setNotice(null)} />

      <ListCard flat title="Interviews" summary={`${page.total} ${page.total === 1 ? "interview" : "interviews"}${anyFilter ? " match your filters" : ""}`}>
        <ListToolbar
          tabsLabel="Filter interviews"
          tabs={
            view === "list"
              ? [
                  { key: "all", label: "All", count: page.tabCounts.all },
                  { key: "to-schedule", label: "To schedule", count: page.tabCounts["to-schedule"] },
                  { key: "upcoming", label: "Upcoming", count: page.tabCounts.upcoming },
                  { key: "needs-outcome", label: "Needs outcome", count: page.tabCounts["needs-outcome"] },
                  { key: "completed", label: "Completed", count: page.tabCounts.completed },
                ]
              : undefined
          }
          tab={filters.tab}
          onTab={(k: InterviewTab) => patch({ tab: k })}
          search={{ value: searchText, onChange: onSearch, label: "Search interviews", placeholder: "Search interviews" }}
          filters={[
            { key: "stage", label: "Stage", value: filters.stageId || ANY, onChange: (v) => patch({ stageId: v === ANY ? "" : v }), options: [{ value: ANY, label: "All stages" }, ...page.facets.stages.map((s) => ({ value: s.id, label: s.name }))] },
            { key: "vacancy", label: "Vacancy", value: filters.vacancyId || ANY, onChange: (v) => patch({ vacancyId: v === ANY ? "" : v }), options: [{ value: ANY, label: "All vacancies" }, ...page.facets.vacancies.map((v) => ({ value: v.id, label: v.name }))] },
            { key: "interviewer", label: "Interviewer", value: filters.interviewerId || ANY, onChange: (v) => patch({ interviewerId: v === ANY ? "" : v }), options: [{ value: ANY, label: "All interviewers" }, ...interviewers.map((p) => ({ value: p.id, label: p.name }))] },
          ]}
          sort={{ value: filters.sort, options: INTERVIEW_SORTS, onChange: setSort }}
        />
      <div className={`@container transition-opacity ${refreshing ? "bv-refreshing" : ""}`} aria-busy={refreshing}>
        {view === "week" ? (
          <InterviewWeek rows={page.rows} weekStart={weekStart} onShift={(n) => setWeekStart((w) => addDays(w, 7 * n))} onToday={() => setWeekStart(mondayOf(new Date()))} />
        ) : page.total === 0 ? (
          <div className="py-6">
            <EmptyState
              icon={Search}
              title={anyFilter ? "No interviews match" : "No interviews in this list"}
              description={anyFilter ? "Nothing matches the search and filters you chose. Try fewer filters." : "Interviews with this status show here."}
              action={
                anyFilter || filters.tab !== "all" ? (
                  <button type="button" onClick={clearAll} className="ap-btn ap-btn-s ap-btn-sm">
                    <X className="size-4" aria-hidden="true" /> Clear search and filters
                  </button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            <Table rows={page.rows} menuFor={menuFor} />
            <Cards rows={page.rows} menuFor={menuFor} />
          </>
        )}
      </div>

      {view === "list" ? <ShowMore shown={page.rows.length} total={page.total} onMore={batch.more} onClear={anyFilter ? clearAll : null} /> : null}
      </ListCard>

      {intent ? (
        <InterviewDialogs
          key={`${intent.kind}-${intent.row?.id ?? "new"}`}
          intent={intent}
          interviewers={interviewers}
          schedulable={page.schedulable}
          onClose={() => setIntent(null)}
          onSaved={(_d, text, sound) => {
            setIntent(null);
            setNotice({ kind: "ok", text, sound });
            live.retry();
          }}
          onFailed={(text) => {
            setIntent(null);
            setNotice({ kind: "error", text });
          }}
        />
      ) : null}
    </div>
  );
}

/* ---------- bits ---------- */

/** Score (guide only) with the recommendation chip beside it. */
function Score({ r }: { r: InterviewRow }) {
  if (r.totalScore === null) return <span className="text-[14px] text-(--ap-muted)">No score yet</span>;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <span className="text-[14px] font-semibold tabular-nums text-(--ap-ink-2)" title="Guide only. The recommendation is the human decision.">
        {r.totalScore}/{r.maxScore}
      </span>
      <RecommendationChip rec={r.recommendation} />
    </div>
  );
}

/** Board grouping (lead 2026-12-08): Today, Needs an outcome, This week, Later, To schedule, Done, Cancelled. Order inside a group follows the chosen sort. */
const GROUPS = ["Today", "Needs an outcome", "This week", "Later", "To schedule", "Done", "Cancelled"] as const;
function groupOf(r: InterviewRow, now: Date): (typeof GROUPS)[number] {
  if (r.status === "to-schedule") return "To schedule";
  if (r.status === "completed") return "Done";
  if (r.status === "cancelled") return "Cancelled";
  const at = r.at ? new Date(r.at) : null;
  if (!at) return "To schedule";
  if (at.toDateString() === now.toDateString()) return at < now ? "Needs an outcome" : "Today";
  if (at < now) return "Needs an outcome";
  return at.getTime() - now.getTime() <= 7 * 86400000 ? "This week" : "Later";
}
function grouped(rows: InterviewRow[]): { label: string; rows: InterviewRow[] }[] {
  const now = new Date();
  const by = new Map<string, InterviewRow[]>();
  for (const r of rows) {
    const g = groupOf(r, now);
    by.set(g, [...(by.get(g) ?? []), r]);
  }
  return GROUPS.filter((g) => by.has(g)).map((g) => ({ label: g, rows: by.get(g) ?? [] }));
}

const COLS = "grid-cols-[130px_minmax(0,1.7fr)_minmax(0,1fr)_minmax(0,1fr)_150px_40px]";

/** Board time column: "10:00" today, "Thu 10 · 14:00" otherwise, the date alone once done or overdue. */
function When({ r, group }: { r: InterviewRow; group: string }) {
  if (!r.at) return <span className="text-[14px] text-(--ap-muted)">Not booked</span>;
  const d = new Date(r.at);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const day = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" });
  const text = group === "Today" ? time : group === "Done" || group === "Needs an outcome" || group === "Cancelled" ? d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : `${day} · ${time}`;
  return <b className="text-[15px] tabular-nums text-(--ap-ink)">{text}</b>;
}

/** One inline action, as on the board: Join a video call today, Record an outcome, or Book one. */
function RowAction({ r, group }: { r: InterviewRow; group: string }) {
  const detail = `/admin/recruitment/interviews/${r.id}`;
  const btn = "ap-btn ap-btn-sm h-10 px-4 text-[14px] font-semibold";
  if (group === "Today" && r.link) return <a href={r.link} target="_blank" rel="noreferrer" className={`${btn} ap-btn-p`}>Join</a>;
  if (group === "Needs an outcome") return <Link href={detail} className={`${btn} ap-btn-s`}>Record outcome</Link>;
  if (r.status === "to-schedule") return <Link href={detail} className={`${btn} ap-btn-s`}>Book</Link>;
  return null;
}

function Table({ rows }: { rows: InterviewRow[]; menuFor: (r: InterviewRow) => React.ReactNode }) {
  return (
    <div role="table" aria-label="Interviews" className={`${TABLE_CARD} ad-dtable hidden rounded-xl border border-(--ap-line) bg-(--ap-surface) @min-[900px]:block`}>
      <div role="row" className="sr-only">
        <span role="columnheader">When</span>
        <span role="columnheader">Candidate</span>
        <span role="columnheader">How</span>
        <span role="columnheader">Status</span>
        <span role="columnheader">Action</span>
        <span role="columnheader">Open</span>
      </div>
      {grouped(rows).map(({ label, rows: list }) => (
        <div key={label} role="rowgroup" aria-label={label}>
          <div className="ad-grouphead">{label}</div>
          {list.map((r) => (
            <div key={r.id} role="row" className={`grid ${COLS} items-center gap-x-4 ${BODY_ROW} min-h-[72px]`}>
              <div role="cell" className="min-w-0">
                <When r={r} group={label} />
              </div>
              <div role="cell" className="flex min-w-0 items-center gap-3">
                <Initials name={r.candidateName} size="size-10" />
                <div className="min-w-0 leading-tight">
                  <Link href={`/admin/recruitment/interviews/${r.id}`} className="block truncate text-[15px] font-bold text-(--ap-ink) hover:text-(--ap-violet)">
                    {r.candidateName}
                  </Link>
                  <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted)" title={`${r.vacancy} · ${r.client} · ${r.stageName}`}>
                    {r.vacancy} · {r.client}
                  </span>
                </div>
              </div>
              <div role="cell" className="min-w-0 truncate text-[14px] text-(--ap-muted)">
                {r.method ? METHOD_LABEL[r.method] : "Not set"}
                {r.location ? ` · ${r.location}` : ""}
              </div>
              <div role="cell" className="flex min-w-0 flex-col items-start gap-1">
                <InterviewStatusChip status={r.status} />
                {r.totalScore !== null ? <Score r={r} /> : null}
              </div>
              <div role="cell" className="flex justify-end">
                <RowAction r={r} group={label} />
              </div>
              <div role="cell" aria-hidden="true" className="flex justify-center text-(--ap-faint)">
                <ChevronRight className="size-[18px]" />
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function Cards({ rows, menuFor }: { rows: InterviewRow[]; menuFor: (r: InterviewRow) => React.ReactNode }) {
  return (
    <div className="@min-[900px]:hidden">
    <ul className={`${CARD_LIST} ad-dtable min-[768px]:rounded-xl min-[768px]:border min-[768px]:border-(--ap-line) min-[768px]:bg-(--ap-surface) min-[768px]:px-4`}>
      {rows.map((r) => (
        <li key={r.id} className={CARD_ITEM}>
          <div className="flex items-center gap-2.5">
            <Initials name={r.candidateName} size="size-9" />
            <div className="min-w-0 flex-1 leading-tight">
              <Link href={`/admin/recruitment/interviews/${r.id}`} className="block truncate text-[15px] font-bold text-(--ap-ink)">
                {r.candidateName}
              </Link>
              <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted)" title={`${r.vacancy}, ${r.stageName}`}>
                {r.at ? formatDateTime(r.at) : "Not scheduled"} · {r.stageName}
              </span>
            </div>
            <span className="shrink-0"><InterviewStatusChip status={r.status} /></span>
            <span className="max-[767px]:hidden">{menuFor(r)}</span>
          </div>
        </li>
      ))}
    </ul>
    <p className="mt-3 flex items-center gap-1.5 text-[12px] text-(--ap-faint) max-[767px]:hidden">
      <FileText className="size-3.5 shrink-0" aria-hidden="true" /> Scores guide the decision. They never decide it.
    </p>
    </div>
  );
}
