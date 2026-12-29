"use client";

/**
 * Stage 3 phone Homes, translated from the approved design sheet like a Figma hand-off:
 *   HR  = project/PA_Home.dc.html      Ops = project/PA_OpsHome.dc.html
 * Markup mirrors the sheet element by element; styles are the sheet's own (./pa.css). Lead 2026-12-20: SHORT Home,
 * the sheet's first screen (scope chip, hero, action card, two tiles, one list), then (lead 2026-12-20 "add more details
 * to home") the sheet's lower sections: attendance this week, on leave today, applicants by department, plus the
 * desktop's pipeline / open jobs / placements so nothing on desktop is missing. Real data only; "Upcoming tasks" is
 * left out until tasks have a live source (desktop shows it empty too).
 *
 * UX decisions where the sheet is silent (static mock-up):
 *  - Hero shows the most urgent real "needs you" item; when nothing waits it says so instead of disappearing.
 *  - Action card / list rows hide or show a one-line empty text, never a fake row.
 *  - A number that could not load shows "–", never 0 (0 would claim "nothing").
 */
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import type { HrOverview } from "@/lib/admin/types";
import { useApprovals } from "@/lib/admin/ops/hooks";
import { approvalHref } from "@/components/admin/ops/meta";
import { APPLICATION_STAGES } from "@/lib/applicant/types";
import { HOME_METRICS, homeMetricNote, type HomeMetricKey, type HomeSummary } from "@/components/admin/overview/live-home-model";
import type { CaseRow } from "@/lib/admin/inbox/cases";
import { Face, chipOf } from "@/components/admin/inbox/PhoneInbox";
import { clock, dayLabel, title as caseTitle } from "@/components/admin/inbox/InboxScreen";
import { loadOpsHome, type OpsHomeData } from "@/components/admin/ops/home/ops-home-data";
import { useHrCoverage, type HrCoverage } from "@/lib/admin/ops/hr-coverage";
import { formatNaira } from "@/lib/admin/payroll/types";
import { RelativeTime } from "@/components/applicant/RelativeTime";
import "./pa.css";

export type PhoneCards = {
  pipeline: HrOverview["pipeline"];
  departments: HrOverview["applicantsByDepartment"];
  vacancies: HrOverview["vacancies"];
  attendance: HrOverview["attendance"];
  talent: HrOverview["talentPool"];
  /** Today's scheduled interviews; null when they could not be loaded. */
  interviewsToday: { id: string; name: string; role: string; at: string; attention: boolean }[] | null;
  /** Inbox conversations not yet resolved; null when not loaded. */
  openMessages: number | null;
  /** Applications still at the first stage (not reviewed yet); null when not loaded. */
  newApplicants: number | null;
  /** The newest conversation not yet resolved; null when there is none, undefined while not loaded / could not load. */
  latestMessage?: CaseRow | null;
};
type Props = { summary: HomeSummary | null; loading: boolean; cards: PhoneCards; failed: boolean };

const NEED_KEYS: HomeMetricKey[] = ["documentsAwaitingHr", "staffUnplaced", "pendingInvitations"];
const meta = (k: HomeMetricKey) => HOME_METRICS.find((m) => m.key === k)!;
const num = (n: number | null | undefined) => (typeof n === "number" ? String(n) : "–");
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const Chevron = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
);

type Need = { count: number; title: string; text: string; href: string };
/** Real "needs you" items in order: the screen's own item first (interviews / approvals), then the summary's. */
function needsOf(summary: HomeSummary | null, extra?: Need): Need[] {
  return [
    ...(extra && extra.count > 0 ? [extra] : []),
    ...NEED_KEYS.flatMap((key) => {
      const v = summary?.[key];
      return v?.status === "available" && v.count > 0 ? [{ count: v.count, title: `${v.count} ${meta(key).label.toLowerCase()}`, text: homeMetricNote(v), href: meta(key).href }] : [];
    }),
  ];
}

function Hero({ needs, loading, failed }: { needs: Need[]; loading: boolean; failed: boolean }) {
  const first = needs[0];
  const cap = loading ? "Checking" : failed && !first ? "Home did not load" : needs.length ? `${plural(needs.length, "thing needs", "things need")} you` : "All clear";
  return (
    <div className="pa-hero">
      <div className="pa-hero-cap">{cap}</div>
      <div className="pa-hero-title">{first ? first.title : loading ? "Loading your day" : failed ? "We could not load your Home" : "Nothing needs you right now"}</div>
      <p className="pa-hero-text">{first ? first.text : failed ? "Reopen Home to try again." : "New work will show here first."}</p>
      {first ? <Link href={first.href} className="pa-hero-btn">Review</Link> : null}
    </div>
  );
}

function ActionCard({ href, title, sub }: { href: string; title: string; sub: string }) {
  return (
    <Link href={href} className="pa-card pa-action">
      <span className="min-w-0 flex-1"><span className="pa-nm">{title}</span><span className="pa-sub">{sub}</span></span>
      <span className="pa-open">Open</span>
    </Link>
  );
}

function Tile({ href, value, label, sand }: { href: string; value: string; label: string; sand?: boolean }) {
  return (
    <Link href={href} className={`pa-tile${sand ? " sand" : ""}`}>
      <b>{value}</b>
      <span>{label}<Chevron /></span>
    </Link>
  );
}

function Section({ title, href, children }: { title: string; href: string; children: ReactNode }) {
  return (
    <section>
      <div className="pa-sec-head"><h2 className="pa-h2">{title}</h2><Link href={href} className="pa-sec-link">View all</Link></div>
      <div className="pa-card">{children}</div>
    </section>
  );
}

function PersonRow({ href, name, photoUrl, personId, sub, chip }: { href: string; name: string; photoUrl?: string | null; personId?: string; sub: string; chip: { tone: "ok" | "wn" | "ro" | "in" | "mu"; text: string } }) {
  return (
    <Link href={href} className="pa-row">
      <AdminAvatar name={name} photoUrl={photoUrl} personId={personId} size={40} />
      <span className="min-w-0 flex-1"><span className="pa-nm">{name}</span><span className="pa-sub">{sub}</span></span>
      <span className={`pa-chip ${chip.tone}`}><span className="pa-dot" aria-hidden="true" />{chip.text}</span>
    </Link>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <p className="pa-empty">{children}</p>;

/** Lead 2026-12-29: the newest open conversation (who, what they said, when), not only a total. Opens the thread. */
function LatestMessage({ c, loading }: { c: CaseRow | null | undefined; loading: boolean }) {
  const when = (iso: string) => (dayLabel(iso) === "Today" ? clock(iso).toLowerCase() : dayLabel(iso));
  const chip = c ? chipOf(c) : null;
  return (
    <Section title="Latest message" href="/admin/inbox">
      {c === undefined ? <Empty>{loading ? "Loading messages…" : "Messages could not load. Reopen Home to try again."}</Empty>
        : c === null || !chip ? <Empty>No open conversations. New messages show here.</Empty>
        : (
          <Link href={`/admin/inbox/${c.id}`} prefetch={false} className="pa-row">
            <Face c={c} />
            <span className="min-w-0 flex-1">
              <span className="pa-nm">{caseTitle(c)}</span>
              <span className="pa-sub">{c.lastMessageAt ? `${when(c.lastMessageAt)} · ` : ""}{c.previewMine ? "You: " : ""}{c.preview || c.subject}</span>
            </span>
            <span className={`pa-chip ${chip.tone}`}><span className="pa-dot" aria-hidden="true" />{chip.text}</span>
          </Link>
        )}
    </Section>
  );
}

/* ---------- lower sections (sheet PA_Home: Attendance overview / On leave today / Applicants by department) ---------- */

// Lead 2026-12-20: THE chart is the Recharts area (shared BeelivArea), not bars. On-time rate by day + today's counts.
const BeelivArea = dynamic(() => import("@/components/shared/charts/SheetCharts").then((m) => m.BeelivArea), { ssr: false, loading: () => <div className="h-[200px]" /> });
const ATT = [
  { key: "present", label: "on time", tone: "ok" },
  { key: "late", label: "late", tone: "wn" },
  { key: "absent", label: "absent", tone: "ro" },
  { key: "onLeave", label: "on leave", tone: "in" },
] as const;

function Attendance({ cards }: { cards: PhoneCards }) {
  const days = cards.attendance[0]?.days ?? [];
  // Every day of the week stays on the axis; a day with no attendance is a gap (value null), not skipped.
  const points = days.map((d) => { const n = d.present + d.late + d.absent; return { label: d.label, title: d.title, value: n ? Math.round((d.present / n) * 100) : null }; });
  // The week's rate from its totals (on time / everyone recorded), so it matches the days, not an average of averages.
  const recorded = days.reduce((a, d) => a + d.present + d.late + d.absent, 0);
  const avg = recorded ? Math.round((days.reduce((a, d) => a + d.present, 0) / recorded) * 100) : null;
  const today = days.at(-1);
  return (
    <section>
      <div className="pa-sec-head"><h2 className="pa-h2">Attendance overview</h2><Link href="/admin/workforce/attendance" className="pa-sec-link">This week</Link></div>
      <div className="pa-card" style={{ padding: "14px 16px" }}>
        {avg === null ? <p className="pa-empty" style={{ padding: "8px 0" }}>No attendance recorded this week yet.</p> : (
          <>
            <p className="pa-sub m-0" style={{ fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase", fontSize: 12 }}>On-time rate · this week</p>
            <b className="block text-[30px] leading-tight tabular-nums">{avg}%</b>
            <BeelivArea points={points} name="On time" unit="%" percent summary={`On-time rate by day: ${points.map((p) => `${p.title} ${p.value === null ? "no attendance" : `${p.value}%`}`).join(", ")}`} />
          </>
        )}
        {today ? <p className="pa-sub m-0 mt-3" style={{ fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase", fontSize: 12 }}>Today</p> : null}
        {today ? <div className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Today">{ATT.map((a) => <span key={a.key} className={`pa-chip ${a.tone}`}><span className="pa-dot" aria-hidden="true" />{today[a.key]} {a.label}</span>)}</div> : null}
      </div>
    </section>
  );
}

function OnLeaveToday({ cards }: { cards: PhoneCards }) {
  const today = cards.attendance[0]?.days.at(-1);
  return (
    <Link href="/admin/workforce/leave" className="pa-card pa-action">
      <span className="min-w-0 flex-1"><span className="pa-nm">On leave today</span><span className="pa-sub">{today ? (today.onLeave ? plural(today.onLeave, "person is", "people are") + " away" : "Nobody is on leave") : "No leave recorded today"}</span></span>
      <span className="pa-open">View</span>
    </Link>
  );
}

function Bars({ title, href, items, empty }: { title: string; href: string; items: { id: string; label: string; count: number }[]; empty: string }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <Section title={title} href={href}>
      {items.length === 0 ? <Empty>{empty}</Empty> : (
        <div className="flex flex-col gap-3" style={{ padding: "14px 16px" }}>
          {items.slice(0, 6).map((i) => (
            <div key={i.id} className="flex items-center gap-3">
              <span className="w-[104px] flex-none truncate text-[13.5px] font-semibold">{i.label}</span>
              <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#f1eef3] pa-dk-track"><span className="block h-full rounded-full" style={{ width: `${(i.count / max) * 100}%`, background: "var(--admin-primary)" }} /></span>
              <b className="w-7 flex-none text-right text-[14px] tabular-nums">{i.count}</b>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

const SHORT_STAGE = ["Applied", "Review", "Interview", "Documents", "Verification", "Approval", "Onboarding", "Placement"];
function Pipeline({ cards }: { cards: PhoneCards }) {
  const items = cards.pipeline.filter((p) => p.count > 0).map((p) => ({ id: String(p.stage), label: SHORT_STAGE[p.stage] ?? APPLICATION_STAGES[p.stage] ?? "Other", count: p.count }));
  return <Bars title="Hiring pipeline" href="/admin/recruitment/applicants" items={items} empty="No applicants in progress." />;
}

function OpenJobs({ cards }: { cards: PhoneCards }) {
  return (
    <Section title="Open jobs" href="/admin/jobs">
      {cards.vacancies.length === 0 ? <Empty>No open jobs right now.</Empty> : cards.vacancies.slice(0, 3).map((v) => (
        <Link key={v.id} href={`/admin/recruitment/vacancies/${encodeURIComponent(v.id)}`} className="pa-row">
          <span className="min-w-0 flex-1"><span className="pa-nm">{v.title}</span><span className="pa-sub">{v.outlet || v.department}</span></span>
          <span className="pa-chip in">{plural(v.applicants, "applicant", "applicants")}</span>
        </Link>
      ))}
    </Section>
  );
}

export function HrPhoneHome({ summary, loading, cards, failed }: Props) {
  const ivs = cards.interviewsToday;
  const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true });
  const clients = summary?.activeClients;
  const unconfirmed = ivs?.filter((r) => r.attention) ?? [];
  const fresh = cards.newApplicants ?? 0;
  return (
    <div className="pa pa-body min-[768px]:hidden" aria-label="Home">
      <span className="pa-scope">{clients?.status === "available" ? `Your ${plural(clients.count, "client", "clients")}` : "Your clients"}</span>
      <Hero loading={loading} failed={failed} needs={needsOf(summary, { count: unconfirmed.length, title: `${plural(unconfirmed.length, "interview", "interviews")} to confirm today`, text: [...new Set(unconfirmed.map((r) => r.role))].slice(0, 2).join(" and "), href: "/admin/recruitment/interviews" })} />
      {fresh > 0 ? <ActionCard href="/admin/recruitment/applicants" title={`${plural(fresh, "new applicant", "new applicants")} to review`} sub="Waiting for your first look" /> : null}
      <div className="pa-tiles">
        <Tile href="/admin/inbox" value={num(cards.openMessages)} label="Open messages" />
        <Tile href="/admin/recruitment/applicants" value={num(cards.newApplicants)} label="New applicants" sand />
      </div>
      <LatestMessage c={cards.latestMessage} loading={loading} />
      <Section title="Interviews today" href="/admin/recruitment/interviews">
        {!ivs ? <Empty>{loading ? "Loading interviews…" : "Interviews could not load. Reopen Home to try again."}</Empty>
          : ivs.length === 0 ? <Empty>No interviews today.</Empty>
          : ivs.slice(0, 3).map((r) => (
            <PersonRow key={r.id} href={`/admin/recruitment/interviews/${encodeURIComponent(r.id)}`} name={r.name} sub={`${r.role} · ${time(r.at)}`}
              chip={r.attention ? { tone: "wn", text: "Not confirmed" } : { tone: "ok", text: "Confirmed" }} />
          ))}
      </Section>
      <Attendance cards={cards} />
      <OnLeaveToday cards={cards} />
      <Bars title="Applicants by department" href="/admin/recruitment/applicants" items={cards.departments} empty="No applicants yet." />
      <Pipeline cards={cards} />
      <OpenJobs cards={cards} />
    </div>
  );
}

/* ---------- Ops-only phone sections: same data as the desktop board (OpsCommandHome / ops-home-data), lead 2026-12-29 ---------- */
const PAYROLL_HREF = "/admin/clients/payroll";
const COVERAGE_HREF = "/admin/ops/hr-coverage";
const ACTION_TEXT: Record<string, string> = { approved: "approved", "sent-back": "sent back", rejected: "rejected", invited: "invited", assigned: "assigned", published: "published", verified: "verified", revealed: "revealed", viewed: "viewed" };
const Alert = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" /></svg>;
const Kv = ({ label, value, href, tone }: { label: string; value: string; href: string; tone?: string }) => (
  <Link href={href} className="pa-kv"><span>{label}</span><b className="tabular-nums" style={tone ? { color: tone } : undefined}>{value}</b></Link>
);

function OpsBanner({ data, cov }: { data: OpsHomeData | null; cov: HrCoverage | null }) {
  const worst = data?.payroll?.worstOverdue ?? null;
  const noHr = cov?.clients.filter((c) => !c.inCharge) ?? [];
  if (!worst && noHr.length === 0) return null;
  const title = worst ? `${formatNaira(worst.total)} payroll is ${plural(worst.daysLate, "day", "days")} overdue at ${worst.clientName}`
    : noHr.length === 1 ? `${noHr[0].name} has no HR in charge` : `${noHr.length} clients have no HR in charge`;
  const sub = worst ? `${worst.label}${worst.lastReminderAt ? " · reminder sent" : ""}` : "Their requests go unanswered until an HR officer is assigned.";
  return (
    <Link href={worst ? `${PAYROLL_HREF}?open=${encodeURIComponent(worst.id)}` : `${COVERAGE_HREF}?quick=no-hr`} role="status" className="pa-card pa-action" style={{ background: "var(--ap-rose-bg)" }}>
      <span className="pa-tile-ic ro"><Alert /></span>
      <span className="min-w-0 flex-1"><span className="pa-nm">{title}</span><span className="pa-sub">{sub}</span></span>
      <span className="pa-open">Open</span>
    </Link>
  );
}

function OpsAttention({ data, cov }: { data: OpsHomeData | null; cov: HrCoverage | null }) {
  // Approvals are listed just above ("Waiting for your decision"), so they are not repeated here.
  const items: { key: string; tone: "ro" | "wn" | "mu"; title: string; sub: string; href: string }[] = [];
  const noHr = cov?.clients.filter((c) => !c.inCharge) ?? [];
  if (noHr.length) items.push({ key: "hr", tone: "ro", title: `${noHr.map((c) => c.name).slice(0, 2).join(" and ")}${noHr.length > 2 ? ` and ${noHr.length - 2} more` : ""} ${noHr.length === 1 ? "has" : "have"} no HR`, sub: "Their requests go unanswered", href: `${COVERAGE_HREF}?quick=no-hr` });
  for (const p of (data?.payroll?.reportedPeriods ?? []).slice(0, 2)) items.push({ key: `rp-${p.id}`, tone: "wn", title: `${p.clientName} says it paid ${formatNaira(p.total)}`, sub: "Confirm the payment arrived", href: `${PAYROLL_HREF}?open=${encodeURIComponent(p.id)}` });
  const att = data?.attendance;
  if (att?.incomplete) items.push({ key: "sh", tone: "wn", title: `${plural(att.incomplete, "shift has", "shifts have")} no check-out`, sub: att.incompleteClients.slice(0, 3).join(" · "), href: "/admin/workforce/attendance" });
  for (const c of (cov?.clients ?? []).filter((x) => x.lateRequests > 0).slice(0, 2)) items.push({ key: `lr-${c.clientId}`, tone: "mu", title: `${c.inCharge ? c.inCharge.name.split(/\s+/)[0] : c.name} has ${plural(c.lateRequests, "request", "requests")} over 4 hours`, sub: c.name, href: `${COVERAGE_HREF}?quick=late` });
  if (data && cov && items.length === 0) return null;
  const dot = { ro: "var(--ap-rose)", wn: "var(--ap-warn)", mu: "var(--ap-muted)" };
  return (
    <section>
      <div className="pa-sec-head"><h2 className="pa-h2">Requires your attention</h2></div>
      <div className="pa-card">
        {items.length === 0 ? <Empty>Loading…</Empty> : items.slice(0, 5).map((it) => (
          <Link key={it.key} href={it.href} className="pa-row">
            <span aria-hidden="true" className="size-2 flex-none self-start rounded-full" style={{ background: dot[it.tone], marginTop: 7 }} />
            <span className="min-w-0 flex-1"><span className="pa-nm" style={{ fontWeight: 600 }}>{it.title}</span>{it.sub ? <span className="pa-sub">{it.sub}</span> : null}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function OpsCoverage({ cov, status }: { cov: HrCoverage | null; status: string }) {
  const rows = cov ? [...cov.clients].sort((a, b) => Number(!!a.inCharge) - Number(!!b.inCharge) || a.name.localeCompare(b.name)).slice(0, 4) : [];
  return (
    <Section title="HR coverage" href={COVERAGE_HREF}>
      {!cov ? <Empty>{status === "loading" ? "Loading HR coverage…" : "HR coverage could not load. Open HR coverage to try again."}</Empty>
        : rows.length === 0 ? <Empty>No clients yet.</Empty>
        : rows.map((c) => (
          <PersonRow key={c.clientId} href={c.inCharge ? COVERAGE_HREF : `${COVERAGE_HREF}?quick=no-hr`} name={c.name}
            sub={`${c.inCharge ? `HR: ${c.inCharge.name}` : "No HR assigned"} · ${plural(c.outlets.length, "outlet", "outlets")}`}
            chip={!c.inCharge ? { tone: "wn", text: "Assign HR" } : c.lateRequests ? { tone: "ro", text: `${c.lateRequests} late` } : c.openRequests ? { tone: "in", text: `${c.openRequests} open` } : { tone: "ok", text: "Covered" }} />
        ))}
    </Section>
  );
}

function OpsNumbers({ data, cov }: { data: OpsHomeData | null; cov: HrCoverage | null }) {
  const placed = cov ? cov.clients.reduce((n, c) => n + c.staff, 0) : null;
  return (
    <Section title="All clients in numbers" href="/admin/reports">
      <Kv label="Clients" value={cov ? `${cov.clients.length} · ${plural(cov.clients.reduce((n, c) => n + c.outlets.length, 0), "outlet", "outlets")}` : "–"} href="/admin/clients" />
      <Kv label="Staff placed" value={placed === null ? "–" : String(placed)} href="/admin/staff/directory" />
      <Kv label="Not yet placed" value={data?.staffUnplaced != null ? String(data.staffUnplaced) : "–"} href="/admin/staff/directory" />
      <Kv label="Open jobs" value={data?.openJobs != null ? `${data.openJobs}${data.applicants != null ? ` · ${plural(data.applicants, "applicant", "applicants")}` : ""}` : "–"} href="/admin/jobs?tab=open" />
    </Section>
  );
}

function OpsStaffByClient({ cov }: { cov: HrCoverage | null }) {
  const items = cov ? [...cov.clients].filter((c) => c.staff > 0).sort((a, b) => b.staff - a.staff).map((c) => ({ id: c.clientId, label: c.name, count: c.staff })) : [];
  return <Bars title="Staff by client" href="/admin/staff/directory" items={items} empty={cov ? "No placed staff yet." : "Loading…"} />;
}

function OpsPayroll({ data }: { data: OpsHomeData | null }) {
  const p = data?.payroll;
  const pct = p && p.due ? Math.min(100, Math.round((p.paid / p.due) * 100)) : 0;
  return (
    <Section title="Payroll this month" href={PAYROLL_HREF}>
      {!p ? <Empty>{data ? "Payroll could not load. Open Payroll to try again." : "Loading payroll…"}</Empty> : (
        <>
          <p className="pa-cap" style={{ padding: "12px 14px 0" }}>{p.label}</p>
          <Kv label="Due" value={formatNaira(p.due)} href={PAYROLL_HREF} />
          <Kv label="Paid" value={formatNaira(p.paid)} href={PAYROLL_HREF} tone="var(--ap-ok)" />
          <Kv label="Overdue" value={formatNaira(p.overdue)} href={PAYROLL_HREF} tone={p.overdue > 0 ? "var(--ap-rose)" : undefined} />
          <Kv label="Reported, to confirm" value={formatNaira(p.reported)} href={PAYROLL_HREF} />
          <div style={{ padding: "4px 14px 14px" }}>
            <span className="block h-2 overflow-hidden rounded-full bg-[#f1eef3] pa-dk-track" aria-hidden="true"><span className="block h-full rounded-full" style={{ width: `${pct}%`, background: "var(--admin-primary)" }} /></span>
            <span className="pa-sub" style={{ marginTop: 6 }}>{pct}% collected{p.stillDue ? ` · ${plural(p.stillDue, "period", "periods")} still due` : ""}</span>
          </div>
        </>
      )}
    </Section>
  );
}

function OpsCompliance({ data }: { data: OpsHomeData | null }) {
  const c = data?.compliance;
  const href = "/admin/staff/documents";
  const pct = c && c.total ? `${Math.round((c.verified / c.total) * 100)}%` : "–";
  return (
    <Section title="Documents & compliance" href={href}>
      {!c ? <Empty>{data ? "Documents could not load. Open Documents to try again." : "Loading documents…"}</Empty> : (
        <>
          <Kv label="Verified" value={`${c.verified} · ${pct}`} href={href} tone="var(--ap-ok)" />
          <Kv label="To review" value={String(c.review)} href={href} tone={c.review ? "var(--ap-warn)" : undefined} />
          <Kv label="Missing" value={String(c.missing)} href={href} tone={c.missing ? "var(--ap-rose)" : undefined} />
          <Kv label="Expired" value={String(c.expired)} href={href} />
        </>
      )}
    </Section>
  );
}

function OpsTeam({ cov }: { cov: HrCoverage | null }) {
  const team = (cov?.officers ?? []).map((o) => {
    const lead = cov!.clients.filter((c) => c.inCharge?.personId === o.personId);
    const covered = cov!.clients.filter((c) => c.officers.some((x) => x.personId === o.personId)).length;
    return { ...o, open: lead.reduce((n, c) => n + c.openRequests, 0), late: lead.reduce((n, c) => n + c.lateRequests, 0), covered };
  });
  return (
    <Section title="HR team today" href={COVERAGE_HREF}>
      {team.length === 0 ? <Empty>{cov ? "No HR Officers yet." : "Loading…"}</Empty> : team.slice(0, 4).map((o) => (
        <PersonRow key={o.personId} href={COVERAGE_HREF} name={o.name} personId={o.personId} sub={`${plural(o.covered, "client", "clients")} · ${o.open} open`}
          chip={o.late ? { tone: "ro", text: `${o.late} waiting 4h+` } : { tone: "ok", text: "Up to date" }} />
      ))}
    </Section>
  );
}

function OpsActivity({ data }: { data: OpsHomeData | null }) {
  const rows = data?.activity ?? null;
  return (
    <Section title="Recent activity" href="/admin/ops/activity">
      {!rows || rows.length === 0 ? <Empty>{data ? "No recent activity." : "Loading…"}</Empty> : rows.slice(0, 4).map((e) => {
        const inner = (
          <>
            <AdminAvatar name={e.actorName} personId={e.actorId} size={40} />
            <span className="min-w-0 flex-1"><span className="pa-nm" style={{ fontWeight: 600 }}>{e.actorName.split(/\s+/)[0]} {ACTION_TEXT[e.action] ?? e.action} {e.entityLabel}</span><RelativeTime iso={e.at} className="pa-sub" /></span>
          </>
        );
        return e.entityHref ? <Link key={e.id} href={e.entityHref} className="pa-row">{inner}</Link> : <div key={e.id} className="pa-row">{inner}</div>;
      })}
    </Section>
  );
}

export function OpsPhoneHome({ summary, loading, cards, failed }: Props) {
  const today = cards.attendance[0]?.days.at(-1) as { present: number; late: number } | undefined;
  const approvals = useApprovals({ search: "", tab: "waiting", kind: "", clientId: "" });
  const [ops, setOps] = useState<OpsHomeData | null>(null);
  useEffect(() => { let off = false; void loadOpsHome().then((d) => { if (!off) setOps(d); }); return () => { off = true; }; }, []);
  const coverage = useHrCoverage(true);
  const cov = coverage.data;
  const waiting = approvals.data?.rows ?? [];
  const first = waiting[0];
  const KIND = { selection: "Selection", offer: "Offer" } as const;
  const needs = needsOf(summary, first ? { count: waiting.length, title: `${plural(waiting.length, "decision", "decisions")} waiting for your approval`, text: `${KIND[first.kind]} · ${first.role}${first.outlet ? ` at ${first.outlet}` : ""}`, href: "/admin/ops/approvals" } : undefined);
  return (
    <div className="pa pa-body min-[768px]:hidden" aria-label="Home">
      <span className="pa-scope">All clients · Operations</span>
      <OpsBanner data={ops} cov={cov} />
      <Hero loading={loading} failed={failed} needs={needs} />
      {needs[1] ? <ActionCard href={needs[1].href} title={needs[1].title} sub={needs[1].text} /> : null}
      <div className="pa-tiles">
        <Tile href="/admin/workforce/attendance" value={today ? String(today.present + today.late) : "–"} label="On shift today" />
        <Tile href="/admin/jobs?tab=open" value={ops?.openJobs != null ? String(ops.openJobs) : "–"} label="Open jobs" sand />
      </div>
      <Section title="Waiting for your decision" href="/admin/ops/approvals">
        {approvals.status === "loading" ? <Empty>Loading approvals…</Empty>
          : approvals.status === "error" ? <Empty>Approvals could not load. Open Approvals to try again.</Empty>
          : waiting.length === 0 ? <Empty>Nothing is waiting for you.</Empty>
          : waiting.slice(0, 3).map((r) => (
            <PersonRow key={r.id} href={approvalHref(r.id)} name={r.applicant.name} photoUrl={r.applicant.photoUrl}
              sub={`${KIND[r.kind]} · ${r.role}`} chip={{ tone: "wn", text: "Waiting" }} />
          ))}
      </Section>
      <OpsAttention data={ops} cov={cov} />
      <OpsCoverage cov={cov} status={coverage.status} />
      <OpsNumbers data={ops} cov={cov} />
      <Attendance cards={cards} />
      <OnLeaveToday cards={cards} />
      <OpsStaffByClient cov={cov} />
      <OpsPayroll data={ops} />
      <OpsCompliance data={ops} />
      <Pipeline cards={cards} />
      <OpsTeam cov={cov} />
      <OpsActivity data={ops} />
    </div>
  );
}
