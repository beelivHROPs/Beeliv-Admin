"use client";

/**
 * Desktop week roster as a staff x day grid (approved DK_ASchedule board).
 * One row per staff member at the outlet, one column per day. A shift shows as a
 * short time pill ("7-3"); morning and evening use different tints; a shift that
 * clashes with approved leave is amber. Empty days are a dashed "+" that opens the
 * shift sheet for that person and day. Phones keep PhoneScheduling.
 */
import Link from "next/link";
import { Plus, X } from "@/components/applicant/icons";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { parseDate, weekday } from "@/lib/client/format";
import { isPastShiftDate } from "@/lib/admin/workforce/lagos";
import type { PersonRef, ShiftRow, WeekRoster } from "@/lib/admin/workforce/types";
import { range, staffHref } from "./parts";

/** "07:00" -> "7", "15:30" -> "3:30" (12-hour, no suffix: the legend says which part of the day). */
function shortHour(t: string): string {
  const [h, m] = t.split(":").map(Number);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, "0")}` : String(h12);
}

const isEvening = (s: ShiftRow) => Number(s.start.split(":")[0]) >= 12;
const onLeave = (s: ShiftRow) => s.conflicts.some((c) => c.kind !== "double-booking");

const PILL_MORNING = "bg-[color-mix(in_srgb,var(--ap-violet)_12%,var(--ap-surface))] text-(--ap-violet)";
const PILL_EVENING = "bg-(--roster-eve-bg) text-(--roster-eve-ink)";
const PILL_LEAVE = "bg-(--ap-warn-bg) text-(--ap-warn)";

export function RosterGrid({
  roster,
  days,
  today,
  busy,
  onAdd,
  onEdit,
  onRemove,
}: {
  roster: WeekRoster;
  days: string[];
  today: string;
  busy: boolean;
  onAdd: (date: string, staffId: string) => void;
  onEdit: (s: ShiftRow) => void;
  onRemove: (s: ShiftRow) => void;
}) {
  // Everyone assigned to the outlet, plus anyone who has a shift this week but is no longer on the list.
  const people = new Map<string, PersonRef & { line: string }>();
  for (const p of roster.staff) people.set(p.id, { ...p, line: [p.role, p.section].filter(Boolean).join(" · ") });
  for (const s of roster.shifts) if (!people.has(s.staff.id)) people.set(s.staff.id, { ...s.staff, line: [s.role, s.section].filter(Boolean).join(" · ") });
  const rows = [...people.values()];
  const editable = roster.canCreateSchedule;

  return (
    <div className="overflow-x-auto rounded-[20px] border border-(--ap-line) bg-(--ap-surface)">
      <table className="w-full min-w-[960px] table-fixed border-collapse">
        <colgroup>
          <col className="w-[250px]" />
          {days.map((d) => (
            <col key={d} />
          ))}
        </colgroup>
        <thead>
          <tr className="border-b border-(--ap-line-2)">
            <th scope="col" className="px-6 py-3 text-left text-[12px] font-bold tracking-[0.08em] text-(--ap-muted) uppercase">
              Staff · {rows.length}
            </th>
            {days.map((d) => (
              <th key={d} scope="col" className={`px-1 py-3 text-center text-[13px] font-bold ${d === today ? "text-(--ap-violet)" : "text-(--ap-ink)"}`}>
                {weekday(d)} {parseDate(d).getDate()}
                {d === today ? " · today" : ""}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={8} className="px-6 py-8 text-center text-[14px] text-(--ap-muted)">
                No staff are assigned to this outlet yet.
              </td>
            </tr>
          ) : null}
          {rows.map((p) => (
            <tr key={p.id} className="border-t border-(--ap-line-2) first:border-t-0">
              <th scope="row" className="px-6 py-2 text-left font-normal">
                <span className="flex items-center gap-3">
                  <AdminAvatar name={p.name} photoUrl={p.photoUrl} personId={p.id} size={38} />
                  <span className="min-w-0 leading-tight">
                    <Link href={staffHref(p.id)} className="block truncate text-[15px] font-bold text-(--ap-ink) hover:text-(--ap-violet)">
                      {p.name}
                    </Link>
                    {p.line ? <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted)">{p.line}</span> : null}
                  </span>
                </span>
              </th>
              {days.map((d) => {
                const list = roster.shifts.filter((s) => s.date === d && s.staff.id === p.id);
                const past = isPastShiftDate(d);
                return (
                  <td key={d} className="px-1 py-1.5 align-middle">
                    {list.length === 0 ? (
                      editable && !past ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onAdd(d, p.id)}
                          aria-label={`Add a shift for ${p.name} on ${weekday(d, "long")} ${parseDate(d).getDate()}`}
                          className="flex h-11 w-full items-center justify-center rounded-xl border border-dashed border-(--ap-line) text-(--ap-faint) transition-colors hover:border-(--ap-violet) hover:text-(--ap-violet) focus-visible:ring-2 focus-visible:ring-(--ap-violet) focus-visible:outline-none disabled:opacity-50"
                        >
                          <Plus className="size-3.5" aria-hidden="true" />
                        </button>
                      ) : (
                        <span className="block h-11" aria-hidden="true" />
                      )
                    ) : (
                      <span className="flex flex-col gap-1">
                        {list.map((s) => (
                          <ShiftPill key={s.id} s={s} editable={editable && !past && s.state !== "removing"} busy={busy} onEdit={() => onEdit(s)} onRemove={() => onRemove(s)} />
                        ))}
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-(--ap-line-2) px-6 py-3 text-[13px] font-semibold text-(--ap-ink)">
        <Key dot="bg-(--ap-violet)" label="Morning" />
        <Key dot="bg-(--roster-eve-ink)" label="Evening" />
        <Key dot="bg-(--ap-warn-dot)" label="On approved leave" />
        <Key dot="border-2 border-(--ap-violet) bg-(--ap-surface)" label="Not published yet" />
        {editable ? <span className="font-normal text-(--ap-muted)">Click an empty day to add a shift</span> : null}
      </p>
    </div>
  );
}

function Key({ dot, label }: { dot: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true" className={`size-2.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}

function ShiftPill({ s, editable, busy, onEdit, onRemove }: { s: ShiftRow; editable: boolean; busy: boolean; onEdit: () => void; onRemove: () => void }) {
  const leave = onLeave(s);
  const tone = leave ? PILL_LEAVE : isEvening(s) ? PILL_EVENING : PILL_MORNING;
  const unpublished = s.state !== "published";
  const label = `${shortHour(s.start)}-${shortHour(s.end)}`;
  const title = [`${s.staff.name}: ${range(s.start, s.end)}`, `${s.role}, ${s.section}`, ...s.conflicts.map((c) => c.label), unpublished ? `Not published yet (${s.state})` : ""].filter(Boolean).join("\n");
  return (
    <span className="group relative block">
      <button
        type="button"
        disabled={!editable || busy}
        onClick={onEdit}
        title={title}
        aria-label={editable ? `Edit ${s.staff.name}'s shift, ${range(s.start, s.end)}` : title}
        className={`flex h-11 w-full items-center justify-center rounded-xl text-[14px] font-bold tabular-nums transition-[filter] enabled:hover:brightness-95 focus-visible:ring-2 focus-visible:ring-(--ap-violet) focus-visible:outline-none disabled:cursor-default ${tone} ${s.state === "removing" ? "line-through opacity-60" : ""} ${unpublished ? "outline-2 outline-offset-[-2px] outline-dashed outline-current/40" : ""}`}
      >
        {leave ? "Leave" : label}
      </button>
      {editable ? (
        <button
          type="button"
          disabled={busy}
          onClick={onRemove}
          aria-label={`Remove ${s.staff.name}'s shift`}
          title="Remove"
          className="absolute -top-1.5 -right-1.5 hidden size-5 items-center justify-center rounded-full border border-(--ap-line) bg-(--ap-surface) text-(--ap-muted) shadow-(--ap-shadow) group-focus-within:flex group-hover:flex hover:text-(--ap-rose)"
        >
          <X className="size-3" aria-hidden="true" />
        </button>
      ) : null}
    </span>
  );
}
