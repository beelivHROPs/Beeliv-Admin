"use client";

/**
 * Level 3 of the Staff record (spec 28.3): the detail sections. Desktop shows one at a time under the tab row;
 * phones open the same panels one at a time from folded rows. Attendance / Schedule / Leave are read-only shells
 * with sample rows. Every list shows 5 rows, then Show more. Restricted values stay masked exactly as the data
 * layer returns them.
 */
import { usesAnnualLeave } from "@/lib/shared/leave-types";
import { useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { SensitiveValue } from "@/components/admin/SensitiveValue";
import { ArrowRight, Check, Clock3, Files, LockKeyhole, Plus, X } from "@/components/applicant/icons";
import { ShieldAlert } from "@/components/client/icons";
import { EmptyState } from "@/components/applicant/primitives";
import { StatusChip } from "@/components/client/StatusChip";
import { applicantHref } from "@/lib/admin/links";
import { formatDate, formatDateShort } from "@/lib/applicant/time";
import type { StaffDetail } from "@/lib/admin/staff/types";
import type { AnnualLeaveBalance, StaffLeaveHistory } from "@/lib/admin/workforce/types";
import { textInScope } from "@/lib/admin/scope";
import { dayMonth } from "@/lib/client/format";
import { FieldError, LABEL, LeaveStatusChip, SHEET_BTN, Sheet } from "@/components/admin/workforce/parts";
import { setLeaveAllowance, type Live } from "@/lib/admin/workforce/hooks";
import { toast } from "@/components/ui/toast";
import { DataTable } from "./DataTable";
import { AttendanceDetailsSheet } from "@/components/admin/workforce/AttendanceDetailsSheet";
import { LiveStaffDocumentRows } from "./LiveStaffDocumentsView";
import { orgRecordsMode } from "@/lib/admin/org-records/mode";
import { DocStateChip, documentViewerHref, NeedsConfirmation, reassignHref } from "./parts";
import { DCard, LINK_BTN, Pill, PillRow, Rows, isAwaiting, useFive, type PillTone } from "./detail-kit";

/** Plain words for why full sensitive values did not open (lib/server/staff-sensitive.ts). Never a value. */
const WHY_TEXT: Record<string, string> = {
  no_key: "the decryption key is not set on the Admin server",
  key_not_here: "the Admin server has a different key from Talent",
  open_failed: "the Admin key does not match the one Talent used",
  no_access: "your role or client scope does not allow it",
  db_error: "the database returned an error",
  not_opened: "unknown reason",
};

/** "payroll" is live only (StaffDetailView hides it in the preview). */
export type TabKey = "overview" | "attendance" | "schedule" | "leave" | "payroll" | "training" | "documents" | "agreements" | "warnings" | "history";

const dash = <span className="text-(--ap-muted)">-</span>;
const ATT_TONE = { Present: "ok", Late: "warn", Absent: "bad", "On leave": "info" } as const;
const ATT_PILL: Record<string, PillTone> = { Present: "ok", Late: "wt", Absent: "bad", "On leave": "info" };

/** Next upcoming shift (or the first one on record). */
export const nextShiftOf = (s: StaffDetail) => {
  const now = Date.now();
  const sorted = [...s.schedule].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.find((x) => new Date(x.date).getTime() >= now - 86_400_000) ?? null;
};

/* ---------- Overview ---------- */

/**
 * `board` (desktop DETAIL board): the assignment, contact and activity cards move to the page's own
 * "Work details" and "History" cards, so only the remaining cards show here, in one column.
 */
export function OverviewPanel({ s, goTab, board = false }: { s: StaffDetail; goTab: (k: TabKey) => void; board?: boolean }) {
  const cur = s.assignments.find((a) => a.status === "current");
  const next = nextShiftOf(s);
  const latest = [...s.attendance].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  const r = s.recruitment;
  const recent = [...s.activity].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5);
  const awaiting = isAwaiting(s);

  return (
    <div className={board ? "dk-legacy" : "@container"}>
      <div className={board ? "flex flex-col gap-[22px]" : "grid grid-cols-1 gap-6 @min-[760px]:grid-cols-2 @min-[760px]:items-start"}>
        <div className={`flex min-w-0 flex-col ${board ? "gap-[22px]" : "gap-6"}`}>
          {board ? null : <DCard title="Current assignment">
            {cur ? (
              <Rows rows={[{ label: "Client", value: cur.client }, { label: "Outlet", value: cur.outlet }, { label: "Role", value: cur.role }, { label: "Since", value: formatDate(cur.start) }]} />
            ) : (
              <p className="text-[14px] leading-snug text-(--ap-muted)">{awaiting ? "Approved, not placed with a client yet." : "No current assignment."}</p>
            )}
          </DCard>}

          <DCard title="Next shift" right={s.schedule.length > 0 ? <button type="button" onClick={() => goTab("schedule")} className={LINK_BTN}>Schedule</button> : null}>
            {next ? (
              <Rows rows={[{ label: "Date", value: formatDate(next.date) }, { label: "Shift", value: next.shift }, { label: "Outlet", value: next.outlet }]} />
            ) : (
              <p className="text-[14px] leading-snug text-(--ap-muted)">No upcoming shift on record.</p>
            )}
          </DCard>

          <DCard title="Latest attendance" right={s.attendance.length > 0 ? <button type="button" onClick={() => goTab("attendance")} className={LINK_BTN}>View all</button> : null}>
            {latest.length === 0 ? (
              <p className="text-[14px] leading-snug text-(--ap-muted)">No attendance on record yet.</p>
            ) : (
              <ul className="m-0 flex list-none flex-col p-0">
                {latest.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-(--ap-line-2) py-2.5 text-[14px] first:border-t-0 first:pt-0 last:pb-0">
                    <span className="min-w-0 flex-1">
                      <b className="font-semibold text-(--ap-ink)">{formatDateShort(a.date)}</b>
                      <span className="ml-2 text-(--ap-muted)">{a.shift}</span>
                    </span>
                    <Pill tone={ATT_PILL[a.state]}>{a.state}</Pill>
                  </li>
                ))}
              </ul>
            )}
          </DCard>
        </div>

        <div className={`flex min-w-0 flex-col ${board ? "gap-[22px]" : "gap-6"}`}>
          {board ? null : <DCard title="Contact and employment">
            <Rows
              rows={[
                { label: "Email", value: <span className="break-all">{s.email}</span> },
                { label: "Phone", value: s.phone },
                { label: "Employment", value: s.employmentState },
                { label: "Department", value: s.department },
                { label: "Assigned HR", value: assignedHrText(s) },
              ]}
            />
          </DCard>}

          <DCard title="Bank and next of kin">
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {s.restricted.map((m) => (
                <li key={m.label} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] bg-(--ap-tint-soft) px-3 py-2.5">
                  {m.full ? null : <LockKeyhole className="size-4 shrink-0 text-(--ap-muted)" aria-hidden="true" />}
                  <span className="text-[14px] font-bold">{m.label}</span>
                  {m.full ? (
                    <span className="text-[14px] break-words text-(--ap-ink)">{m.full}</span>
                  ) : m.label === "NIN" || m.label === "Bank account" ? (
                    <SensitiveValue label={m.label} masked={m.masked} record={`${m.label}, ${s.name}`} href={`/admin/staff/directory/${s.id}`} subject={{ kind: "staff", inScope: textInScope(s.client) }} />
                  ) : (
                    <span className="font-mono text-[14px] tracking-wider break-all" aria-label={`${m.label} hidden, masked placeholder`}>
                      {m.masked}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {(() => {
              const why = s.restricted.find((m) => !m.full && m.why)?.why;
              return why ? <p role="alert" className="m-0 mt-3 text-[13px] font-semibold text-(--ap-rose)">Full details could not be opened ({WHY_TEXT[why.startsWith("db_error") ? "db_error" : why] ?? WHY_TEXT.not_opened}). Code: {why}</p> : null;
            })()}
          </DCard>

          {s.profile ? (
            <DCard title="Personal details">
              {s.profile.personal.length === 0 ? <p className="m-0 text-[14px] text-(--ap-muted)">Not filled in yet. The staff member adds these in their Beeliv profile.</p> : null}
              {s.profile.personal.length > 0 ? <Rows rows={s.profile.personal.map((r) => ({ label: r.label, value: <span className="break-words">{r.value}</span> }))} /> : null}
            </DCard>
          ) : null}
          {s.profile ? (
            <DCard title="Work history">
              {s.profile.work.length === 0 ? <p className="m-0 text-[14px] text-(--ap-muted)">Not added</p> : null}
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {s.profile.work.map((w) => (
                  <li key={w.title} className="min-w-0 border-t border-(--ap-line-2) pt-3 first:border-t-0 first:pt-0">
                    <b className="block text-[14px] break-words">{w.title}</b>
                    {w.lines.map((l) => <span key={l} className="mt-0.5 block text-[13px] leading-snug break-words text-(--ap-muted)">{l}</span>)}
                  </li>
                ))}
              </ul>
            </DCard>
          ) : null}

          <DCard title="Recruitment history">
            {r ? (
              <p className="text-[14px] leading-snug text-(--ap-ink-2)">
                Applied for <b>{r.vacancy}</b> on {formatDate(r.appliedAt)}.{" "}
                <Link href={applicantHref(r.applicantId)} className="inline-flex items-center gap-1 font-bold text-(--ap-violet)">
                  Applicant record <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </p>
            ) : (
              <p className="text-[14px] leading-snug text-(--ap-muted)">No hiring record on file.</p>
            )}
          </DCard>

          {board ? null : <DCard title="Recent activity" right={s.activity.length > 5 ? <button type="button" onClick={() => goTab("history")} className={LINK_BTN}>View all</button> : null}>
            {recent.length === 0 ? <p className="text-[14px] text-(--ap-muted)">No activity yet.</p> : <Timeline items={recent} />}
          </DCard>}
        </div>
      </div>
    </div>
  );
}

/** "Funke Sample and 1 more authorised", or "Unassigned". */
export const assignedHrText = (s: StaffDetail) => (s.assignedHr.primary ? `${s.assignedHr.primary.name}${s.assignedHr.additional ? ` and ${s.assignedHr.additional} more authorised` : ""}` : "Unassigned");

function Timeline({ items }: { items: StaffDetail["activity"] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = items.find((a) => a.id === openId) ?? null;
  return (
    <>
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {items.map((a) => (
          <li key={a.id} className="border-l-2 border-(--ap-tint-2) text-[14px]">
            <button type="button" onClick={() => setOpenId(a.id)} aria-label={`${a.action}, details`} className="w-full rounded-r-lg py-1 pl-3.5 text-left hover:bg-(--ap-tint-soft) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ap-violet)">
              <b className="block font-semibold break-words">{a.action}</b>
              {a.to ? <span className="block break-words text-(--ap-ink-2)">{a.from ? `${a.from} to ${a.to}` : a.to}</span> : null}
              <span className="text-[13px] text-(--ap-muted)">
                {a.actor} · {formatDate(a.at)}
              </span>
            </button>
          </li>
        ))}
      </ol>
      {open ? (
        <QuickSheet title="Activity details" onClose={() => setOpenId(null)}>
          <QuickHead title={open.action} sub={formatDate(open.at)} />
          <QuickRows rows={[["By", open.actor], ...(open.from ? ([["From", open.from]] as [string, string][]) : []), ...(open.to ? ([["To", open.to]] as [string, string][]) : [])]} />
        </QuickSheet>
      ) : null}
    </>
  );
}

/* ---------- Attendance / Schedule ---------- */

export function AttendancePanel({ s, live = false }: { s: StaffDetail; live?: boolean }) {
  const { rows, more } = useFive(s.attendance);
  const [openId, setOpenId] = useState<string | null>(null);
  const openRow = s.attendance.find((r) => r.id === openId) ?? null;
  return (
    <DCard title="Attendance" hideTitleOnPhone>
      {s.attendance.length === 0 ? (
        <EmptyState icon={Clock3} title="No attendance yet" description="Check-ins show here once this person has worked a shift." />
      ) : (
        <>
          {live ? null : <NeedsConfirmation>Read-only sample rows. </NeedsConfirmation>}
          <div className="mt-3">
            <DataTable
              label="Attendance"
              heads={["Date", "Shift", "In", "Out", "State"]}
              cols="@min-[560px]:grid-cols-[1fr_1.6fr_90px_90px_100px]"
              rows={rows.map((r) => ({ key: r.id, onOpen: () => setOpenId(r.id), openLabel: `Open attendance on ${formatDateShort(r.date)}`, cells: [formatDateShort(r.date), r.shift, r.checkIn ?? dash, r.checkOut ?? dash, <StatusChip key="s" tone={ATT_TONE[r.state]}>{r.state}</StatusChip>] }))}
            />
          </div>
          {openRow ? (
            <AttendanceDetailsSheet
              a={{ personId: s.id, name: s.name, role: s.role, dateLabel: formatDate(openRow.date), shift: openRow.shift, checkIn: openRow.checkIn, checkOut: openRow.checkOut,
                statusLabel: openRow.state, tone: ATT_TONE[openRow.state], client: s.client, outlet: s.outlet, fullHref: live ? "/admin/workforce/attendance" : undefined }}
              onClose={() => setOpenId(null)}
            />
          ) : null}
          {more}
        </>
      )}
    </DCard>
  );
}

export function SchedulePanel({ s }: { s: StaffDetail }) {
  const { rows, more } = useFive(s.schedule);
  const [openId, setOpenId] = useState<string | null>(null);
  const openS = s.schedule.find((r) => r.id === openId) ?? null;
  return (
    <DCard title="Schedule" hideTitleOnPhone>
      {s.schedule.length === 0 ? (
        <EmptyState icon={Files} title="No upcoming shifts" description="Shifts set in Workforce, Scheduling show here." />
      ) : (
        <>
          <NeedsConfirmation>Read-only sample shifts. </NeedsConfirmation>
          <div className="mt-3">
            <DataTable label="Upcoming shifts (sample)" heads={["Date", "Shift", "Outlet"]} cols="@min-[560px]:grid-cols-[1fr_1.4fr_1.2fr]" rows={rows.map((r) => ({ key: r.id, onOpen: () => setOpenId(r.id), openLabel: `Shift on ${formatDateShort(r.date)}, details`, cells: [formatDateShort(r.date), r.shift, r.outlet] }))} />
          </div>
          {openS ? (
            <QuickSheet title="Shift details" onClose={() => setOpenId(null)} more={{ href: "/admin/workforce/scheduling", label: "Open scheduling" }}>
              <QuickHead title={openS.shift} sub={formatDate(openS.date)} />
              <QuickRows rows={[["Outlet", openS.outlet], ["Person", s.name]]} />
            </QuickSheet>
          ) : null}
          {more}
        </>
      )}
    </DCard>
  );
}

/* ---------- Leave ---------- */

const dayWord = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** Live only: this year's Annual leave balance. HR Manager / Head of Operations may change the person's allowance. */
function AnnualBalanceCard({ b, staffId, onSaved }: { b: AnnualLeaveBalance; staffId: string; onSaved: (b: AnnualLeaveBalance) => void }) {
  const [editing, setEditing] = useState(false);
  return (
    <DCard
      title="Annual leave"
      right={
        <div className="flex items-center gap-3">
          {b.custom ? <Pill tone="info">Custom allowance</Pill> : null}
          {b.canEdit ? (
            <button type="button" onClick={() => setEditing(true)} className={LINK_BTN}>
              Change allowance
            </button>
          ) : null}
        </div>
      }
    >
      <p className="text-[14px] text-(--ap-muted) tabular-nums">
        <b className="text-[17px] text-(--ap-ink)">{dayWord(b.left)} left</b> · {b.taken} taken · {dayWord(b.allowance)} a year
      </p>
      {b.pending > 0 ? <p className="mt-1 text-[14px] text-(--ap-muted) tabular-nums">{dayWord(b.pending)} waiting for a decision</p> : null}
      <p className="mt-2 text-[12px] text-(--ap-muted)">For {b.year}. Sick and emergency leave don&apos;t count.</p>
      {editing ? (
        <AllowanceSheet
          b={b}
          staffId={staffId}
          onClose={() => setEditing(false)}
          onSaved={(fresh) => {
            setEditing(false);
            onSaved(fresh);
          }}
        />
      ) : null}
    </DCard>
  );
}

function AllowanceSheet({ b, staffId, onClose, onSaved }: { b: AnnualLeaveBalance; staffId: string; onClose: () => void; onSaved: (b: AnnualLeaveBalance) => void }) {
  const [text, setText] = useState(String(b.allowance));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const fieldId = useId();

  async function save(days: number | null) {
    setBusy(true);
    setError(null);
    try {
      const fresh = await setLeaveAllowance(staffId, days);
      toast.add({ title: days === null ? `Allowance reset to the default (${dayWord(fresh.allowance)})` : `Allowance set to ${dayWord(fresh.allowance)} a year`, type: "success" });
      onSaved(fresh);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "The allowance wasn't changed. Please try again.");
      setBusy(false);
    }
  }
  function submit() {
    const n = Number(text);
    if (text.trim() === "" || !Number.isInteger(n) || n < 0 || n > 60) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    void save(n);
  }

  return (
    <Sheet
      title="Change allowance"
      description={`Annual leave days a year for this person. The default is ${dayWord(b.defaultDays)}.`}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button type="button" disabled={busy} onClick={onClose} className={`ap-btn ap-btn-s ${SHEET_BTN}`}>
            Cancel
          </button>
          <button type="button" disabled={busy} onClick={submit} className={`ap-btn ap-btn-p text-white! ${SHEET_BTN}`}>
            {busy ? "Saving..." : "Save"}
          </button>
        </>
      }
    >
      <label htmlFor={fieldId} className={LABEL}>
        Days a year
      </label>
      <input
        id={fieldId}
        autoFocus
        className="ap-input"
        type="number"
        inputMode="numeric"
        min={0}
        max={60}
        step={1}
        value={text}
        disabled={busy}
        aria-invalid={invalid || undefined}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") submit();
        }}
      />
      <FieldError>{invalid ? "Enter a whole number of days from 0 to 60." : null}</FieldError>
      {b.custom ? (
        <button type="button" disabled={busy} onClick={() => void save(null)} className={`${LINK_BTN} mt-3`}>
          Use the default ({dayWord(b.defaultDays)})
        </button>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 text-[13px] font-semibold text-[#C8102E]">
          {error}
        </p>
      ) : null}
    </Sheet>
  );
}

export function LeavePanel({ live, staffId }: { live: Live<StaffLeaveHistory>; staffId: string }) {
  const h = live.data;
  const [openLeave, setOpenLeave] = useState<StaffLeaveHistory["requests"][number] | null>(null);
  const { rows, more } = useFive(h?.requests ?? []);
  const annual = h?.annual ?? null;
  const card = (
    <DCard title="Leave" hideTitleOnPhone>
      {live.status === "loading" ? (
        <p className="text-[14px] text-(--ap-muted)">Loading leave...</p>
      ) : live.status === "error" || live.status === "restricted" ? (
        <p className="text-[14px] text-(--ap-muted)">
          We could not load leave history.{" "}
          <button type="button" onClick={live.retry} className="font-bold text-(--ap-violet)">
            Try again
          </button>
        </p>
      ) : !h || h.requests.length === 0 ? (
        <EmptyState icon={Files} title="No leave on record" description="Leave requests for this person show here once they exist." />
      ) : (
        <>
          {/* Live: the Annual leave card above replaces these figures (its "taken" counts Annual leave only). */}
          {annual ? null : (
          <dl className="mb-3 flex flex-wrap gap-x-10 gap-y-2">
            <div>
              <dt className="text-[12px] font-bold tracking-wide text-(--ap-muted) uppercase">Taken this year</dt>
              <dd className="mt-0.5 text-[17px] font-bold">{h.takenThisYear} {h.takenThisYear === 1 ? "day" : "days"}</dd>
            </div>
            {h.balance ? (
              <div>
                <dt className="text-[12px] font-bold tracking-wide text-(--ap-muted) uppercase">Balance</dt>
                <dd className="mt-0.5 text-[17px] font-bold">{h.balance.remaining} {h.balance.unit} left</dd>
              </div>
            ) : null}
          </dl>
          )}
          <ul className="m-0 flex list-none flex-col p-0">
            {rows.map((r) => (
              <li key={r.id} tabIndex={0} role="button" aria-label={`Open ${r.type}, ${dayMonth(r.startDate)}`} onClick={() => setOpenLeave(r)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpenLeave(r); } }} className="-mx-2 flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 max-[767px]:flex-nowrap max-[767px]:gap-x-3 rounded-xl border-t border-(--ap-line-2) px-2 py-2.5 first:border-t-0 hover:bg-(--ap-tint-soft) focus-visible:outline-2 focus-visible:outline-(--ap-violet)">
                <span className="min-w-0 flex-1 text-[14px]">
                  <b className="text-(--ap-ink) max-[767px]:block max-[767px]:truncate max-[767px]:text-[15px]">{r.type}</b>
                  <span className="ml-2 text-(--ap-muted) tabular-nums max-[767px]:mt-0.5 max-[767px]:ml-0 max-[767px]:block max-[767px]:truncate max-[767px]:text-[13px]">
                    {dayMonth(r.startDate)}{r.endDate !== r.startDate ? ` - ${dayMonth(r.endDate)}` : ""} · {r.days} {r.days === 1 ? "day" : "days"}
                  </span>
                </span>
                <span className="flex-none"><LeaveStatusChip status={r.status} /></span>
              </li>
            ))}
          </ul>
          {more}
          {openLeave ? <LeaveSummarySheet r={openLeave} annual={annual} onClose={() => setOpenLeave(null)} /> : null}
          {h.annual === undefined ? <p className="mt-3 text-[12px] text-(--ap-muted)">Sample data. </p> : null}
        </>
      )}
    </DCard>
  );
  if (!h || !annual) return card;
  return (
    <div className="flex flex-col gap-4">
      <AnnualBalanceCard b={annual} staffId={staffId} onSaved={(fresh) => live.setData({ ...h, annual: fresh, balance: { remaining: fresh.left, unit: fresh.left === 1 ? "day" : "days" } })} />
      {card}
    </div>
  );
}

/* ---------- Training and SOPs ---------- */

type TrainFilter = "all" | "done" | "not-yet";
export function TrainingPanel({ s }: { s: StaffDetail }) {
  const [f, setF] = useState<TrainFilter>("all");
  const done = s.training.filter((t) => t.state !== "Pending");
  const notYet = s.training.filter((t) => t.state === "Pending");
  const list = f === "done" ? done : f === "not-yet" ? notYet : s.training;
  const { rows, more } = useFive(list);
  const pct = s.training.length ? done.length / s.training.length : 0;
  const [openId, setOpenId] = useState<string | null>(null);
  const open = s.training.find((t) => t.id === openId) ?? null;
  return (
    <DCard title="Training and SOPs" hideTitleOnPhone>
      {open ? (
        <QuickSheet title={open.kind === "SOP" ? "SOP details" : "Training details"} onClose={() => setOpenId(null)} more={{ href: `/admin/sops-training/${encodeURIComponent(open.id)}`, label: open.kind === "SOP" ? "Open SOP" : "Open training" }}>
          <QuickHead chip={open.state === "Pending" ? <Pill tone="wt">Not yet</Pill> : <StatusChip tone="ok">{open.state}</StatusChip>} title={open.title} sub={open.kind} />
          <QuickRows rows={[["Status", open.state === "Pending" ? "Not read yet" : open.state], ["When", open.at ? formatDate(open.at) : dash]]} />
        </QuickSheet>
      ) : null}
      {s.training.length === 0 ? (
        <EmptyState icon={Files} title="No SOPs or training assigned" description="Assigned SOPs and training show here with their completion." />
      ) : (
        <>
          <div className="mb-4">
            <p className="text-[14px] font-semibold text-(--ap-ink)">
              {done.length} of {s.training.length} completed
            </p>
            <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-(--ap-line-2)" aria-hidden="true">
              <span className={`block h-full rounded-full ${notYet.length ? "bg-[#c98a1b]" : "bg-(--admin-fill,var(--admin-primary))"}`} style={{ width: `${Math.round(pct * 100)}%` }} />
            </span>
          </div>
          <PillRow
            label="Show"
            value={f}
            onChange={setF}
            options={[
              { key: "all", label: "All", count: s.training.length },
              { key: "done", label: "Done", count: done.length },
              { key: "not-yet", label: "Not yet", count: notYet.length },
            ]}
          />
          {rows.length === 0 ? (
            <p className="mt-4 text-[14px] text-(--ap-muted)">Nothing here.</p>
          ) : (
            <ul className="m-0 mt-3 flex list-none flex-col p-0">
              {rows.map((t) => (
                <li key={t.id} className="border-t border-(--ap-line-2) first:border-t-0">
                  {/* The whole row opens its quick details; "Open SOP" there goes to the SOP page (lead 2026-12-14). */}
                  <button
                    type="button"
                    onClick={() => setOpenId(t.id)}
                    aria-label={`${t.title}, details`}
                    className="group -mx-2 flex w-[calc(100%+1rem)] flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg px-2 py-3 text-left hover:bg-(--ap-line-2) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ap-violet)"
                  >
                  <span className="min-w-0 flex-1 text-[14px]">
                    <b className="block font-semibold break-words text-(--ap-ink) group-hover:underline">{t.title}</b>
                    <span className="text-[13px] text-(--ap-muted)">{t.kind}</span>
                  </span>
                  {t.state === "Pending" ? (
                    <Pill tone="wt">Not yet</Pill>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#17803d] [html[data-admin-theme=dark]_&]:text-[#7fdcb6]">
                      <Check className="size-4" aria-hidden="true" />
                      {t.at ? formatDateShort(t.at) : t.state}
                    </span>
                  )}
                  <ArrowRight className="size-4 shrink-0 text-(--ap-muted)" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {more}
        </>
      )}
    </DCard>
  );
}

/* ---------- Documents / Agreements ---------- */

export function DocumentsPanel({ s }: { s: StaffDetail }) {
  const { rows, more } = useFive(s.documents);
  const live = orgRecordsMode() === "live";
  return (
    <DCard title="Documents" hideTitleOnPhone right={<Link href="/admin/staff/documents" className={LINK_BTN}>All staff documents</Link>}>
      {live ? (
        <LiveStaffDocumentRows reference={s.reference} name={s.name} />
      ) : s.documents.length === 0 ? (
        <EmptyState icon={Files} title="No documents yet" description="Documents show here once they are uploaded or requested." />
      ) : (
        <>
          <DataTable
            label="Staff documents"
            status={1}
            skip={[4]}
            heads={["Document", "Status", "Updated", "Reviewer", ""]}
            cols="@min-[560px]:grid-cols-[1.5fr_120px_1fr_1fr_90px]"
            rows={rows.map((d) => ({
              key: d.id,
              href: d.state === "missing" ? undefined : documentViewerHref(d.id),
              cells: [
                <b key="t">{d.type}</b>,
                <DocStateChip key="s" state={d.state} />,
                d.updatedAt ? formatDateShort(d.updatedAt) : dash,
                d.reviewer ?? dash,
                d.state === "missing" ? dash : (
                  <Link key="v" href={documentViewerHref(d.id)} className="inline-flex items-center gap-1 text-[14px] font-bold text-(--ap-violet)">
                    Open <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                ),
              ],
            }))}
          />
          {more}
        </>
      )}
    </DCard>
  );
}

export function AgreementsPanel({ s }: { s: StaffDetail }) {
  const { rows, more } = useFive(s.agreements);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = s.agreements.find((a) => a.id === openId) ?? null;
  return (
    <DCard title="Agreements" hideTitleOnPhone>
      {open ? (
        <QuickSheet title="Agreement details" onClose={() => setOpenId(null)} more={{ href: "/admin/policies", label: "Read the agreement" }}>
          <QuickHead chip={<StatusChip tone={open.state === "Accepted" ? "ok" : "warn"}>{open.state}</StatusChip>} title={open.name} sub={`Version ${open.version}`} />
          <QuickRows rows={[["State", open.state], ["Accepted", open.at ? formatDate(open.at) : dash], ["Person", s.name]]} />
          <p className="mt-3 text-[14px] text-(--ap-muted)">The full wording of the current version is in Policies.</p>
        </QuickSheet>
      ) : null}
      {s.agreements.length === 0 ? (
        <EmptyState icon={Files} title="No agreements yet" description="Agreements and consents show here once they are sent." />
      ) : (
        <>
          <DataTable
            label="Agreements and consents"
            status={2}
            heads={["Agreement", "Version", "State", "Accepted"]}
            cols="@min-[560px]:grid-cols-[1.6fr_1fr_110px_1fr]"
            rows={rows.map((a) => ({ key: a.id, onOpen: () => setOpenId(a.id), openLabel: `${a.name}, details`, cells: [<b key="n">{a.name}</b>, a.version, <StatusChip key="s" tone={a.state === "Accepted" ? "ok" : "warn"}>{a.state}</StatusChip>, a.at ? formatDateShort(a.at) : dash] }))}
          />
          {more}
        </>
      )}
    </DCard>
  );
}

/* ---------- Warnings ---------- */

/** `live`: real warnings are shown (issued from Workforce, Warnings), so the prototype's switched-off button and note are left out. */
export function WarningsPanel({ s, live = false }: { s: StaffDetail; live?: boolean }) {
  const { rows, more } = useFive(s.warnings);
  const [openId, setOpenId] = useState<string | null>(null);
  const openW = s.warnings.find((w) => w.id === openId) ?? null;
  return (
    <DCard
      title="Warnings"
      hideTitleOnPhone
      right={
        live ? undefined : (
          <button type="button" disabled aria-describedby="warn-note" className="ap-btn ap-btn-s ap-btn-sm max-[767px]:hidden">
            <Plus className="size-4" aria-hidden="true" /> Issue warning
          </button>
        )
      }
    >
      {live ? null : (
        <div id="warn-note" className="mb-3">
          <NeedsConfirmation></NeedsConfirmation>
        </div>
      )}
      {openW ? (
        <QuickSheet title="Warning details" onClose={() => setOpenId(null)} more={live ? { href: `/admin/workforce/warnings/${encodeURIComponent(openW.id)}`, label: "View full warning" } : undefined}>
          <QuickHead title={openW.title} sub={`${formatDate(openW.issuedAt)} · ${openW.issuedBy}`} />
          <p className="mt-3 text-[14px] leading-relaxed whitespace-pre-line text-(--ap-ink-2)">{openW.summary}</p>
        </QuickSheet>
      ) : null}
      {s.warnings.length === 0 ? (
        <EmptyState icon={ShieldAlert} title="No warnings" description="Warnings appear here when one is issued for this person." />
      ) : (
        <>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {rows.map((w) => (
              <li key={w.id}>
                <button type="button" onClick={() => setOpenId(w.id)} aria-label={`${w.title}, details`} className="w-full rounded-xl border border-(--ap-line) p-4 text-left hover:bg-(--ap-tint-soft) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ap-violet)">
                  <b className="block text-[15px] break-words">{w.title}</b>
                  <span className="block text-[13px] text-(--ap-muted)">
                    {formatDate(w.issuedAt)} · {w.issuedBy}
                  </span>
                  <p className="mt-1.5 line-clamp-2 text-[14px] leading-snug text-(--ap-ink-2)">{w.summary}</p>
                </button>
              </li>
            ))}
          </ul>
          {more}
        </>
      )}
    </DCard>
  );
}

/* ---------- History: assignments, hiring, activity ---------- */

export function HistoryPanel({ s }: { s: StaffDetail }) {
  const assign = useFive(s.assignments);
  const act = useFive(s.activity);
  const r = s.recruitment;
  const awaiting = isAwaiting(s);
  return (
    <div className="flex flex-col gap-6">
      <DCard
        title="Assignments"
        right={
          <Link href={reassignHref(s.id)} className="ap-btn ap-btn-s ap-btn-sm max-[767px]:hidden">
            {awaiting ? "Assign" : "Reassign"}
          </Link>
        }
      >
        {s.assignments.length === 0 ? (
          <p className="text-[14px] text-(--ap-muted)">No assignments yet.</p>
        ) : (
          <>
            <DataTable
              label="Assignment history"
              status={3}
              heads={["Client / outlet", "Role", "Dates", "Status", "Reason"]}
              cols="@min-[560px]:grid-cols-[1.3fr_1fr_1.1fr_90px_1.3fr]"
              rows={assign.rows.map((a) => ({
                key: a.id,
                cells: [
                  <span key="c">
                    <b>{a.client}</b>, {a.outlet}
                  </span>,
                  a.role,
                  <span key="d">
                    {formatDateShort(a.start)} - {a.end ? formatDateShort(a.end) : "present"}
                  </span>,
                  <StatusChip key="s" tone={a.status === "current" ? "ok" : "mute"}>
                    {a.status === "current" ? "Current" : "Ended"}
                  </StatusChip>,
                  a.reason ?? dash,
                ],
              }))}
            />
            {assign.more}
          </>
        )}
      </DCard>

      <DCard title="Hiring history">
        {r ? (
          <>
            <p className="mb-3 text-[14px] leading-snug text-(--ap-ink-2)">Same person as the original applicant record. The history is attached, not copied.</p>
            <Rows rows={[{ label: "Applicant reference", value: r.applicantReference }, { label: "Vacancy", value: r.vacancy }, { label: "Applied", value: formatDate(r.appliedAt) }]} />
            <ol className="m-0 mt-4 flex list-none flex-col gap-2 p-0">
              {r.milestones.map((m) => (
                <li key={m.id} className="border-l-2 border-(--ap-tint-2) pl-3.5 text-[14px]">
                  <b className="block font-semibold">{m.label}</b>
                  <span className="text-[13px] text-(--ap-muted)">{formatDate(m.at)}</span>
                </li>
              ))}
            </ol>
            <Link href={applicantHref(r.applicantId)} className="ap-btn ap-btn-s mt-4 h-11">
              Open original applicant record <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </>
        ) : (
          <EmptyState icon={Files} title="No hiring record on file" description="When someone is hired through a Beeliv job, their application and offer show here." />
        )}
      </DCard>

      <DCard title="Activity">
        {s.activity.length === 0 ? (
          <p className="text-[14px] text-(--ap-muted)">No activity yet.</p>
        ) : (
          <>
            <Timeline items={act.rows} />
            {act.more}
          </>
        )}
      </DCard>
    </div>
  );
}

/** One leave request from the staff record: a short summary, and the full review on the Leave page. */
function LeaveSummarySheet({ r, annual, onClose }: { r: StaffLeaveHistory["requests"][number]; annual: StaffLeaveHistory["annual"] | null; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const tab = r.status === "approved" ? "approved" : r.status === "declined" ? "declined" : r.status === "cancelled" ? "cancelled" : "pending";
  const dates = `${formatDate(r.startDate)}${r.endDate !== r.startDate ? ` – ${formatDate(r.endDate)}` : ""}`;
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Leave details">
      <button type="button" aria-label="Close details" onClick={onClose} className="absolute inset-0 bg-black/40" />
      <div className="absolute inset-y-0 right-0 flex w-[min(400px,100vw)] flex-col bg-(--ap-surface) text-(--ap-ink) shadow-2xl max-[719px]:inset-x-0 max-[719px]:top-auto max-[719px]:max-h-[85dvh] max-[719px]:w-full max-[719px]:rounded-t-2xl">
        <div className="flex items-center justify-between border-b border-(--ap-line) px-4 py-3">
          <h2 className="m-0 text-[17px] font-extrabold">Leave details</h2>
          <button type="button" autoFocus onClick={onClose} className="inline-flex size-11 items-center justify-center rounded-xl hover:bg-(--ap-line-2)" aria-label="Close details">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <div className="rounded-2xl bg-(--ap-tint-soft) p-4">
            <LeaveStatusChip status={r.status} />
            <b className="mt-2 block text-[18px]">{r.type}</b>
            <span className="text-[14px] text-(--ap-ink-2)">{dates} &middot; {r.days} {r.days === 1 ? "day" : "days"}</span>
          </div>
          {usesAnnualLeave(r.type) && annual ? (
            <p className="mt-3 text-[14px] text-(--ap-ink-2)"><b className="text-(--ap-ink)">{annual.left} days left</b> of {annual.allowance} this year.</p>
          ) : !usesAnnualLeave(r.type) ? (
            <p className="mt-3 text-[14px] text-(--ap-muted)">{r.type} does not count against the yearly allowance.</p>
          ) : null}
          <p className="mt-3 text-[14px] text-(--ap-muted)">The full request shows the reason, who decided it and the note, plus who else is off on those days.</p>
        </div>
        <div className="border-t border-(--ap-line) px-4 py-3">
          <Link href={`/admin/workforce/leave?open=${encodeURIComponent(r.id)}&tab=${tab}`} className="ap-btn ap-btn-p w-full justify-center">
            View full details
          </Link>
        </div>
      </div>
    </div>
  );
}

/* ---------- Quick details (every row in the staff tabs opens one; lead 2026-12-14) ---------- */

/** Side panel (bottom sheet on phones) with a row's short details and, when there is one, a "View more" link. */
function QuickSheet({ title, onClose, children, more }: { title: string; onClose: () => void; children: ReactNode; more?: { href: string; label: string } }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Close details" onClick={onClose} className="absolute inset-0 bg-black/40" />
      <div className="absolute inset-y-0 right-0 flex w-[min(400px,100vw)] flex-col bg-(--ap-surface) text-(--ap-ink) shadow-2xl max-[719px]:inset-x-0 max-[719px]:top-auto max-[719px]:max-h-[85dvh] max-[719px]:w-full max-[719px]:rounded-t-2xl">
        <div className="flex items-center justify-between border-b border-(--ap-line) px-4 py-3">
          <h2 className="m-0 text-[17px] font-extrabold">{title}</h2>
          <button type="button" autoFocus onClick={onClose} className="inline-flex size-11 items-center justify-center rounded-xl hover:bg-(--ap-line-2)" aria-label="Close details">
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
        {more ? (
          <div className="border-t border-(--ap-line) px-4 py-3">
            <Link href={more.href} className="ap-btn ap-btn-p w-full justify-center">
              {more.label}
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** The highlighted top block of a quick sheet: what it is, and its one-line facts. */
function QuickHead({ chip, title, sub }: { chip?: ReactNode; title: string; sub?: string }) {
  return (
    <div className="rounded-2xl bg-(--ap-tint-soft) p-4">
      {chip}
      <b className={`${chip ? "mt-2 " : ""}block text-[18px] break-words`}>{title}</b>
      {sub ? <span className="text-[14px] text-(--ap-ink-2)">{sub}</span> : null}
    </div>
  );
}

function QuickRows({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="m-0 mt-3 flex flex-col">
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-start justify-between gap-4 border-b border-(--ap-line-2) py-2.5 text-[14px] last:border-b-0">
          <dt className="text-(--ap-muted)">{k}</dt>
          <dd className="m-0 text-right font-semibold break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
