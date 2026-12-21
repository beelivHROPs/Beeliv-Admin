"use client";

/**
 * Admin Calendar, PHONE only (<768px), from the approved PA_Calendar sheet and phone pieces (pa.css):
 * week nav (prev / "7 – 13 Dec" / next) with a Today pill, "Needs your attention" first, then "Coming up"
 * as ONE card of rows (tile, title, "day time · type", badge right, arrow). The actions sit at the END:
 * "Schedule an interview" and "Add plan". Same data and links as the desktop calendar.
 */
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { StatusChip } from "@/components/client/StatusChip";
import { PaArrow } from "@/components/admin/phone/PaList";
import type { CalendarEvent, CalendarEventType, CalendarTone } from "@/lib/admin/calendar/types";
import { addDays, clock, dayKey, initials, startOfDay } from "./dates";
import { onDay, prepare } from "./model";
import "@/components/admin/phone/pa.css";

const TONE_FACE: Record<CalendarTone, string> = { violet: "#8a7ab5", plum: "var(--admin-face)", green: "#5fa58a", teal: "#4f9fa0", amber: "#d08a5b", gold: "#b89a52", slate: "#8b8497", ink: "#7a6f86" };
const mondayOf = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7));
const dm = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

function RoundBtn({ label, d, onClick }: { label: string; d: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="flex size-10 flex-none items-center justify-center rounded-full border border-(--ap-line) bg-(--ap-surface) text-(--ap-ink)">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={d} /></svg>
    </button>
  );
}
const PLUS = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;

export function PhoneCalendar({ today, events, types, scheduleHref, onAddPlan }: { today: Date; events: CalendarEvent[]; types: CalendarEventType[]; scheduleHref: string; onAddPlan?: (day: Date) => void }) {
  const [from, setFrom] = useState(() => mondayOf(today));
  const all = useMemo(() => prepare(events, types), [events, types]);
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const week = days.flatMap((d) => onDay(all, d).map((x) => ({ x, d }))).sort((a, b) => a.x.s - b.x.s);
  // One event can span several days: keep its first appearance in the week.
  const seen = new Set<string>();
  const items = week.filter(({ x }) => (seen.has(x.e.id) ? false : (seen.add(x.e.id), true)));
  const needs = items.filter(({ x }) => x.e.attention);
  const rest = items.filter(({ x }) => !x.e.attention);
  const thisWeek = dayKey(from) === dayKey(mondayOf(today));

  const row = ({ x, d }: (typeof items)[number]): ReactNode => {
    const when = `${dayKey(d) === dayKey(today) ? "Today" : d.toLocaleDateString("en-GB", { weekday: "short" })}${x.allDay ? "" : ` ${clock(x.s)}`}`;
    const lead = (
      <span aria-hidden="true" className="flex size-10 flex-none items-center justify-center rounded-xl text-[13px] font-bold text-white" style={{ background: TONE_FACE[x.type.tone] }}>
        {initials(x.e.title) || "•"}
      </span>
    );
    const body = (
      <>
        {lead}
        <span className="min-w-0 flex-1">
          <span className="pa-nm block truncate">{x.e.title}</span>
          <span className="pa-sub block truncate">{[when, x.type.label, x.e.subtitle].filter(Boolean).join(" · ")}</span>
        </span>
        {x.e.attention ? <StatusChip tone="warn">Needs you</StatusChip> : x.e.status ? <StatusChip tone="ok">{x.e.status}</StatusChip> : null}
        {x.e.href ? <PaArrow /> : null}
      </>
    );
    return x.e.href ? <Link key={x.e.id} href={x.e.href} className="pa-row">{body}</Link> : <div key={x.e.id} className="pa-row">{body}</div>;
  };

  return (
    <div className="pa pa-body min-[768px]:hidden" style={{ gap: 12 }}>
      <div className="flex items-center gap-2">
        <RoundBtn label="Previous week" d="M15 6l-6 6 6 6" onClick={() => setFrom(addDays(from, -7))} />
        <b className="flex-1 text-center text-[16px] text-(--ap-ink)" aria-live="polite">{dm(days[0])} – {dm(days[6])}</b>
        <RoundBtn label="Next week" d="M9 6l6 6-6 6" onClick={() => setFrom(addDays(from, 7))} />
        {thisWeek ? null : <button type="button" className="pa-pill" aria-pressed={false} onClick={() => setFrom(mondayOf(today))}>Today</button>}
      </div>
      {needs.length > 0 ? (
        <>
          <div className="pa-cap" style={{ marginBottom: -6 }}>Needs your attention</div>
          <div className="pa-card overflow-hidden">{needs.map(row)}</div>
        </>
      ) : null}
      <div className="pa-cap" style={{ marginBottom: -6 }}>{thisWeek ? "Coming up" : "This week"}</div>
      {rest.length > 0 ? <div className="pa-card overflow-hidden">{rest.map(row)}</div> : <div className="pa-card"><p className="pa-empty">Nothing planned this week.</p></div>}
      <div className="flex flex-wrap gap-2.5">
        <Link href={scheduleHref} className="pa-gbtn">{PLUS}Schedule an interview</Link>
        {onAddPlan ? <button type="button" className="pa-gbtn" onClick={() => onAddPlan(thisWeek ? today : from)}>{PLUS}Add plan</button> : null}
      </div>
    </div>
  );
}
