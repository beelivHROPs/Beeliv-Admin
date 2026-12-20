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
import { listAttendance } from "@/lib/admin/workforce/service";
import type { HrOverview } from "@/lib/admin/types";
import { HOME_METRICS, homeMetricNote, homeMetricText, parseHomeSummary, type HomeMetricKey, type HomeSummary } from "./live-home-model";
import "./calm.css";

type State = { status: "loading" | "ready" | "failed" | "wait"; summary: HomeSummary | null; invitations: InvitationListItem[] | null };
const INITIAL: State = { status: "loading", summary: null, invitations: null };
const PHONE_CARD = "overflow-hidden rounded-[24px] bg-(--ap-surface) shadow-[0_8px_24px_rgba(60,30,80,.07)]";
const NEED_KEYS: HomeMetricKey[] = ["documentsAwaitingHr", "staffUnplaced", "pendingInvitations"];
const ROLE_LABEL = { hr_manager: "HR Manager", hr_officer: "HR Officer", head_of_operations: "Head of Operations", client: "Client", talent: "Staff" };

async function readHome(): Promise<State> {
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
type LiveCards = { pipeline: HrOverview["pipeline"]; departments: HrOverview["applicantsByDepartment"]; vacancies: HrOverview["vacancies"]; attendance: HrOverview["attendance"]; talent: HrOverview["talentPool"] };
const EMPTY_CARDS: LiveCards = { pipeline: [], departments: [], vacancies: [], attendance: [], talent: { count: 0, topSkills: [] } };
async function readCards(): Promise<LiveCards> {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const now = new Date();
  const [apps, vacs, att] = await Promise.all([
    liveApplicantsAdapter.listApplicants({ search: "", tab: "all", stage: "", vacancyId: "", clientId: "", recruiterId: "", sort: "newest", page: 1, pageSize: 500 }).catch(() => null),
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
  return {
    pipeline: [...stageCounts].sort((a, b) => a[0] - b[0]).map(([stage, count]) => ({ stage, count })),
    departments: [...depts].map(([label, count]) => ({ id: label, label, count })),
    vacancies: vrows.filter((v) => !["closed", "filled", "cancelled"].includes(v.status)).slice(0, 6).map((v) => ({ id: v.id, title: v.title, department: v.department, outlet: [v.client.name, v.outlet?.name].filter(Boolean).join(", "), applicants: v.counts?.applications ?? 0, status: v.status as never })),
    attendance: [{ id: "week", label: "Last 7 days", days }],
    talent: { count: rows.filter((a) => a.inTalentPool).length, topSkills: [] },
  };
}

export function LiveDesignedHome({ variant }: { variant: "hr" | "ops" }) {
  // The Head of Operations' home is the Operations Home (/admin/ops): opening /admin forwards there (lead 2026-12-06).
  const accessRole = useAccessRole();
  const router = useRouter();
  const toOps = variant === "hr" && accessRole === "operations";
  useEffect(() => {
    if (toOps) router.replace("/admin/ops");
  }, [toOps, router]);
  const profile = useLiveAdminProfile();
  const [cards, setCards] = useState<LiveCards>(EMPTY_CARDS);
  useEffect(() => { let off = false; void readCards().then((c) => { if (!off) setCards(c); }); return () => { off = true; }; }, []);
  const [state, setState] = useState<State>(INITIAL);
  const generation = useRef(0);
  const load = useCallback(() => {
    const current = ++generation.current;
    setState(INITIAL);
    void readHome().then(next => { if (generation.current === current) setState(next); });
  }, []);
  const invalidate = useCallback(() => { ++generation.current; }, []);
  useEffect(() => {
    const current = ++generation.current;
    void readHome().then(next => { if (generation.current === current) setState(next); });
    return invalidate;
  }, [invalidate]);
  const firstName = profile?.fullName.trim().split(/\s+/)[0] || "";
  const status = state.status === "wait" ? "Too many refreshes. Please wait before trying again." : state.status === "failed" ? "We could not load your Home. Try again." : null;
  if (toOps) return null;
  return <div>
    <h1 className="sr-only">Home</h1>
    <div className="mb-3 flex items-center justify-between gap-3">
      <span className="text-[13px] text-(--ap-muted)">{state.summary ? "Your current records" : "Home"}</span>
      <button type="button" disabled={state.status === "loading"} onClick={load} className="ap-btn ap-btn-s min-h-11 disabled:opacity-50">{state.status === "loading" ? "Refreshing..." : "Refresh"}</button>
    </div>
    {status ? <p role="status" className="mb-4 rounded-[10px] border border-(--ap-line) bg-(--ap-surface) p-4 text-(--ap-muted)">{status}</p> : null}
    <div aria-busy={state.status === "loading"}>
      <PhoneHomeLive variant={variant} summary={state.summary} invitations={state.invitations} loading={state.status === "loading"} cards={cards} />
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
    return <li key={key} className={rowLine(i)}><Link href={t.href} className="flex min-h-14 items-center gap-3 min-[768px]:min-h-11"><b className="w-8 shrink-0 text-right text-[20px] font-semibold text-(--ap-ink) tabular-nums">{homeMetricText(summary?.[key])}</b><span className="min-w-0 flex-1 text-[14px] text-(--ap-ink)">{t.label}<span className="block text-[12px] text-(--ap-muted)">{homeMetricNote(summary?.[key])}</span></span><ChevronRight className="size-4 shrink-0 text-(--ap-faint)" aria-hidden="true" /></Link></li>;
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

/* Stage 3 phone Home (lead 2026-12-20): the approved prototype Home (design sheet PA_Home), fed only by the same live data as
   desktop. Order: scope chip, one "needs you" hero, other needs as rows, two pastel number tiles, then every desktop card
   (lead: phone carries everything desktop has). Colours come from the theme tokens, so Ops stays deep teal. */
const TILE = "flex min-h-[104px] flex-col justify-end rounded-[22px] p-3.5 text-(--ap-ink) active:opacity-90";
function PhoneHomeLive({ variant, summary, invitations, loading, cards }: { variant: "hr" | "ops"; summary: HomeSummary | null; invitations: InvitationListItem[] | null; loading: boolean; cards: LiveCards }) {
  const needs = NEED_KEYS.flatMap((key) => {
    const v = summary?.[key];
    return v?.status === "available" && v.count > 0 ? [{ ...HOME_METRICS.find((m) => m.key === key)!, count: v.count }] : [];
  });
  const [first, ...rest] = needs;
  const clients = summary?.activeClients;
  const tile = (key: HomeMetricKey, bg: string) => {
    const t = HOME_METRICS.find((m) => m.key === key)!;
    return <Link href={t.href} className={TILE} style={{ background: bg }}><b className="text-[30px] leading-none font-bold tabular-nums">{homeMetricText(summary?.[key])}</b><span className="mt-1.5 flex items-center justify-between gap-1 text-[13.5px] font-semibold text-(--ap-ink-2)">{t.label}<ChevronRight className="size-4 shrink-0" aria-hidden="true" /></span></Link>;
  };
  return (
    <div className="calm-home flex flex-col gap-4 pb-10 min-[768px]:hidden">
      <span className="-mt-1 self-start rounded-full bg-(--admin-tint) px-3 py-1 text-[13px] font-semibold text-(--ap-ink-2)">{clients?.status === "available" ? `Your ${clients.count} ${clients.count === 1 ? "client" : "clients"}` : "Your clients"}</span>
      <section aria-label="Needs you" className="rounded-[22px] bg-(--admin-primary) p-[18px] text-white">
        <p className="text-[12px] font-bold tracking-[.06em] uppercase opacity-85">{loading ? "Checking" : needs.length ? `${needs.length} ${needs.length === 1 ? "thing needs" : "things need"} you` : "All clear"}</p>
        <p className="mt-1.5 text-[20px] leading-tight font-bold">{first ? `${first.count} ${first.label.toLowerCase()}` : loading ? "Loading your day" : "Nothing needs you right now"}</p>
        <p className="mt-1 text-[14px] opacity-85">{first ? homeMetricNote(summary?.[first.key]) : "New work will show here first."}</p>
        {first ? <Link href={first.href} className="mt-3.5 inline-flex min-h-11 items-center rounded-full bg-white px-5 text-[14px] font-bold text-(--admin-primary)">Open</Link> : null}
      </section>
      {rest.map((n) => (
        <Link key={n.key} href={n.href} className={`${PHONE_CARD} flex min-h-14 items-center gap-3 px-3.5 py-2`}>
          <span className="min-w-0 flex-1"><b className="block text-[14.5px] font-semibold text-(--ap-ink)">{n.count} {n.label.toLowerCase()}</b><span className="block text-[13px] text-(--ap-muted)">{homeMetricNote(summary?.[n.key])}</span></span>
          <span className="inline-flex h-8 items-center rounded-full bg-(--admin-tint) px-3 text-[13px] font-bold text-(--admin-primary)">Open</span>
        </Link>
      ))}
      <div className="grid grid-cols-2 gap-3">{tile("staffPlaced", "var(--admin-rose-card, var(--admin-tint))")}{tile("staffUnplaced", "var(--admin-soft)")}</div>
      <div className="grid grid-cols-2 gap-3">{tile("activeClients", "var(--admin-wash)")}{tile("activeOutlets", "var(--admin-soft-2)")}</div>
      <div className="ph-cards flex flex-col gap-4">
      {variant === "hr" ? <Flat title="Interviews today" href="/admin/recruitment/interviews"><FlatEmpty title="No interviews today" description="Interviews you schedule will show here." /></Flat> : null}
      <AttendancePanel periods={cards.attendance} />
      <PipelineFlat pipeline={cards.pipeline} />
      {variant === "hr" ? <DepartmentPanel items={cards.departments} /> : null}
      {variant === "hr" ? <VacanciesFlat items={cards.vacancies} /> : null}
      {variant === "hr" ? <TasksPanel tasks={[]} /> : null}
      <RecentInvitations items={invitations} loading={loading} />
      {variant === "hr" ? <TalentFlat summary={cards.talent} /> : <Unavailable title="HR workload" />}
      {variant === "hr" ? <ActivityFlat items={[]} /> : null}
      </div>
    </div>
  );
}
