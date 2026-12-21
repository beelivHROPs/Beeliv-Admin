"use client";

/**
 * Client page > Performance > Client feedback (approved board DK_XClientPerformance; database:
 * docs/contracts/client-staff-ratings.sql). Once a month a client rates each staff member placed with
 * them: Overall 1-5 stars + Punctuality / Guest service / Teamwork (Great, Good, Needs work) + an
 * optional note. Beeliv Admin reads it here; staff never see it.
 *
 * Live: /api/admin/ops-insights/client-ratings. Localhost prototype (sample data): a small sample set,
 * never reachable on live (the mode switch is the same one the other client tabs use).
 */
import { useEffect, useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { StatCard } from "@/components/admin/detail/DetailKit";
import { staffHref } from "@/components/admin/workforce/parts";
import { teamAccessMode } from "@/lib/admin/team-access/mode";
import { clientRatings, rec, str } from "@/lib/admin/ops/insights-api";
import { RestrictedError } from "@/lib/admin/adapter";
import Link from "next/link";

type Level = "great" | "good" | "needs_work";
export type Rating = { personId: string; name: string; outletName: string; month: string; overall: number; punctuality: Level; service: Level; teamwork: Level; note: string; ratedBy: string };
type Load = { status: "loading" } | { status: "ready"; items: Rating[] } | { status: "error" | "restricted" };

const LEVELS: Level[] = ["great", "good", "needs_work"];
const isLevel = (v: unknown): v is Level => typeof v === "string" && (LEVELS as string[]).includes(v);

function parse(v: unknown): Rating | null {
  const r = rec(v);
  const overall = typeof r.overall === "number" ? r.overall : NaN;
  if (!str(r.personId) || !str(r.name) || !(overall >= 1 && overall <= 5) || !isLevel(r.punctuality) || !isLevel(r.service) || !isLevel(r.teamwork)) return null;
  return { personId: str(r.personId), name: str(r.name), outletName: str(r.outletName), month: str(r.month), overall, punctuality: r.punctuality, service: r.service, teamwork: r.teamwork, note: str(r.note), ratedBy: str(r.ratedBy) };
}

const SAMPLE: Rating[] = [
  { personId: "sample-1", name: "Chioma Okafor", outletName: "Main restaurant", month: "", overall: 5, punctuality: "great", service: "great", teamwork: "great", note: "Guests ask for her by name.", ratedBy: "Sample manager" },
  { personId: "sample-2", name: "Ibrahim Sule", outletName: "Bar", month: "", overall: 4, punctuality: "good", service: "great", teamwork: "good", note: "", ratedBy: "Sample manager" },
  { personId: "sample-3", name: "Zainab Okonkwo", outletName: "Main restaurant", month: "", overall: 3, punctuality: "needs_work", service: "good", teamwork: "good", note: "Late twice this month.", ratedBy: "Sample manager" },
];

export function useClientRatings(clientId: string, from: string, to: string): Load {
  const live = teamAccessMode() === "live";
  const [state, setState] = useState<{ key: string; load: Load }>({ key: "", load: { status: "loading" } });
  const key = `${clientId}|${from}|${to}`;
  useEffect(() => {
    if (!live) return;
    let on = true;
    clientRatings(clientId, from, to)
      .then((d) => { if (on) setState({ key, load: { status: "ready", items: (Array.isArray(d.items) ? d.items : []).map(parse).filter((x): x is Rating => x !== null) } }); })
      .catch((e: unknown) => { if (on) setState({ key, load: { status: e instanceof RestrictedError ? "restricted" : "error" } }); });
    return () => { on = false; };
  }, [live, clientId, from, to, key]);
  if (!live) return { status: "ready", items: SAMPLE.map((s) => ({ ...s, month: from })) };
  return state.key === key ? state.load : { status: "loading" };
}

/** Newest rating per person in the period (several months: the latest month counts). */
function latestPerPerson(items: Rating[]): Rating[] {
  const m = new Map<string, Rating>();
  for (const r of items) { const had = m.get(r.personId); if (!had || r.month > had.month) m.set(r.personId, r); }
  return [...m.values()].sort((a, b) => a.overall - b.overall || a.name.localeCompare(b.name));
}

const STAR = "M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z";
export function Stars({ n, size = 16 }: { n: number; size?: number }) {
  return (
    <span className="inline-flex gap-[3px]" role="img" aria-label={`${n} out of 5`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={i < Math.round(n) ? "text-(--ap-gold)" : "text-(--ap-line)"} fill="currentColor"><path d={STAR} /></svg>
      ))}
    </span>
  );
}

const AREAS: { key: "punctuality" | "service" | "teamwork"; label: string }[] = [
  { key: "punctuality", label: "Punctuality" },
  { key: "service", label: "Guest service" },
  { key: "teamwork", label: "Teamwork" },
];
const BAR: Record<Level, string> = { great: "bg-(--ap-ok-dot)", good: "bg-(--ap-gold)", needs_work: "bg-(--ap-rose-dot)" };
const LABEL: Record<Level, string> = { great: "Great", good: "Good", needs_work: "Needs work" };

export function RatingStat({ load }: { load: Load }) {
  if (load.status !== "ready") return <StatCard label="Client rating" value="–" caption={load.status === "loading" ? "Loading" : "Could not load"} />;
  const people = latestPerPerson(load.items);
  if (!people.length) return <StatCard label="Client rating" value="–" caption="Not rated yet" />;
  const avg = people.reduce((n, r) => n + r.overall, 0) / people.length;
  return <StatCard label="Client rating" value={avg.toFixed(1)} unit="/ 5" caption={`${people.length} staff rated`} tone={avg >= 4 ? "ok" : avg >= 3 ? "warn" : "bad"} />;
}

export function ClientFeedback({ load, periodLabel }: { load: Load; periodLabel: string }) {
  if (load.status === "loading") return <div className="ap-shimmer mt-5 h-[220px] rounded-[20px]" role="status" aria-busy="true" aria-label="Loading client feedback" />;
  if (load.status !== "ready") {
    return (
      <section className="mt-5 rounded-[20px] border border-(--ap-line) bg-(--ap-surface) p-6">
        <h2 className="text-[17px] font-bold text-(--ap-ink)">Client feedback</h2>
        <p className="mt-1 text-[14px] text-(--ap-muted)">{load.status === "restricted" ? "Your account cannot see this client's feedback." : "We could not load the client's ratings. Please try again."}</p>
      </section>
    );
  }
  const people = latestPerPerson(load.items);
  if (!people.length) {
    return (
      <section className="mt-5 rounded-[20px] border border-(--ap-line) bg-(--ap-surface) p-6">
        <h2 className="text-[17px] font-bold text-(--ap-ink)">Client feedback</h2>
        <p className="mt-1 text-[14px] text-(--ap-muted)">No ratings for {periodLabel.toLowerCase()} yet. The client rates their staff once a month in the Client app.</p>
      </section>
    );
  }
  return (
    <div className="mt-5 grid grid-cols-1 gap-5 @min-[980px]:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
      <section className="rounded-[20px] border border-(--ap-line) bg-(--ap-surface)">
        <div className="flex items-center justify-between gap-3 px-6 pt-5 pb-2">
          <h2 className="text-[17px] font-bold text-(--ap-ink)">Client feedback</h2>
          <span className="text-[13.5px] text-(--ap-muted)">{people.length} staff rated</span>
        </div>
        <div className="px-6 pb-5">
          {AREAS.map((a) => {
            const c = { great: 0, good: 0, needs_work: 0 } as Record<Level, number>;
            for (const r of people) c[r[a.key]] += 1;
            return (
              <div key={a.key} className="flex h-10 items-center gap-3.5">
                <span className="w-[112px] flex-none text-[14px] font-bold text-(--ap-ink)">{a.label}</span>
                <span className="flex h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-(--ap-line-2)" role="img" aria-label={`${a.label}: ${c.great} great, ${c.good} good, ${c.needs_work} needs work`}>
                  {LEVELS.map((l) => <span key={l} className={BAR[l]} style={{ width: `${(c[l] / people.length) * 100}%` }} />)}
                </span>
                <span className="w-[70px] flex-none text-right text-[13px] font-bold text-(--ap-ink-2) tabular-nums">{c.great} · {c.good} · {c.needs_work}</span>
              </div>
            );
          })}
          <p className="mt-2 flex flex-wrap gap-4 text-[12.5px] text-(--ap-muted)">
            {LEVELS.map((l) => <span key={l} className="inline-flex items-center gap-1.5"><span className={`inline-block size-[9px] rounded-[2px] ${BAR[l]}`} aria-hidden="true" />{LABEL[l]}</span>)}
          </p>
          <p className="mt-2.5 text-[13.5px] text-(--ap-muted)">Ratings are the client&rsquo;s view. Follow up on any &ldquo;Needs work&rdquo;.</p>
        </div>
      </section>
      <section className="overflow-clip rounded-[20px] border border-(--ap-line) bg-(--ap-surface)">
        <div className="px-6 pt-5 pb-2"><h2 className="text-[17px] font-bold text-(--ap-ink)">Staff ratings · {periodLabel}</h2></div>
        {people.map((r) => (
          <Link key={r.personId} href={r.personId.startsWith("sample-") ? "#" : staffHref(r.personId)} className="flex min-h-[62px] items-center gap-3.5 border-t border-(--ap-line-2) px-6 py-3 transition-colors hover:bg-(--ap-tint-soft)">
            <AdminAvatar name={r.name} personId={r.personId} size={36} />
            <span className="min-w-0 flex-1">
              <b className="block truncate text-[15px] text-(--ap-ink)">{r.name}</b>
              <span className="block text-[13.5px] text-(--ap-muted)">
                {r.outletName || "Outlet not set"}
                {r.note ? <> · <i className="text-(--ap-ink-2) not-italic">&ldquo;{r.note}&rdquo;</i></> : null}
              </span>
            </span>
            <span className="flex flex-none flex-col items-end gap-1">
              <Stars n={r.overall} />
              {r.ratedBy ? <span className="text-[13px] whitespace-nowrap text-(--ap-muted)">by {r.ratedBy}</span> : null}
            </span>
          </Link>
        ))}
      </section>
    </div>
  );
}

/** The average overall rating for the tile row on phones ("–" when there is none). */
export function ratingText(load: Load): string {
  if (load.status !== "ready") return "–";
  const people = latestPerPerson(load.items);
  return people.length ? (people.reduce((n, r) => n + r.overall, 0) / people.length).toFixed(1) : "–";
}

/** Stage 3 phone: the same feedback in the approved pieces (pa-kv rows, pa-row with the badge on the right). */
export function PhoneFeedback({ load, periodLabel }: { load: Load; periodLabel: string }) {
  if (load.status === "loading") return <div className="ap-shimmer h-[160px] rounded-[20px]" role="status" aria-busy="true" aria-label="Loading client feedback" />;
  if (load.status !== "ready") return <div className="pa-card"><p className="pa-empty">{load.status === "restricted" ? "Your account cannot see this client's feedback." : "We could not load the client's ratings. Please try again."}</p></div>;
  const people = latestPerPerson(load.items);
  if (!people.length) return <div className="pa-card"><p className="pa-empty">No ratings for {periodLabel.toLowerCase()} yet. The client rates their staff once a month in the Client app.</p></div>;
  return (
    <>
      <div className="pa-cap mt-2" style={{ marginBottom: -4 }}>Client feedback · {people.length} staff rated</div>
      <div className="pa-card overflow-hidden">
        {AREAS.map((a) => {
          const c = { great: 0, good: 0, needs_work: 0 } as Record<Level, number>;
          for (const r of people) c[r[a.key]] += 1;
          return <div key={a.key} className="pa-kv"><span>{a.label}</span><b>{c.great} great · {c.good} good · {c.needs_work} needs work</b></div>;
        })}
      </div>
      <div className="pa-cap mt-2" style={{ marginBottom: -4 }}>Staff ratings · {periodLabel}</div>
      <div className="pa-card overflow-hidden">
        {people.map((r) => (
          <Link key={r.personId} href={r.personId.startsWith("sample-") ? "#" : staffHref(r.personId)} className="pa-row">
            <AdminAvatar name={r.name} personId={r.personId} size={40} />
            <span className="min-w-0 flex-1">
              <span className="pa-nm block truncate">{r.name}</span>
              <span className="pa-sub block truncate">{[r.outletName, r.note ? `“${r.note}”` : ""].filter(Boolean).join(" · ")}</span>
            </span>
            <span className={`pa-chip ${r.overall >= 4 ? "ok" : r.overall >= 3 ? "wn" : "ro"}`}><span className="pa-dot" aria-hidden="true" />{r.overall} / 5</span>
          </Link>
        ))}
      </div>
    </>
  );
}
