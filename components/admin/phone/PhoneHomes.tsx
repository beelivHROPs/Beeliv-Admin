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
import type { ReactNode } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import type { HrOverview } from "@/lib/admin/types";
import { useApprovals } from "@/lib/admin/ops/hooks";
import { approvalHref } from "@/components/admin/ops/meta";
import { APPLICATION_STAGES } from "@/lib/applicant/types";
import { HOME_METRICS, homeMetricText, homeMetricNote, type HomeMetricKey, type HomeSummary } from "@/components/admin/overview/live-home-model";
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

/* ---------- lower sections (sheet PA_Home: Attendance overview / On leave today / Applicants by department) ---------- */

// Lead 2026-12-20: the approved Recharts phone chart (shared TrendLine), not bars. On-time rate by day, like Attendance.
const TrendLine = dynamic(() => import("@/components/shared/charts/TrendLine").then((m) => m.TrendLine), { ssr: false, loading: () => <div className="h-[110px]" /> });
const ATT = [
  { key: "present", label: "On time", tone: "ok" },
  { key: "late", label: "Late", tone: "wn" },
  { key: "absent", label: "Absent", tone: "ro" },
  { key: "onLeave", label: "On leave", tone: "in" },
] as const;

function Attendance({ cards }: { cards: PhoneCards }) {
  const days = cards.attendance[0]?.days ?? [];
  const rate = (d: (typeof days)[number]) => (d.present + d.late + d.absent ? Math.round((d.present / (d.present + d.late + d.absent)) * 100) : null);
  const points = days.flatMap((d) => { const r = rate(d); return r === null ? [] : [{ label: d.label, value: r }]; });
  const avg = points.length ? Math.round(points.reduce((a, p) => a + p.value, 0) / points.length) : null;
  const today = days.at(-1);
  return (
    <section>
      <div className="pa-sec-head"><h2 className="pa-h2">Attendance overview</h2><Link href="/admin/workforce/attendance" className="pa-sec-link">This week</Link></div>
      <div className="pa-card" style={{ padding: "14px 16px" }}>
        {avg === null ? <p className="pa-empty" style={{ padding: "8px 0" }}>No attendance recorded this week yet.</p> : (
          <>
            <p className="m-0 text-[12px] font-bold tracking-[.06em] text-[#7a727c] uppercase pa-dk-legend">On-time rate</p>
            <b className="block text-[30px] leading-tight tabular-nums">{avg}%</b>
            <TrendLine points={points} unit="%" height={110} className="mt-1" summary={`On-time rate by day: ${points.map((p) => `${p.label} ${p.value}%`).join(", ")}`} />
          </>
        )}
        {today ? (
          <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Today">
            {ATT.map((a) => <span key={a.key} className={`pa-chip ${a.tone}`}><span className="pa-dot" aria-hidden="true" />{today[a.key]} {a.label.toLowerCase()}</span>)}
          </div>
        ) : null}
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

function Placements({ summary }: { summary: HomeSummary | null }) {
  return (
    <Section title="Staff placements" href="/admin/staff/assignments">
      <div className="flex flex-col" style={{ padding: "6px 16px" }}>
        <div className="flex items-center justify-between py-2.5"><span className="text-[14px] text-[#625a64]">Placed</span><b className="text-[16px] tabular-nums">{homeMetricText(summary?.staffPlaced)}</b></div>
        <div className="flex items-center justify-between border-t border-[#f1eef3] py-2.5 pa-dk-line"><span className="text-[14px] text-[#625a64]">Not yet placed</span><b className="text-[16px] tabular-nums">{homeMetricText(summary?.staffUnplaced)}</b></div>
        <div className="flex items-center justify-between border-t border-[#f1eef3] py-2.5 pa-dk-line"><span className="text-[14px] text-[#625a64]">Active outlets</span><b className="text-[16px] tabular-nums">{homeMetricText(summary?.activeOutlets)}</b></div>
      </div>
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

export function OpsPhoneHome({ summary, loading, cards, failed }: Props) {
  const today = cards.attendance[0]?.days.at(-1) as { present: number; late: number } | undefined;
  const approvals = useApprovals({ search: "", tab: "waiting", kind: "", clientId: "" });
  const waiting = approvals.data?.rows ?? [];
  const first = waiting[0];
  const KIND = { selection: "Selection", offer: "Offer" } as const;
  const needs = needsOf(summary, first ? { count: waiting.length, title: `${plural(waiting.length, "decision", "decisions")} waiting for your approval`, text: `${KIND[first.kind]} · ${first.role}${first.outlet ? ` at ${first.outlet}` : ""}`, href: "/admin/ops/approvals" } : undefined);
  return (
    <div className="pa pa-body min-[768px]:hidden" aria-label="Home">
      <span className="pa-scope">All clients · Operations</span>
      <Hero loading={loading} failed={failed} needs={needs} />
      {needs[1] ? <ActionCard href={needs[1].href} title={needs[1].title} sub={needs[1].text} /> : null}
      <div className="pa-tiles">
        <Tile href="/admin/workforce/attendance" value={today ? String(today.present + today.late) : "–"} label="On shift today" />
        <Tile href="/admin/jobs" value={String(cards.vacancies.length)} label="Open jobs" sand />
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
      <Placements summary={summary} />
      <Attendance cards={cards} />
      <OnLeaveToday cards={cards} />
      <Pipeline cards={cards} />
      <OpenJobs cards={cards} />
    </div>
  );
}
