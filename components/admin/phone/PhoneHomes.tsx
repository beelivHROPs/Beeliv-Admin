"use client";

/**
 * Stage 3 phone Homes, translated from the approved design sheet like a Figma hand-off:
 *   HR  = project/PA_Home.dc.html      Ops = project/PA_OpsHome.dc.html
 * Markup mirrors the sheet element by element; styles are the sheet's own (./pa.css). Lead 2026-12-20: SHORT Home,
 * the sheet's first screen only (scope chip, hero, action card, two tiles, one list). Real data only.
 *
 * UX decisions where the sheet is silent (static mock-up):
 *  - Hero shows the most urgent real "needs you" item; when nothing waits it says so instead of disappearing.
 *  - Action card / list rows hide or show a one-line empty text, never a fake row.
 *  - A number that could not load shows "–", never 0 (0 would claim "nothing").
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import type { HrOverview } from "@/lib/admin/types";
import { useApprovals } from "@/lib/admin/ops/hooks";
import { approvalHref } from "@/components/admin/ops/meta";
import { HOME_METRICS, homeMetricNote, type HomeMetricKey, type HomeSummary } from "@/components/admin/overview/live-home-model";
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
    </div>
  );
}
