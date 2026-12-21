"use client";

/**
 * Client page > Performance (lead, meeting 2026-12-12): how this client's staff are doing, from the
 * attendance records that already exist (same source as Workforce > Attendance, live or preview).
 * Period: this month / last month / last 3 months. Headline numbers come from the attendance tab
 * counts; the per-staff breakdown from the rows. Nothing is estimated: a person with no records in
 * the period is not listed, and "no record" is never counted as absent (policy BH-HR-001 has no rule).
 *
 * Client feedback (the client rating their staff each month): ClientFeedback.tsx, approved board
 * DK_XClientPerformance (Client rating number + feedback bars + staff ratings).
 */
import Link from "next/link";
import { useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { StatCard } from "@/components/admin/detail/DetailKit";
import { ChevronRight, Clock3 as Clock } from "@/components/applicant/icons";
import { EmptyState } from "@/components/applicant/primitives";
import { addDays, toISODate, todayISO } from "@/lib/client/format";
import { useAttendance } from "@/lib/admin/workforce/hooks";
import type { AttendanceRow } from "@/lib/admin/workforce/types";
import { staffHref } from "@/components/admin/workforce/parts";
import { ClientFeedback, PhoneFeedback, RatingStat, ratingText, useClientRatings } from "./ClientFeedback";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import "@/components/admin/phone/pa.css";

type Period = "this-month" | "last-month" | "three-months";
const PERIODS: { key: Period; label: string }[] = [
  { key: "this-month", label: "This month" },
  { key: "last-month", label: "Last month" },
  { key: "three-months", label: "Last 3 months" },
];

function rangeFor(p: Period): { from: string; to: string } {
  const now = new Date();
  const first = (y: number, m: number) => toISODate(new Date(y, m, 1));
  if (p === "this-month") return { from: first(now.getFullYear(), now.getMonth()), to: todayISO() };
  if (p === "last-month") return { from: first(now.getFullYear(), now.getMonth() - 1), to: addDays(first(now.getFullYear(), now.getMonth()), -1) };
  return { from: first(now.getFullYear(), now.getMonth() - 2), to: todayISO() };
}

/** Records that count towards punctuality: the person was due and either came (on time / late) or did not. */
const counted = (s: AttendanceRow["status"]) => s === "present" || s === "late" || s === "absent";

type PersonStats = { id: string; name: string; photoUrl?: string | null; role: string; shifts: number; onTime: number; late: number; absent: number; leftEarly: number };

function byPerson(rows: AttendanceRow[]): PersonStats[] {
  const map = new Map<string, PersonStats>();
  for (const r of rows) {
    if (!counted(r.status)) continue;
    const p = map.get(r.staff.id) ?? { id: r.staff.id, name: r.staff.name, photoUrl: r.staff.photoUrl, role: r.role, shifts: 0, onTime: 0, late: 0, absent: 0, leftEarly: 0 };
    p.shifts += 1;
    if (r.status === "present") p.onTime += 1;
    if (r.status === "late") p.late += 1;
    if (r.status === "absent") p.absent += 1;
    if (r.flags.includes("left-early")) p.leftEarly += 1;
    map.set(r.staff.id, p);
  }
  // Most issues first, so the people who need a conversation are at the top.
  return [...map.values()].sort((a, b) => b.late + b.absent - (a.late + a.absent) || a.name.localeCompare(b.name));
}

const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : null);

export function ClientPerformance({ clientId }: { clientId: string }) {
  const [period, setPeriod] = useState<Period>("this-month");
  const { from, to } = rangeFor(period);
  const ratings = useClientRatings(clientId, from, to);
  const periodLabel = PERIODS.find((p) => p.key === period)?.label ?? "";
  const live = useAttendance({ search: "", tab: "all", from, to, clientId, outletId: "", pageSize: 2000 });
  const page = live.data;
  const phone = useIsPhone();

  const picker = phone ? (
    <div role="group" aria-label="Period" className="pa-pills">
      {PERIODS.map((p) => (
        <button key={p.key} type="button" aria-pressed={period === p.key} onClick={() => setPeriod(p.key)} className="pa-pill">
          {p.label}
        </button>
      ))}
    </div>
  ) : (
    <div role="radiogroup" aria-label="Period" className="flex flex-wrap gap-2">
      {PERIODS.map((p) => (
        <button
          key={p.key}
          type="button"
          role="radio"
          aria-checked={period === p.key}
          onClick={() => setPeriod(p.key)}
          className={`h-10 rounded-full border px-4 text-[14px] font-semibold transition-colors ${period === p.key ? "border-(--ap-violet) bg-(--ap-violet) text-white" : "border-(--ap-line) bg-(--ap-surface) text-(--ap-ink) hover:border-(--ap-violet)"}`}
        >
          {p.label}
        </button>
      ))}
    </div>
  );

  if (live.status === "loading" && !page) {
    return (
      <div>
        {picker}
        <div className="ap-shimmer mt-4 h-[240px] rounded-[20px]" role="status" aria-busy="true" aria-label="Loading performance" />
      </div>
    );
  }
  if (live.status === "error" || live.status === "restricted") {
    return (
      <div className="rounded-[20px] border border-(--ap-line) bg-(--ap-surface) p-6">
        <EmptyState icon={Clock} title="We could not load attendance" description={live.status === "restricted" ? "Your account cannot see this client's attendance." : "Please try again."} action={live.status === "error" ? <button type="button" onClick={live.retry} className="ap-btn ap-btn-s ap-btn-sm">Try again</button> : undefined} />
      </div>
    );
  }

  const tc = page?.tabCounts;
  const onTime = tc?.present ?? 0;
  const late = tc?.late ?? 0;
  const absent = tc?.absent ?? 0;
  const due = onTime + late + absent;
  const people = byPerson(page?.rows ?? []);
  const leftEarly = people.reduce((n, p) => n + p.leftEarly, 0);
  const rate = pct(onTime, due);

  // Stage 3 phone: period pills, three number tiles, the rating, feedback, then one row per person (badge-style % on the right).
  if (phone) {
    return (
      <div className="flex flex-col gap-3">
        {picker}
        {due === 0 ? (
          <div className="pa-card"><p className="pa-empty">No attendance in this period. Punctuality shows here once this client&apos;s staff sign in and out of their shifts.</p></div>
        ) : (
          <div className="grid grid-cols-4 gap-2">
            {[
              { label: "On time", value: rate === null ? "–" : `${rate}%` },
              { label: "Late", value: String(late) },
              { label: "Absent", value: String(absent) },
              { label: "Rating", value: ratingText(ratings) },
            ].map((t) => (
              <div key={t.label} className="pa-card px-1 py-3 text-center">
                <b className="block text-[22px] leading-tight text-(--ap-ink) tabular-nums">{t.value}</b>
                <span className="pa-sub block">{t.label}</span>
              </div>
            ))}
          </div>
        )}
        <PhoneFeedback load={ratings} periodLabel={periodLabel} />
        {due > 0 ? (
          <>
            <div className="pa-cap mt-2" style={{ marginBottom: -4 }}>Punctuality by staff · {people.length}</div>
            <div className="pa-card overflow-hidden">
              {people.map((p) => {
                const r = pct(p.onTime, p.shifts);
                return (
                  <Link key={p.id} href={staffHref(p.id)} className="pa-row">
                    <AdminAvatar name={p.name} photoUrl={p.photoUrl} personId={p.id} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="pa-nm block truncate">{p.name}</span>
                      <span className="pa-sub block truncate">{p.shifts} shifts · {p.late} late · {p.absent} absent</span>
                    </span>
                    <span className={`pa-chip ${r === null ? "mu" : r >= 90 ? "ok" : r >= 75 ? "wn" : "ro"}`}><span className="pa-dot" aria-hidden="true" />{r === null ? "–" : `${r}% on time`}</span>
                  </Link>
                );
              })}
            </div>
          </>
        ) : null}
        <Link href="/admin/workforce/attendance" className="pa-card pa-row">
          <span className="min-w-0 flex-1"><span className="pa-nm block truncate">All attendance</span><span className="pa-sub block truncate">Every shift in Workforce</span></span>
          <ChevronRight className="size-4 text-(--ap-muted)" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {picker}
        <Link href="/admin/workforce/attendance" className="flex items-center gap-1 text-[14px] font-bold text-(--ap-violet)">
          All attendance <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      </div>

      {due === 0 ? (
        <div className="rounded-[20px] border border-(--ap-line) bg-(--ap-surface) p-6">
          <EmptyState icon={Clock} title="No attendance in this period" description="Once this client's staff sign in and out of their shifts, their punctuality shows here." />
        </div>
      ) : null}
      {due === 0 ? <ClientFeedback load={ratings} periodLabel={periodLabel} /> : (
        <>
          <div className="dk-stats mb-5">
            <StatCard label="On time" value={rate === null ? "–" : `${rate}%`} caption={`${onTime} of ${due} shifts`} tone={rate !== null && rate >= 90 ? "ok" : "warn"} />
            <StatCard label="Late" value={late} caption={pct(late, due) !== null ? `${pct(late, due)}% of shifts` : undefined} tone={late > 0 ? "warn" : "ok"} />
            <StatCard label="Absent" value={absent} caption={absent === 1 ? "shift missed" : "shifts missed"} tone={absent > 0 ? "bad" : "ok"} />
            <RatingStat load={ratings} />
          </div>
          {leftEarly > 0 ? <p className="-mt-3 mb-4 px-1 text-[13px] text-(--ap-muted)">{leftEarly} {leftEarly === 1 ? "shift" : "shifts"} checked out before the shift ended.</p> : null}
          <ClientFeedback load={ratings} periodLabel={periodLabel} />
          <h2 className="mt-6 mb-3 text-[17px] font-bold text-(--ap-ink)">Punctuality by staff</h2>

          <div role="table" aria-label="Staff punctuality" className="overflow-clip rounded-[20px] border border-(--ap-line) bg-(--ap-surface)">
            <div role="row" className="grid grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,0.8fr))_24px] items-end gap-x-4 px-6 py-3 text-[12px] font-bold tracking-[0.08em] text-(--ap-muted) uppercase">
              <span role="columnheader">Staff · {people.length}</span>
              <span role="columnheader">Shifts</span>
              <span role="columnheader">On time</span>
              <span role="columnheader">Late</span>
              <span role="columnheader">Absent</span>
              <span role="columnheader" className="sr-only">Open</span>
            </div>
            {people.map((p) => {
              const r = pct(p.onTime, p.shifts);
              return (
                <Link
                  key={p.id}
                  role="row"
                  href={staffHref(p.id)}
                  className="grid grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,0.8fr))_24px] items-center gap-x-4 border-t border-(--ap-line-2) px-6 py-3 transition-colors hover:bg-(--ap-tint-soft)"
                >
                  <span role="cell" className="flex min-w-0 items-center gap-3">
                    <AdminAvatar name={p.name} photoUrl={p.photoUrl} personId={p.id} size={38} />
                    <span className="min-w-0 leading-tight">
                      <b className="block truncate text-[15px] text-(--ap-ink)">{p.name}</b>
                      <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted)">{p.role}</span>
                    </span>
                  </span>
                  <span role="cell" className="text-[14px] font-semibold text-(--ap-ink) tabular-nums">{p.shifts}</span>
                  <span role="cell" className="min-w-0">
                    <span className="block text-[14px] font-semibold text-(--ap-ink) tabular-nums">{r === null ? "–" : `${r}%`}</span>
                    <span className="mt-1 block h-[5px] w-full max-w-[90px] overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--ap-violet)_14%,var(--ap-surface))]" aria-hidden="true">
                      <span className="block h-full rounded-full bg-(--ap-violet)" style={{ width: `${r ?? 0}%` }} />
                    </span>
                  </span>
                  <span role="cell" className={`text-[14px] font-semibold tabular-nums ${p.late > 0 ? "text-(--ap-warn)" : "text-(--ap-muted)"}`}>{p.late}</span>
                  <span role="cell" className={`text-[14px] font-semibold tabular-nums ${p.absent > 0 ? "text-(--ap-rose)" : "text-(--ap-muted)"}`}>{p.absent}</span>
                  <ChevronRight className="size-4 text-(--ap-faint)" aria-hidden="true" />
                </Link>
              );
            })}
          </div>
          {page && page.total > page.rows.length ? (
            <p className="mt-2 px-1 text-[12px] text-(--ap-muted)">The staff list covers the latest {page.rows.length} records; the totals above cover all {page.total}.</p>
          ) : null}
        </>
      )}
    </div>
  );
}
