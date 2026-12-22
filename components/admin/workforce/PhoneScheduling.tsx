"use client";

/**
 * Scheduling, PHONE only (<768px), from the approved PA_Scheduling sheet and phone pieces (pa.css):
 * client pills, week nav, ONE card of day rows (badge right, arrow), "Add a shift" as a quiet pill at the end.
 * A day opens its own page (?day=), a shift opens its own page (?shift=), week options too (?view=week).
 * No drawers for content. Presentation only: every handler and all data come from SchedulingView.
 * Desktop keeps the week roster in SchedulingView, unchanged.
 */
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { PaHead } from "@/components/admin/phone/PaHead";
import { StatusChip, type ChipTone } from "@/components/client/StatusChip";
import { addDays, dayMonth, todayISO, weekday } from "@/lib/client/format";
import type { ScopeFacets, ShiftRow, ShiftState, WeekRoster } from "@/lib/admin/workforce/types";
import { isPastShiftDate } from "@/lib/admin/workforce/lagos";
import { HistoryList, range, staffHref, stamp } from "./parts";
import { PaSeg } from "@/components/admin/phone/PaList";
import "@/components/admin/phone/pa.css";

const STATE_LABEL: Record<ShiftState, string | null> = { published: null, draft: "Draft", changed: "Changed", removing: "Removing" };

function shiftChip(s: ShiftRow): [string, ChipTone, string] {
  if (s.conflicts.length > 0) return ["Conflict", "bad", "ro"];
  const l = STATE_LABEL[s.state];
  return l ? [l, "warn", "wn"] : ["Published", "ok", "ok"];
}

function dayChip(list: ShiftRow[]): [string, ChipTone] {
  if (list.length === 0) return ["Empty", "mute"];
  const c = list.filter((s) => s.conflicts.length > 0).length;
  if (c) return [`${c} ${c === 1 ? "conflict" : "conflicts"}`, "bad"];
  const u = list.filter((s) => s.state !== "published").length;
  if (u) return [`${u} not published`, "warn"];
  return ["Published", "ok"];
}

function Arrow() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="flex-none text-(--ap-faint)">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}
function Tile({ d }: { d: string }) {
  return (
    <span className="pa-tile-ic" aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
    </span>
  );
}
const CAL = "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4";
const CLOCK = "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2";
const PLUS = "M12 5v14M5 12h14";
const Cap = ({ children }: { children: ReactNode }) => <div className="pa-cap" style={{ marginBottom: -6 }}>{children}</div>;

function RoundBtn({ label, d, onClick }: { label: string; d: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className="flex size-10 flex-none items-center justify-center rounded-full border border-(--ap-line) bg-(--ap-surface) text-(--ap-ink)">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={d} /></svg>
    </button>
  );
}

export function PhoneScheduling({
  roster,
  facets,
  busy,
  refreshing,
  onWeek,
  onClient,
  onOutlet,
  onAdd,
  onEdit,
  onRemove,
  onPublish,
  onUnpublish,
  onCopy,
}: {
  roster: WeekRoster;
  facets: ScopeFacets;
  busy: boolean;
  refreshing: boolean;
  onWeek: (dir: -1 | 1) => void;
  onClient: (clientId: string) => void;
  onOutlet: (outletId: string) => void;
  onAdd: (date: string) => void;
  onEdit: (s: ShiftRow) => void;
  onRemove: (s: ShiftRow) => void;
  onPublish: () => void;
  /** Omitted on a live deployment: unpublishing is not connected there yet, so the button is hidden. */
  onUnpublish?: () => void;
  onCopy: () => void;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const go = (q: string) => router.push(`${pathname}?${q}`, { scroll: true });
  const today = todayISO();
  const weekEnd = addDays(roster.weekStart, 6);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(roster.weekStart, i));
  const byDay = (d: string) => roster.shifts.filter((s) => s.date === d).sort((a, b) => a.start.localeCompare(b.start) || a.staff.name.localeCompare(b.staff.name));
  const clientId = facets.outlets.find((o) => o.id === roster.outletId)?.clientId ?? "";
  const outletOptions = facets.outlets.filter((o) => o.clientId === clientId);
  const canAdd = roster.canCreateSchedule;
  const addDate = today >= roster.weekStart && today <= weekEnd ? today : roster.weekStart;
  const showPublish = roster.canPublishSchedule && roster.unpublishedCount > 0;
  const canCopy = roster.canCreateSchedule && roster.canCopyLastWeek;
  const canUnpublish = !!onUnpublish && roster.canPublishSchedule && roster.published;
  const where = `${roster.outlet} · ${roster.client}`;

  const shiftId = params.get("shift");
  const open = shiftId ? roster.shifts.find((s) => s.id === shiftId) ?? null : null;
  if (open) {
    const [label, , tone] = shiftChip(open);
    const editable = canAdd && open.state !== "removing" && !isPastShiftDate(open.date);
    return (
      <div className="pa pa-body" style={{ gap: 12 }}>
        <h1 className="pa-h1 text-[24px]!">Shift</h1>
        <PaHead avatar={<AdminAvatar name={open.staff.name} photoUrl={open.staff.photoUrl} personId={open.staff.id} size={48} />} name={open.staff.name} sub={`${open.role} · ${open.section}`} chip={[label, tone]} />
        <Cap>Shift</Cap>
        <div className="pa-card">
          <div className="pa-kv"><span>Day</span><b>{weekday(open.date, "long")} {dayMonth(open.date)}</b></div>
          <div className="pa-kv"><span>Time</span><b>{range(open.start, open.end)}</b></div>
          <div className="pa-kv"><span>Break</span><b>{open.breakMins} min</b></div>
          <div className="pa-kv"><span>Where</span><b>{roster.outlet}</b></div>
          <div className="pa-kv"><span>Last edit</span><b>{open.lastEditedBy}, {stamp(open.lastEditedAt)}</b></div>
        </div>
        {open.conflicts.length > 0 ? (
          <div className="pa-card">
            {open.conflicts.map((c) => (
              <p key={`${c.kind}-${c.id}`} className="m-0 border-b border-(--ap-line-2) px-3.5 py-3 text-[14.5px] text-(--ap-rose) last:border-b-0">{c.label}</p>
            ))}
          </div>
        ) : null}
        {canAdd && isPastShiftDate(open.date) ? <p className="pa-sub">Past shifts can&rsquo;t be changed.</p> : null}
        <div className="pa-card overflow-hidden">
          <Link href={staffHref(open.staff.id)} className="pa-row">
            <AdminAvatar name={open.staff.name} photoUrl={open.staff.photoUrl} personId={open.staff.id} size={36} />
            <span className="min-w-0 flex-1"><span className="pa-nm block truncate">Staff profile</span></span>
            <Arrow />
          </Link>
        </div>
        {editable ? (
          <div className="flex flex-col gap-2.5 pt-1">
            <button type="button" disabled={busy} onClick={() => onEdit(open)} className="pa-pbtn">Edit or swap</button>
            <button type="button" disabled={busy} onClick={() => { router.back(); onRemove(open); }} className="pa-gbtn w-full justify-center">Cancel shift</button>
          </div>
        ) : null}
      </div>
    );
  }

  const day = params.get("day");
  if (day) {
    const list = byDay(day);
    return (
      <div className="pa pa-body" style={{ gap: 12 }}>
        <div>
          <h1 className="pa-h1 text-[24px]!">{weekday(day, "long")} {dayMonth(day)}</h1>
          <p className="pa-sub mt-1">{where}</p>
        </div>
        {list.length === 0 ? (
          <div className="pa-card"><p className="pa-empty">Nothing scheduled this day.</p></div>
        ) : (
          <div className="pa-card overflow-hidden">
            {list.map((s) => {
              const [label, chipTone] = shiftChip(s);
              return (
                <button key={s.id} type="button" className="pa-row w-full text-left" onClick={() => go(`day=${day}&shift=${encodeURIComponent(s.id)}`)}>
                  <AdminAvatar name={s.staff.name} photoUrl={s.staff.photoUrl} personId={s.staff.id} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="pa-nm block truncate">{s.staff.name}</span>
                    <span className="pa-sub block truncate">{s.role} · {range(s.start, s.end)}</span>
                  </span>
                  <StatusChip tone={chipTone}>{label}</StatusChip>
                  <Arrow />
                </button>
              );
            })}
          </div>
        )}
        {canAdd && !isPastShiftDate(day) ? (
          <button type="button" disabled={busy} className="pa-gbtn self-start" onClick={() => onAdd(day)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={PLUS} /></svg>
            Add a shift
          </button>
        ) : null}
      </div>
    );
  }

  if (params.get("view") === "week") {
    return (
      <div className="pa pa-body" style={{ gap: 12 }}>
        <div>
          <h1 className="pa-h1 text-[24px]!">Week options</h1>
          <p className="pa-sub mt-1">{dayMonth(roster.weekStart)} – {dayMonth(weekEnd)} · {where}</p>
        </div>
        <div className="pa-card">
          <div className="pa-kv"><span>Status</span><b>{roster.unpublishedCount > 0 ? `${roster.unpublishedCount} not published` : roster.published ? "Published" : "Nothing to publish"}</b></div>
          <div className="pa-kv"><span>Created</span><b>{roster.createdBy}, {stamp(roster.createdAt)}</b></div>
          <div className="pa-kv"><span>Last edit</span><b>{roster.lastEditedBy}, {stamp(roster.lastEditedAt)}</b></div>
          <div className="pa-kv"><span>Published</span><b>{roster.lastPublishedAt ? `${roster.lastPublishedBy}, ${stamp(roster.lastPublishedAt)}` : "Never"}</b></div>
        </div>
        {roster.unpublishedCount > 0 ? <p className="pa-sub">Staff can&rsquo;t see unpublished changes until you publish.</p> : null}
        {!roster.canPublishSchedule ? <p className="pa-sub">Your account can prepare the roster but not publish it. Ask an HR Manager to publish.</p> : null}
        <Cap>Activity</Cap>
        <div className="pa-card px-3.5 py-3"><HistoryList history={roster.history} empty="Nothing has happened to this week yet." /></div>
        {showPublish || canCopy || canUnpublish ? (
          <div className="flex flex-col gap-2.5 pt-1">
            {showPublish ? <button type="button" disabled={busy} onClick={() => { router.back(); onPublish(); }} className="pa-pbtn">Publish week</button> : null}
            {canCopy ? <button type="button" disabled={busy} onClick={() => { router.back(); onCopy(); }} className="pa-gbtn w-full justify-center">Copy last week</button> : null}
            {canUnpublish ? <button type="button" disabled={busy} onClick={() => { router.back(); onUnpublish?.(); }} className="pa-gbtn w-full justify-center">Unpublish week</button> : null}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div data-sched-phone="" className={`pa pa-body ${refreshing ? "bv-refreshing" : ""}`} style={{ gap: 12 }} aria-busy={refreshing}>
      {/* Client = the sliding bar (up to 4), outlet = the ONE pill row (locked 2026-12-21: never two pill rows). */}
      {facets.clients.length > 1 && facets.clients.length <= 4 ? (
        <PaSeg label="Client" value={clientId} onChange={onClient} options={facets.clients.map((c): [string, string] => [c.id, c.name])} />
      ) : facets.clients.length > 4 ? (
        <label className="pa-search">
          <span className="sr-only">Client</span>
          <select value={clientId} onChange={(e) => onClient(e.target.value)} className="w-full bg-transparent text-[15px] font-semibold text-(--ap-ink) outline-none">
            {facets.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      ) : null}
      {outletOptions.length > 1 ? (
        <div role="group" aria-label="Outlet" className="pa-pills">
          {outletOptions.map((o) => (
            <button key={o.id} type="button" className="pa-pill" aria-pressed={o.id === roster.outletId} onClick={() => onOutlet(o.id)}>{o.name}</button>
          ))}
        </div>
      ) : null}
      <div className="flex items-center gap-2">
        <RoundBtn label="Previous week" d="M15 6l-6 6 6 6" onClick={() => onWeek(-1)} />
        <b className="flex-1 text-center text-[16px] text-(--ap-ink)">{dayMonth(roster.weekStart)} – {dayMonth(weekEnd)}</b>
        <RoundBtn label="Next week" d="M9 6l6 6-6 6" onClick={() => onWeek(1)} />
      </div>
      <div className="pa-card overflow-hidden">
        {weekDays.map((d) => {
          const list = byDay(d);
          const [label, chipTone] = dayChip(list);
          return (
            <button key={d} type="button" className="pa-row w-full text-left" onClick={() => go(`day=${d}`)}>
              <Tile d={CAL} />
              <span className="min-w-0 flex-1">
                <span className="pa-nm block truncate">{weekday(d)} {dayMonth(d)}{d === today ? " · Today" : ""}</span>
                <span className="pa-sub block truncate">{list.length === 0 ? "Nothing scheduled" : `${list.length} ${list.length === 1 ? "shift" : "shifts"}`}</span>
              </span>
              <StatusChip tone={chipTone}>{label}</StatusChip>
              <Arrow />
            </button>
          );
        })}
        <button type="button" className="pa-row w-full text-left" onClick={() => go("view=week")}>
          <Tile d={CLOCK} />
          <span className="min-w-0 flex-1">
            <span className="pa-nm block truncate">Week options</span>
            <span className="pa-sub block truncate">Publish, copy last week, activity</span>
          </span>
          <Arrow />
        </button>
      </div>
      {canAdd ? (
        <button type="button" disabled={busy} className="pa-gbtn self-start" onClick={() => onAdd(addDate)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={PLUS} /></svg>
          Add a shift
        </button>
      ) : null}
    </div>
  );
}
