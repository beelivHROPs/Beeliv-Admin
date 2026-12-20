"use client";

/**
 * One attendance record: facts, any pending correction, and the activity
 * history. HR can REQUEST a correction (reason required, confirmed through
 * confirmAction); the request is recorded in the history and the times stay as
 * recorded until it is processed. Who may correct, and who processes the
 * request, needs Beeliv confirmation. Hiding a button is presentation only;
 * the backend re-checks every write.
 * Reused: confirmAction, EmptyState, ErrorPanel, Disc, NoticeBanner (interviews), StatusChip.
 */
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { NoticeBanner, type Notice } from "@/components/admin/interviews/ui";
import { COVER_ROUND, PhoneDetailHead } from "@/components/admin/PhoneDetail";
import { ActionsMenu } from "@/components/admin/applicants/ActionsMenu";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { TimePicker } from "@/components/admin/TimePicker";
import { ChevronLeft, Clock3, Pencil } from "@/components/applicant/icons";
import { DETAIL_TITLE } from "@/components/applicant/primitives";
import { Disc } from "@/components/admin/overview/Disc";
import { requestCorrection, useAttendanceRecord } from "@/lib/admin/workforce/hooks";
import type { AttendanceDetail as Detail } from "@/lib/admin/workforce/types";
import { formatClock, fullDay } from "@/lib/client/format";
import { ATTENDANCE_HREF, AttendanceStatusChip, CARD, DT, Field, FieldError, FlagChips, H2, HistoryList, LABEL, SHEET_BTN, Sheet, StaffCell, clockOf, range, stamp } from "./parts";
import { DetailSkeleton, EmptyCard } from "./states";
import { ErrorPanel } from "@/components/staff/ErrorPanel";
import { RestrictedPanel } from "@/components/admin/interviews/ui";

/** Phone shows the sheet's five shift facts; client and status are already in the head card. */
const PHONE_HIDDEN_ROWS = new Set(["Client", "Status", "Reference"]);

export function AttendanceDetail({ id }: { id: string }) {
  const live = useAttendanceRecord(id);
  const [sheet, setSheet] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  if (live.status === "restricted") return <><Back /><RestrictedPanel title="Attendance record" what="This record" /></>;
  if (live.status === "error") return <><Back /><ErrorPanel title="We could not load this record" retry={live.retry} /></>;
  if (live.status === "empty") {
    return (
      <>
        <Back />
        <EmptyCard icon={Clock3} title="Record not found" description="This attendance record does not exist or is outside your access." />
      </>
    );
  }
  const d = live.data;
  if (!d) return <DetailSkeleton label="Loading attendance record" />;

  return (
    <div>
      <Back />
      <NoticeBanner notice={notice} onClose={() => setNotice(null)} />

      {/* Phone: the sheet's head card (FixAdminAttendance): photo, name, role · client, one status pill. */}
      <PhoneDetailHead menu={d.canRequestCorrection ? <ActionsMenu quiet alignEnd label="Record actions" triggerClassName={COVER_ROUND} items={[{ label: d.directCorrection ? "Correct times" : "Request a correction", onSelect: () => setSheet(true) }]} /> : undefined} visual={{ kind: "person", name: d.staff.name, photoUrl: d.staff.photoUrl, personId: d.staff.id }} title={d.staff.name} line={`${d.role} · ${d.client}`} status={<AttendanceStatusChip status={d.status} />} />
      <header className={`${CARD} mb-4 flex flex-wrap items-center gap-4 max-[767px]:hidden`}>
        <Disc icon={Clock3} className="size-12" />
        <div className="min-w-0 flex-1">
          <h1 className={`${DETAIL_TITLE} leading-tight break-words`}>{d.staff.name}</h1>
          <p className="mt-1 text-[14px] text-(--ap-muted)">
            {fullDay(d.date)}, {d.shiftLabel} shift at {d.outlet}
          </p>
        </div>
        <AttendanceStatusChip status={d.status} />
      </header>

      <div className="grid gap-4 min-[1100px]:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          {d.pendingCorrection ? (
            <section className={CARD} aria-labelledby="corr-h">
              <h2 id="corr-h" className={`${H2} mb-3`}>
                Correction requested
              </h2>
              <p className="text-[14px] text-(--ap-ink-2)">{d.pendingCorrection.reason}</p>
              <dl className="mt-3 grid grid-cols-1 gap-3 text-[14px] min-[520px]:grid-cols-3">
                <Field label="Proposed check-in" value={d.pendingCorrection.proposedCheckIn ? formatClock(d.pendingCorrection.proposedCheckIn) : "No change"} />
                <Field label="Proposed check-out" value={d.pendingCorrection.proposedCheckOut ? formatClock(d.pendingCorrection.proposedCheckOut) : "No change"} />
                <Field label="Requested" value={`${d.pendingCorrection.requestedBy}, ${stamp(d.pendingCorrection.at)}`} />
              </dl>
              <p className="mt-3 text-[13px] text-(--ap-muted)">The recorded times stay as they are until the request is processed. </p>
            </section>
          ) : null}

          {/* Prototype PA_AttRecord: the shift facts lead (label left, value right), history below. */}
          <p className="m-0 -mb-2 px-0.5 text-[12px] font-bold tracking-[.08em] text-(--ap-muted) uppercase min-[768px]:hidden" aria-hidden="true">Shift</p>
          <section className={CARD} aria-labelledby="shift-h">
            <h2 id="shift-h" className={`${H2} mb-1 max-[767px]:sr-only`}>
              Shift
            </h2>
            <dl className="divide-y divide-(--ap-line-2) text-[14.5px]">
              {(
                [
                  ["Date", fullDay(d.date)],
                  ["Shift", `${d.shiftLabel}, ${range(d.shiftStart, d.shiftEnd)}`],
                  ["Clocked in", clockOf(d.checkIn) ?? "Not recorded"],
                  ["Clocked out", clockOf(d.checkOut) ?? "Not recorded"],
                  ["Client", d.client],
                  ["Outlet", d.outlet],
                  ["Status", <AttendanceStatusChip key="s" status={d.status} />],
                  ...(d.flags.length ? ([["Flags", <FlagChips key="f" flags={d.flags} />]] as [string, ReactNode][]) : []),
                  ...(d.reference ? ([["Reference", d.reference]] as [string, ReactNode][]) : []),
                ] as [string, ReactNode][]
              ).map(([label, value]) => (
                <div key={label} className={`flex items-center justify-between gap-4 py-3 ${PHONE_HIDDEN_ROWS.has(label) ? "max-[767px]:hidden" : ""}`}>
                  <dt className="text-(--ap-muted)">{label}</dt>
                  <dd className="m-0 text-right font-semibold text-(--ap-ink)">{value}</dd>
                </div>
              ))}
            </dl>
            {d.note ? (
              <div className="mt-2 border-t border-(--ap-line-2) pt-3">
                <p className={DT}>Notes</p>
                <p className="mt-1 text-[14px] text-(--ap-ink-2)">{d.note}</p>
              </div>
            ) : null}
          </section>

          <p className="m-0 -mb-2 px-0.5 text-[12px] font-bold tracking-[.08em] text-(--ap-muted) uppercase min-[768px]:hidden" aria-hidden="true">History</p>
          <section className={CARD} aria-labelledby="history-h">
            <h2 id="history-h" className={`${H2} mb-3 max-[767px]:sr-only`}>
              History
            </h2>
            <HistoryList history={d.history} empty="No changes to this record." />
          </section>
        </div>

        {d.canRequestCorrection && !d.directCorrection ? <p className="m-0 text-[13px] text-(--ap-muted) min-[768px]:hidden">Corrections need Beeliv&rsquo;s confirmation first.</p> : null}
        <aside className="flex min-w-0 flex-col gap-4 max-[767px]:hidden">
          <section className={CARD} aria-label="Staff member">
            <StaffCell staff={d.staff} sub={`${d.role} · ${d.client}`} />
          </section>
          <section className={CARD} aria-labelledby="actions-h">
            <h2 id="actions-h" className={`${H2} mb-3`}>
              Actions
            </h2>
            <div className="flex flex-col gap-2.5">
              {d.canRequestCorrection ? (
                <button type="button" onClick={() => setSheet(true)} className="ap-btn ap-btn-p h-11 text-white!">
                  <Pencil className="size-4" aria-hidden="true" /> {d.directCorrection ? "Correct times" : "Request a correction"}
                </button>
              ) : (
                <p className="text-[14px] text-(--ap-muted)">{d.pendingCorrection ? "A correction is already waiting on this record." : "No actions are available for this record."}</p>
              )}
              {d.canRequestCorrection && !d.directCorrection ? <p className="text-[13px] text-(--ap-muted)">Corrections need Beeliv&rsquo;s confirmation first.</p> : null}
            </div>
          </section>
        </aside>
      </div>

      {sheet ? (
        <CorrectionSheet
          d={d}
          onClose={() => setSheet(false)}
          onDone={(fresh) => {
            live.setData(fresh);
            setSheet(false);
            setNotice({ kind: "ok", text: fresh.directCorrection ? "Times corrected. The change is in the history." : "The correction request was recorded in the history." });
          }}
          onFailed={(message) => setNotice({ kind: "error", text: message ?? "We could not send the request. Nothing was changed. Please try again." })}
        />
      ) : null}
    </div>
  );
}

function CorrectionSheet({ d, onClose, onDone, onFailed }: { d: Detail; onClose: () => void; onDone: (d: Detail) => void; onFailed: (message?: string) => void }) {
  const uid = useId();
  const [inTime, setIn] = useState("");
  const [outTime, setOut] = useState("");
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  const errors: { time?: string; reason?: string } = {};
  if (!inTime && !outTime) errors.time = "Enter the check-in time, the check-out time, or both.";
  // Live: a check-out earlier than the check-in is the next morning (night shift); the server checks the shift window.
  if (inTime && outTime && (d.directCorrection ? outTime === inTime : outTime <= inTime)) errors.time = "Check-out must be after check-in.";
  if (reason.trim().length < 3) errors.reason = "A reason is required (at least 3 characters).";
  const show = (k: "time" | "reason") => (tried ? errors[k] : undefined);

  async function submit() {
    setTried(true);
    if (errors.time || errors.reason) return;
    const ok = await confirmAction({
      tone: "caution",
      title: d.directCorrection ? `Correct ${d.staff.name}'s times?` : `Request a correction for ${d.staff.name}?`,
      description: d.directCorrection ? "The attendance times change straight away. Staff and the client see it marked as corrected." : "The request is recorded; the attendance times do not change until it is processed.",
      points: ["Your reason is written to the activity history.", "Your name and the time are recorded."],
      confirmLabel: d.directCorrection ? "Correct times" : "Send request",
    });
    if (!ok) return;
    setBusy(true);
    try {
      onDone(await requestCorrection(d.id, { reason: reason.trim(), proposedCheckIn: inTime, proposedCheckOut: outTime }));
    } catch (e) {
      onFailed(d.directCorrection && e instanceof Error ? `${e.message} Nothing was changed.` : undefined);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      title={d.directCorrection ? "Correct the times" : "Request a correction"}
      description={d.directCorrection ? "Enter the right time (or both) and why. Leave a time empty to keep it." : "Say what the times should be and why. This does not change the record by itself."}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button type="button" disabled={busy} onClick={onClose} className={`ap-btn ap-btn-s ${SHEET_BTN}`}>
            Cancel
          </button>
          <button type="button" disabled={busy} onClick={() => void submit()} className={`ap-btn ap-btn-p text-white! ${SHEET_BTN}`}>
            {busy ? "Saving..." : "Continue"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor={`${uid}-i`} className={LABEL}>
              Correct check-in
            </label>
            <TimePicker id={`${uid}-i`} label="Check-in time" value={inTime} onChange={setIn} invalid={!!show("time")} />
          </div>
          <div>
            <label htmlFor={`${uid}-o`} className={LABEL}>
              Correct check-out
            </label>
            <TimePicker id={`${uid}-o`} label="Check-out time" value={outTime} onChange={setOut} invalid={!!show("time")} />
          </div>
        </div>
        <FieldError>{show("time")}</FieldError>
        <div>
          <label htmlFor={`${uid}-r`} className={LABEL}>
            Reason
          </label>
          <textarea id={`${uid}-r`} autoFocus className="ap-input" rows={4} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} aria-invalid={!!show("reason")} />
          <FieldError>{show("reason")}</FieldError>
          <p className="mt-1.5 text-[13px] text-(--ap-muted)">Required. Recorded in the history with your name and the time.</p>
        </div>
      </div>
    </Sheet>
  );
}

function Back() {
  return (
    <Link href={ATTENDANCE_HREF} className="mb-3 inline-flex h-10 max-[767px]:hidden items-center gap-1.5 text-[14px] font-semibold text-(--ap-muted) hover:text-(--ap-ink)">
      <ChevronLeft className="size-4" aria-hidden="true" /> Attendance
    </Link>
  );
}
