"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight } from "@/components/applicant/icons";
import { listInvitations } from "@/lib/auth/service";
import type { InvitationListItem } from "@/lib/auth/invitation-management-wire";
import { useLiveAdminProfile } from "@/lib/admin/ops/identity";
import { useAccessRole } from "@/lib/admin/role-access";
import { useRouter } from "next/navigation";
import { Flat, FlatEmpty, FLAT_BOX, rowLine } from "./Flat";
import { BannerButton, HeroBanner, useHasBanner } from "./BannerControl";
import { PipelineFlat, VacanciesFlat, TalentFlat, ActivityFlat } from "./HomeDesktop";
import { AttendancePanel, DepartmentPanel, TasksPanel } from "./Interactive";
// LIVE sources only (never the sample services, which fall back to fixtures): lead 2026-11-25 "remove the mock data".
import { liveApplicantsAdapter } from "@/lib/admin/applicants/live";
import { liveVacancyAdapter } from "@/lib/admin/vacancies/live";
import { liveInterviewsAdapter } from "@/lib/admin/interviews/live";
import { listAttendance } from "@/lib/admin/workforce/service";
import type { HrOverview } from "@/lib/admin/types";
import { HOME_METRICS, homeMetricLabel, homeMetricNote, homeMetricText, parseHomeSummary, type HomeMetricKey, type HomeSummary } from "./live-home-model";
import "./calm.css";
import { listCases } from "@/lib/admin/inbox/cases";
import { listApplicants } from "@/lib/admin/applicants/service";
import { listInterviews } from "@/lib/admin/interviews/service";
import { HrPhoneHome, OpsPhoneHome, type PhoneCards } from "@/components/admin/phone/PhoneHomes";

type State = { status: "loading" | "ready" | "failed" | "wait"; summary: HomeSummary | null; invitations: InvitationListItem[] | null };
const INITIAL: State = { status: "loading", summary: null, invitations: null };
const NEED_KEYS: HomeMetricKey[] = ["documentsAwaitingHr", "staffUnplaced", "pendingInvitations"];
const ROLE_LABEL = { hr_manager: "HR Manager", hr_officer: "HR Officer", head_of_operations: "Head of Operations", client: "Client", talent: "Staff" };

/** Localhost sample only (the server decides; never on live): a believable summary so the phone Home can be reviewed. */
const SAMPLE_SUMMARY: HomeSummary = {
  generatedAt: new Date(0).toISOString(),
  staffPlaced: { status: "available", count: 42 }, staffUnplaced: { status: "available", count: 3 }, activeClients: { status: "available", count: 2 },
  activeOutlets: { status: "available", count: 5 }, documentsAwaitingHr: { status: "available", count: 4 }, pendingInvitations: { status: "available", count: 2 },
} as HomeSummary;
async function readHome(sample = false): Promise<State> {
  if (sample) return { status: "ready", summary: SAMPLE_SUMMARY, invitations: [] };
  try {
    const response = await fetch("/api/admin/summary", { cache: "no-store", credentials: "same-origin", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(30000) });
    if (response.status === 429) return { ...INITIAL, status: "wait" };
    const summary = response.ok ? parseHomeSummary(await response.json()) : null;
    if (!summary) return { ...INITIAL, status: "failed" };
    let invitations: InvitationListItem[] | null = null;
    if (summary.pendingInvitations.status === "available") {
      try {
        const reply = await listInvitations({ limit: 5 });
        if (reply.ok) invitations = reply.items;
      } catch { /* A failed list stays unavailable, never an invented empty queue. */ }
    }
    return { status: "ready", summary, invitations };
  } catch { return { ...INITIAL, status: "failed" }; }
}

/** The approved Home presentation, fed only by the caller's scoped live services. */
/**
 * Live data for the approved Home cards (lead 2026-11-25: "use the local chart and designs", no "Not connected yet").
 * Each part loads on its own; a part that cannot load stays empty (approved empty state), never sample data.
 */
type LiveCards = PhoneCards;
const EMPTY_CARDS: LiveCards = { pipeline: [], departments: [], vacancies: [], attendance: [], talent: { count: 0, topSkills: [] }, interviewsToday: null, openMessages: null, newApplicants: null, latestMessage: undefined };
async function readCards(sample = false): Promise<LiveCards> {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const now = new Date();
  const [apps, vacs, att] = await Promise.all([
    (sample ? listApplicants : liveApplicantsAdapter.listApplicants)({ search: "", tab: "all", stage: "", vacancyId: "", clientId: "", recruiterId: "", sort: "newest", page: 1, pageSize: 500 }).catch(() => null),
    (process.env.NEXT_PUBLIC_VACANCIES_BACKEND_ENABLED === "true" ? liveVacancyAdapter.listVacancies({ search: "", tab: "all", status: "", department: "", clientId: "", recruiterId: "", sort: "newest", page: 1, pageSize: 200 } as never) : Promise.resolve(null)).catch(() => null),
    listAttendance({ search: "", tab: "all", from: iso(new Date(now.getTime() - 6 * 86_400_000)), to: iso(now), clientId: "", outletId: "", pageSize: 2000 }).catch(() => null),
  ]);
  const rows = apps?.rows ?? [];
  const vrows = (vacs as { rows?: { id: string; title: string; department: string; client: { name: string }; outlet: { name: string } | null; status: string; counts: { applications: number } | null }[] } | null)?.rows ?? [];
  const deptOf = new Map(vrows.map((v) => [v.id, v.department || "Other"]));
  const stageCounts = new Map<number, number>();
  for (const a of rows) if (a.status === "active" || a.status === "hold") stageCounts.set(a.stage, (stageCounts.get(a.stage) ?? 0) + 1);
  const depts = new Map<string, number>();
  for (const a of rows) { const d = deptOf.get(a.vacancyId) ?? "Other"; depts.set(d, (depts.get(d) ?? 0) + 1); }
  const days: HrOverview["attendance"][number]["days"] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86_400_000); const key = iso(d);
    const mine = (att?.rows ?? []).filter((r) => r.date === key);
    days.push({ id: key, label: d.toLocaleDateString("en-GB", { weekday: "short" }), sub: d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
      title: d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }),
      present: mine.filter((r) => r.status === "present").length, late: mine.filter((r) => r.status === "late").length,
      absent: mine.filter((r) => r.status === "absent").length, onLeave: mine.filter((r) => r.status === "on-leave").length } as never);
  }
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const ivs = await (sample ? listInterviews : liveInterviewsAdapter.listInterviews)({ search: "", tab: "all", stageId: "", vacancyId: "", interviewerId: "", range: { from: start.toISOString(), to: new Date(start.getTime() + 86_400_000).toISOString() }, sort: "soonest", page: 1, pageSize: 20 }).catch(() => null);
  const cases = await listCases("all", "").catch(() => null);
  const openMessages = cases ? Math.max(0, (cases.counts.all ?? 0) - (cases.counts.resolved ?? 0)) : null;
  // The newest conversation still open (lead 2026-12-29: show the newest message, not only a total).
  const latestMessage = cases ? ([...cases.items].filter((c) => c.status !== "resolved").sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))[0] ?? null) : undefined;
  const newApplicants = apps ? rows.filter((a) => a.stage === 0 && a.status === "active").length : null;
  const interviewsToday = ivs ? ivs.rows.filter((r) => r.status === "scheduled" && r.at).map((r) => ({ id: r.id, name: r.candidateName, role: r.vacancy, at: r.at as string, attention: r.needsAttention })) : null;
  return {
    interviewsToday, openMessages, newApplicants, latestMessage,
    pipeline: [...stageCounts].sort((a, b) => a[0] - b[0]).map(([stage, count]) => ({ stage, count })),
    departments: [...depts].map(([label, count]) => ({ id: label, label, count })),
    vacancies: vrows.filter((v) => !["closed", "filled", "cancelled"].includes(v.status)).slice(0, 6).map((v) => ({ id: v.id, title: v.title, department: v.department, outlet: [v.client.name, v.outlet?.name].filter(Boolean).join(", "), applicants: v.counts?.applications ?? 0, status: v.status as never })),
    attendance: [{ id: "week", label: "Last 7 days", days }],
    talent: { count: rows.filter((a) => a.inTalentPool).length, topSkills: [] },
  };
}

/**
 * Speed (lead 2026-12-30: "the home page reloads anytime I navigate"): the last Home shown in this tab is kept, so
 * coming back shows it at once and the fresh numbers replace it quietly when they arrive (no skeleton). The memory
 * lives only in this tab and is gone on sign-out (a full page load).
 */
const homeMemory = new Map<string, { state?: State; cards?: LiveCards }>();

/** phoneOnly: render just the Stage 3 phone Home (used on /admin/ops, whose desktop is the Ops board). */
export function LiveDesignedHome({ variant, phoneOnly = false, sample = false }: { variant: "hr" | "ops"; phoneOnly?: boolean; sample?: boolean }) {
  // The Head of Operations' home is the Operations Home (/admin/ops): opening /admin forwards there (lead 2026-12-06).
  const accessRole = useAccessRole();
  const router = useRouter();
  const toOps = variant === "hr" && accessRole === "operations";
  useEffect(() => {
    if (toOps) router.replace("/admin/ops");
  }, [toOps, router]);
  const profile = useLiveAdminProfile();
  const memoKey = `${variant}:${sample ? "sample" : "live"}`;
  const [cards, setCards] = useState<LiveCards>(() => homeMemory.get(memoKey)?.cards ?? EMPTY_CARDS);
  useEffect(() => {
    let off = false;
    void readCards(sample).then((c) => {
      if (off) return;
      homeMemory.set(memoKey, { ...homeMemory.get(memoKey), cards: c });
      setCards(c);
    });
    return () => { off = true; };
  }, [sample, memoKey]);
  const [state, setState] = useState<State>(() => homeMemory.get(memoKey)?.state ?? INITIAL);
  const remember = useCallback((next: State) => {
    if (next.status === "ready") homeMemory.set(memoKey, { ...homeMemory.get(memoKey), state: next });
    setState((prev) => (next.status !== "ready" && prev.status === "ready" ? prev : next)); // a failed quiet refresh keeps what is shown
  }, [memoKey]);
  const generation = useRef(0);
  const load = useCallback(() => {
    const current = ++generation.current;
    setState(INITIAL);
    void readHome(sample).then(next => { if (generation.current === current) { if (next.status === "ready") homeMemory.set(memoKey, { ...homeMemory.get(memoKey), state: next }); setState(next); } });
  }, [sample, memoKey]);
  const invalidate = useCallback(() => { ++generation.current; }, []);
  useEffect(() => {
    const current = ++generation.current;
    void readHome(sample).then(next => { if (generation.current === current) remember(next); });
    return invalidate;
  }, [invalidate, sample, remember]);
  const firstName = profile?.fullName.trim().split(/\s+/)[0] || "";
  const status = state.status === "wait" ? "Too many refreshes. Please wait before trying again." : state.status === "failed" ? "We could not load your Home. Try again." : null;
  if (toOps) return null;
  const phone = variant === "hr" ? <HrPhoneHome summary={state.summary} loading={state.status === "loading"} failed={state.status === "failed"} cards={cards} /> : <OpsPhoneHome summary={state.summary} loading={state.status === "loading"} failed={state.status === "failed"} cards={cards} />;
  if (phoneOnly) return <div className="min-[768px]:hidden" aria-busy={state.status === "loading"}>{phone}</div>;
  return <div>
    <h1 className="sr-only">Home</h1>
    <div className="mb-3 flex items-center justify-between gap-3 max-[767px]:hidden">
      <span className="text-[13px] text-(--ap-muted)">{state.summary ? "Your current records" : "Home"}</span>
      <button type="button" disabled={state.status === "loading"} onClick={load} className="ap-btn ap-btn-s min-h-11 disabled:opacity-50">{state.status === "loading" ? "Refreshing..." : "Refresh"}</button>
    </div>
    {status ? <p role="status" className="mb-4 max-[767px]:hidden rounded-[10px] border border-(--ap-line) bg-(--ap-surface) p-4 text-(--ap-muted)">{status}</p> : null}
    <div aria-busy={state.status === "loading"}>
      {/* Phone Home only below 768px; desktop shows only the board below (hotfix 2026-12-21). */}
      <div className="min-[768px]:hidden">{phone}</div>
      {variant === "hr" ? <div className="calm-home calm-desktop hidden flex-col gap-6 pb-24 min-[768px]:flex">
        <div className="grid grid-cols-1 gap-6 min-[1241px]:grid-cols-12"><Greeting firstName={firstName} className="min-[1241px]:col-span-7" /><Needs summary={state.summary} className="min-[1241px]:col-span-5" /></div>
        <StatStrip summary={state.summary} />
        <div className="grid grid-cols-1 gap-6 min-[768px]:grid-cols-2 min-[1241px]:grid-cols-12">
          <RecentInvitations items={state.invitations} loading={state.status === "loading"} className="min-[768px]:col-span-2 min-[1241px]:col-span-8" />
          <Unavailable title="Needs attention" className="min-[768px]:col-span-2 min-[1241px]:col-span-4" />
          <PipelineFlat pipeline={cards.pipeline} className="min-[768px]:col-span-2 min-[1241px]:col-span-5" />
          <DepartmentPanel items={cards.departments} className="min-[1241px]:col-span-3" />
          <AttendancePanel periods={cards.attendance} className="min-[1241px]:col-span-4" />
          <VacanciesFlat items={cards.vacancies} className="min-[768px]:col-span-2 min-[1241px]:col-span-8" />
          <TasksPanel tasks={[]} className="min-[1241px]:col-span-4" />
          <ActivityFlat items={[]} className="min-[768px]:col-span-2 min-[1241px]:col-span-8" />
          <div className="flex flex-col gap-6 min-[768px]:col-span-2 min-[1241px]:col-span-4"><Placement summary={state.summary} /><Clients summary={state.summary} /><TalentFlat summary={cards.talent} /></div>
        </div>
      </div> : <div className="ops-calm hidden flex-col gap-6 pb-24 min-[768px]:flex">
        <Greeting firstName={firstName} />
        <StatStrip summary={state.summary} />
        <div className="grid grid-cols-1 gap-6 min-[1100px]:grid-cols-12"><Needs summary={state.summary} className="min-[1100px]:col-span-7" /><Placement summary={state.summary} className="min-[1100px]:col-span-5" /></div>
        <div className="grid grid-cols-1 gap-6 min-[1100px]:grid-cols-12"><Clients summary={state.summary} className="min-[1100px]:col-span-8" /><PipelineFlat pipeline={cards.pipeline} className="min-[1100px]:col-span-4" /></div>
        <div className="grid grid-cols-1 gap-6 min-[1100px]:grid-cols-12"><RecentInvitations items={state.invitations} loading={state.status === "loading"} className="min-[1100px]:col-span-7" /><Unavailable title="HR workload" className="min-[1100px]:col-span-5" /></div>
      </div>}
    </div>
  </div>;
}

function Greeting({ firstName, className = "" }: { firstName: string; className?: string }) {
  // Same banner as the approved localhost Home: Add / Change / Remove under the text, dark "cloud" so text stays readable.
  const hasBanner = useHasBanner(null);
  const onPhoto = hasBanner
    ? ({ "--ap-ink": "#ffffff", "--ap-ink-2": "rgba(255,255,255,.9)", "--ap-muted": "rgba(255,255,255,.76)", "--ap-line": "rgba(255,255,255,.24)" } as React.CSSProperties)
    : undefined;
  return <section style={onPhoto} className={`relative flex flex-col overflow-hidden rounded-[10px] border border-(--ap-line) bg-(--ap-tint) p-6 ${className}`}>
    <HeroBanner fallbackUrl={null} />
    <div className="relative flex min-w-0 flex-1 flex-col">
    <p className="flex items-center gap-2 text-[11.5px] font-semibold tracking-[.14em] text-(--ap-muted) uppercase"><span aria-hidden="true" className="h-0.5 w-5 rounded-full bg-(--ap-gold)" />Home</p>
    <h2 className="ap-serif mt-3 text-[32px] leading-[1.1] text-(--ap-ink)">{firstName ? `Welcome back, ${firstName}.` : "Welcome back."}</h2>
    <p className="mt-2 text-[15px] leading-[1.5] text-(--ap-ink-2)">Your current records and the work that needs your attention.</p>
    <div className="mt-5 flex flex-wrap items-center gap-2"><BannerButton /></div>
    <div className="mt-5 border-t border-(--ap-line) pt-3.5"><h2 className="text-[14px] font-semibold text-(--ap-ink)">Today</h2><FlatEmpty title="No interviews today" description="Interviews you schedule will show here." /></div>
    </div>
  </section>;
}
function StatStrip({ summary }: { summary: HomeSummary | null }) {
  return <section aria-label="Current records" className={`${FLAT_BOX} grid min-w-0 grid-cols-3 overflow-hidden min-[1100px]:grid-cols-6 min-[768px]:p-0`}>
    {HOME_METRICS.map(t => <Link key={t.key} href={t.href} className="flex min-h-[104px] min-w-0 flex-col justify-center gap-1 border-r border-(--ap-line-2) px-4 py-3 hover:bg-(--ap-tint-soft)"><span className="text-[12px] leading-tight text-(--ap-muted)">{t.label}</span><b className="text-[22px] leading-tight font-semibold text-(--ap-ink) tabular-nums">{homeMetricText(summary?.[t.key])}</b><span className="text-[11.5px] text-(--ap-muted)">{homeMetricNote(summary?.[t.key])}</span></Link>)}
  </section>;
}
function Needs({ summary, className = "" }: { summary: HomeSummary | null; className?: string }) {
  return <Flat title="Needs you today" className={className}><ul className="m-0 list-none p-0">{NEED_KEYS.map((key, i) => {
    const t = HOME_METRICS.find(m => m.key === key)!;
    return <li key={key} className={rowLine(i)}><Link href={t.href} className="flex min-h-14 items-center gap-3 min-[768px]:min-h-11"><b className="w-8 shrink-0 text-right text-[20px] font-semibold text-(--ap-ink) tabular-nums">{homeMetricText(summary?.[key])}</b><span className="min-w-0 flex-1 text-[14px] text-(--ap-ink)">{homeMetricLabel(key, summary?.[key])}<span className="block text-[12px] text-(--ap-muted)">{homeMetricNote(summary?.[key])}</span></span><ChevronRight className="size-4 shrink-0 text-(--ap-faint)" aria-hidden="true" /></Link></li>;
  })}</ul></Flat>;
}
function RecentInvitations({ items, loading, className = "" }: { items: InvitationListItem[] | null; loading: boolean; className?: string }) {
  return <Flat title="Recent invitations" href="/admin/team-access" className={className}>{!items ? <FlatEmpty title={loading ? "Loading invitations" : "Invitations are unavailable"} description={loading ? "Please wait." : "Open Team & Access to check your invitations."} /> : items.length === 0 ? <FlatEmpty title="No invitations yet" description="Invitations you can access will appear here." /> : <ul className="m-0 list-none p-0">{items.map((item, i) => <li key={item.id} className={rowLine(i)}><Link href="/admin/team-access" className="flex min-h-14 items-center gap-3 py-2"><span className="min-w-0 flex-1"><b className="block break-words text-[14px] font-semibold text-(--ap-ink)">{item.displayName}</b><span className="text-[12px] text-(--ap-muted)">{ROLE_LABEL[item.role]}</span></span><span className="text-[12px] text-(--ap-muted)">{item.status.replaceAll("_", " ")}</span><ChevronRight className="size-4 shrink-0 text-(--ap-faint)" aria-hidden="true" /></Link></li>)}</ul>}</Flat>;
}
function Placement({ summary, className = "" }: { summary: HomeSummary | null; className?: string }) {
  return <Flat title="Staff placements" href="/admin/staff/assignments" className={className}><p className="py-2 text-[14px] text-(--ap-ink)"><b className="font-semibold tabular-nums">{homeMetricText(summary?.staffPlaced)}</b> placed <span className="text-(--ap-muted)">&middot; {homeMetricNote(summary?.staffPlaced)}</span></p><p className="py-2 text-[14px] text-(--ap-ink)"><b className="font-semibold tabular-nums">{homeMetricText(summary?.staffUnplaced)}</b> not yet placed <span className="text-(--ap-muted)">&middot; {homeMetricNote(summary?.staffUnplaced)}</span></p></Flat>;
}
function Clients({ summary, className = "" }: { summary: HomeSummary | null; className?: string }) {
  return <Flat title="Clients and outlets" href="/admin/clients" className={className}><p className="py-2 text-[14px] text-(--ap-ink)"><b className="font-semibold tabular-nums">{homeMetricText(summary?.activeClients)}</b> active clients <span className="text-(--ap-muted)">&middot; {homeMetricNote(summary?.activeClients)}</span></p><p className="py-2 text-[14px] text-(--ap-ink)"><b className="font-semibold tabular-nums">{homeMetricText(summary?.activeOutlets)}</b> active outlets <span className="text-(--ap-muted)">&middot; {homeMetricNote(summary?.activeOutlets)}</span></p></Flat>;
}
function Unavailable({ title, className = "" }: { title: string; className?: string }) {
  // Approved calm empty state (lead 2026-11-25: never "Not connected yet" on live).
  const copy: Record<string, [string, string]> = {
    "Needs attention": ["Nothing needs attention", "Items that need your action show here."],
    "HR workload": ["No HR workload yet", "Open work per HR officer shows here as requests and applicants arrive."],
  };
  const [t, d] = copy[title] ?? ["Nothing here yet", "This fills in as records are added."];
  return <Flat title={title} className={className}><FlatEmpty title={t} description={d} /></Flat>;
}

