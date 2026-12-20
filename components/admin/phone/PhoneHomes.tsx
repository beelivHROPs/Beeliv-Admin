"use client";

/**
 * Stage 3 phone Homes, adapted 1:1 from the approved prototype (design sheet "Admin · Start" → Home): HR = PA_Home,
 * Ops = PA_OpsHome. Lead 2026-12-20: SHORT Home, only the first screen (scope chip, "needs you" card, next need row,
 * two number tiles, one list). Everything else lives on its own page. Live data only, never sample numbers.
 */
import type { HrOverview } from "@/lib/admin/types";
import { HOME_METRICS, homeMetricNote, homeMetricText, type HomeMetricKey, type HomeSummary } from "@/components/admin/overview/live-home-model";
import { ActionRow, Card, Chip, EmptyRow, Hero, P, PhonePage, Row, ScopeChip, Section, Tile } from "./kit";

export type PhoneCards = {
  pipeline: HrOverview["pipeline"];
  departments: HrOverview["applicantsByDepartment"];
  vacancies: HrOverview["vacancies"];
  attendance: HrOverview["attendance"];
  talent: HrOverview["talentPool"];
  /** Today's scheduled interviews; null when they could not be loaded. */
  interviewsToday: { id: string; name: string; role: string; at: string; attention: boolean }[] | null;
};
type Props = { summary: HomeSummary | null; loading: boolean; cards: PhoneCards; failed: boolean };

const NEED_KEYS: HomeMetricKey[] = ["documentsAwaitingHr", "staffUnplaced", "pendingInvitations"];
const meta = (k: HomeMetricKey) => HOME_METRICS.find((m) => m.key === k)!;

function NeedsHero({ summary, loading, failed }: { summary: HomeSummary | null; loading: boolean; failed: boolean }) {
  const needs = NEED_KEYS.flatMap((key) => {
    const v = summary?.[key];
    return v?.status === "available" && v.count > 0 ? [{ ...meta(key), count: v.count }] : [];
  });
  const [first, second] = needs;
  return (
    <>
      <Hero
        eyebrow={loading ? "Checking" : failed ? "Home did not load" : needs.length ? `${needs.length} ${needs.length === 1 ? "thing needs" : "things need"} you` : "All clear"}
        title={first ? `${first.count} ${first.label.toLowerCase()}` : loading ? "Loading your day" : failed ? "We could not load your Home" : "Nothing needs you right now"}
        text={first ? homeMetricNote(summary?.[first.key]) : failed ? "Reopen Home to try again." : "New work will show here first."}
        action={first ? { href: first.href, label: "Open" } : undefined}
      />
      {second ? <ActionRow href={second.href} title={`${second.count} ${second.label.toLowerCase()}`} sub={homeMetricNote(summary?.[second.key])} /> : null}
    </>
  );
}

export function HrPhoneHome({ summary, loading, cards, failed }: Props) {
  const ivs = cards.interviewsToday;
  const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true });
  const clients = summary?.activeClients;
  return (
    <PhonePage label="Home">
      <ScopeChip>{clients?.status === "available" ? `Your ${clients.count} ${clients.count === 1 ? "client" : "clients"}` : "Your clients"}</ScopeChip>
      <NeedsHero summary={summary} loading={loading} failed={failed} />
      <div className="grid grid-cols-2 gap-3">
        <Tile href={meta("staffPlaced").href} value={homeMetricText(summary?.staffPlaced)} label="Staff placed" bg="var(--admin-tint)" />
        <Tile href={meta("activeOutlets").href} value={homeMetricText(summary?.activeOutlets)} label="Active outlets" bg={P.sand} />
      </div>
      <Section title="Interviews today" link={{ href: "/admin/recruitment/interviews", label: "View all" }}>
        <Card>{!ivs ? <EmptyRow text={loading ? "Loading interviews" : "Interviews are not available right now."} /> : ivs.length === 0 ? <EmptyRow text="No interviews today." /> : ivs.slice(0, 3).map((r, i) => <Row key={r.id} first={i === 0} href={`/admin/recruitment/interviews/${encodeURIComponent(r.id)}`} name={r.name} sub={`${r.role} · ${time(r.at)}`} person={{ name: r.name }} chip={r.attention ? <Chip tone="wn">Needs you</Chip> : <Chip tone="ok">Booked</Chip>} />)}</Card>
      </Section>
    </PhonePage>
  );
}

export function OpsPhoneHome({ summary, loading, cards, failed }: Props) {
  const today = cards.attendance[0]?.days.at(-1) as { present: number; late: number } | undefined;
  return (
    <PhonePage label="Home">
      <ScopeChip>All clients · Operations</ScopeChip>
      <NeedsHero summary={summary} loading={loading} failed={failed} />
      <div className="grid grid-cols-2 gap-3">
        <Tile href="/admin/workforce/attendance" value={today ? String(today.present + today.late) : "–"} label="On shift today" bg="var(--admin-tint)" />
        <Tile href="/admin/jobs" value={String(cards.vacancies.length)} label="Open jobs" bg={P.sand} />
      </div>
      <Section title="Waiting for your decision" link={{ href: "/admin/ops/approvals", label: "View all" }}>
        <Card><EmptyRow text="Open Approvals to see what is waiting." /></Card>
      </Section>
    </PhonePage>
  );
}
