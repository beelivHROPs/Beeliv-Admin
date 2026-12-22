"use client";

/**
 * "Who's off" on phone (Leave page, Stage 3). Same data and ranges as the desktop WhoIsOff (useTimeOff), drawn with
 * the phone parts: a range line (< title >) and ONE quiet range select (no second pill row under the Leave pills),
 * "Find a person", then each day as a caption over a card of rows: photo, name, type · outlet · days, "Off"/"Taken"
 * badge on the right, arrow. A tap opens the full request on its own page (no drawer). Desktop keeps WhoIsOff.
 */
import { useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { PaArrow } from "@/components/admin/phone/PaList";
import { StatusChip } from "@/components/client/StatusChip";
import { addDays, monthYear, parseDate, periodLabel, startOfWeek, toISODate, todayISO } from "@/lib/client/format";
import { useTimeOff } from "@/lib/admin/workforce/hooks";
import type { TimeOffEntry, TimeOffResult } from "@/lib/admin/workforce/types";
import { leaveRange, useSearchCommit } from "./parts";
import "@/components/admin/phone/pa.css";

type Kind = "next7" | "week" | "month";
const KINDS: { key: Kind; label: string }[] = [
  { key: "next7", label: "Next 7 days" },
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
];
const STEP = 10;

const firstOfMonth = (d: string) => `${d.slice(0, 7)}-01`;
const shiftMonth = (first: string, n: number) => {
  const x = parseDate(first);
  return toISODate(new Date(x.getFullYear(), x.getMonth() + n, 1));
};
const lastOfMonth = (first: string) => addDays(shiftMonth(first, 1), -1);
const startFor = (kind: Kind, today: string) => (kind === "next7" ? today : kind === "week" ? startOfWeek(today) : firstOfMonth(today));

function Row({ e, taken, onOpen }: { e: TimeOffEntry; taken: boolean; onOpen: () => void }) {
  return (
    <button type="button" className="pa-row w-full text-left" onClick={onOpen}>
      <AdminAvatar name={e.staff.name} photoUrl={e.staff.photoUrl} personId={e.staff.id} size={40} />
      <span className="min-w-0 flex-1">
        <span className="pa-nm block truncate">{e.staff.name}</span>
        <span className="pa-sub block truncate">{e.type.replace(/ leave$/i, "")} · {leaveRange(e.startDate, e.endDate)} · {e.outlet}</span>
      </span>
      <StatusChip tone={taken ? "mute" : "plum"}>{taken ? "Taken" : "Off"}</StatusChip>
      <PaArrow />
    </button>
  );
}

export function PhoneWhoIsOff({ onViewRequest }: { onViewRequest: (id: string) => void }) {
  const today = todayISO();
  const [kind, setKind] = useState<Kind>("next7");
  const [anchor, setAnchor] = useState(today);
  const [shown, setShown] = useState(STEP);
  const [term, setTerm] = useState("");
  const search = useSearchCommit((v) => { setTerm(v); setShown(STEP); });

  const monthly = kind === "month";
  const from = anchor;
  const to = monthly ? lastOfMonth(anchor) : addDays(anchor, 6);
  const live = useTimeOff({ from, to, search: term });
  const [last, setLast] = useState<TimeOffResult | null>(null);
  if (live.data && live.data !== last) setLast(live.data);
  const data = live.data ?? last;

  const step = (dir: 1 | -1) => { setAnchor(monthly ? shiftMonth(anchor, dir) : addDays(anchor, 7 * dir)); setShown(STEP); };
  const past = to < today;
  const future = from > today;
  const atStart = anchor === startFor(kind, today);
  const title = monthly ? monthYear(anchor) : kind === "next7" && atStart ? "Next 7 days" : kind === "week" && atStart ? "This week" : periodLabel(from, to);
  const searching = term !== "";
  const byId = new Map((data?.entries ?? []).map((e) => [e.id, e]));
  const days = (data?.days ?? []).filter((d) => d.people.length > 0);
  const arrow = "pa-gbtn size-10! shrink-0 justify-center p-0!";

  return (
    <section aria-label="Who is off" className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <button type="button" className={arrow} aria-label={monthly ? "Previous month" : "Previous 7 days"} onClick={() => step(-1)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
        </button>
        <div className="min-w-0 flex-1 text-center">
          <h2 className="m-0 truncate text-[16px] font-bold text-(--ap-ink)" aria-live="polite">{title}</h2>
          <p className="pa-sub m-0">Approved leave only</p>
        </div>
        <button type="button" className={arrow} aria-label={monthly ? "Next month" : "Next 7 days"} onClick={() => step(1)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
        </button>
      </div>

      <div className="flex gap-2">
        <label className="pa-search relative w-[44%] shrink-0">
          <span className="sr-only">Time range</span>
          <select value={kind} onChange={(e) => { const k = e.target.value as Kind; setKind(k); setAnchor(startFor(k, today)); setShown(STEP); }} className="min-w-0 flex-1 appearance-none truncate border-0 bg-transparent pr-6 text-[15px] font-semibold text-(--ap-ink) outline-none">
            {KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
          </select>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="pointer-events-none absolute right-3.5 text-(--ap-muted)"><path d="M6 9l6 6 6-6" /></svg>
        </label>
        <label className="pa-search min-w-0 flex-1">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input type="search" value={search.text} onChange={(e) => search.onChange(e.target.value)} placeholder="Find a person" aria-label="Find a person" />
        </label>
      </div>

      {live.status === "error" || live.status === "restricted" ? (
        <div className="pa-card"><p className="pa-empty">We could not load leave for this period. <button type="button" onClick={live.retry} className="font-bold text-(--ap-violet)">Try again</button></p></div>
      ) : !data ? (
        <div className="pa-card"><p className="pa-empty">Loading…</p></div>
      ) : searching ? (
        data.entries.length === 0 ? (
          <div className="pa-card"><p className="pa-empty">No leave found for &ldquo;{term}&rdquo; in this period.</p></div>
        ) : (
          <>
            <div className="pa-card overflow-hidden">{data.entries.slice(0, shown).map((e) => <Row key={e.id} e={e} taken={e.endDate < today} onOpen={() => onViewRequest(e.id)} />)}</div>
            {data.entries.length > shown ? <button type="button" className="pa-gbtn w-full justify-center" onClick={() => setShown((n) => n + STEP)}>Show more</button> : null}
          </>
        )
      ) : days.length === 0 ? (
        <div className="pa-card"><p className="pa-empty">{past ? "No one was off in this period." : future ? "No one is booked off in this period." : "No one is off in this period."}</p></div>
      ) : (
        <>
          {days.slice(0, monthly ? shown : undefined).map((d) => {
            const label = d.date === today ? "Today" : d.date === addDays(today, 1) ? "Tomorrow" : leaveRange(d.date, d.date);
            return (
              <div key={d.date} className="flex flex-col gap-1.5">
                <span className="pa-cap flex justify-between"><span>{label}</span><span>{d.people.length} off</span></span>
                <div className="pa-card overflow-hidden">
                  {d.people.map((p) => {
                    const e = byId.get(p.requestId);
                    return e ? (
                      <Row key={p.requestId} e={e} taken={d.date < today} onOpen={() => onViewRequest(p.requestId)} />
                    ) : (
                      <button key={p.requestId} type="button" className="pa-row w-full text-left" onClick={() => onViewRequest(p.requestId)}>
                        <AdminAvatar name={p.name} photoUrl={p.photoUrl} personId={p.id} size={40} />
                        <span className="min-w-0 flex-1"><span className="pa-nm block truncate">{p.name}</span><span className="pa-sub block truncate">{p.type}</span></span>
                        <StatusChip tone={d.date < today ? "mute" : "plum"}>{d.date < today ? "Taken" : "Off"}</StatusChip>
                        <PaArrow />
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {monthly && days.length > shown ? <button type="button" className="pa-gbtn w-full justify-center" onClick={() => setShown((n) => n + STEP)}>Show more days</button> : null}
        </>
      )}
    </section>
  );
}
