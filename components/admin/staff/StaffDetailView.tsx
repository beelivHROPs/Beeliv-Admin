"use client";

/**
 * Staff record (spec 28.3), one three-level hierarchy on desktop and phone:
 *   LEVEL 1  identity (always visible): avatar, name, ONE status, role and place, Call / Email, ONE primary action.
 *   LEVEL 2  "At a glance": up to four cards (Attendance, Leave, Training and SOPs, Documents); each opens its section.
 *   LEVEL 3  detail: desktop = pill tabs (Overview first); phone = the same sections as folded rows, one open at a time.
 * Sensitive identity / banking / next of kin appear only as masked placeholders (spec 29.4). Hiding a tab or button
 * is presentation only: the backend re-checks scope on every read.
 * Docs: docs/design-references/admin-staff-detail-2026-10-27.md.
 */
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { COVER_ROUND, PD_CTA, PhoneAction, PhoneDetailHead, PhoneStickyAction, initialsOf } from "@/components/admin/PhoneDetail";
import { ActionsMenu } from "@/components/admin/applicants/ActionsMenu";
import { Award, CalendarCheck, ChevronDown, ChevronLeft, FileCheck2, Mail, Phone, Sun, Users } from "@/components/applicant/icons";
import { useIsPhone } from "@/components/applicant/motion";
import { EmptyState, DETAIL_TITLE } from "@/components/applicant/primitives";
import { CARD } from "@/components/applicant/SectionCard";
import { ShieldAlert } from "@/components/client/icons";
import { useStaffMember } from "@/lib/admin/staff/hooks";
import type { AttendanceSample, ScheduleSample, StaffDetail } from "@/lib/admin/staff/types";
import { useStaffLeaveHistory, useStaffWarnings } from "@/lib/admin/workforce/hooks";
import { teamAccessMode } from "@/lib/admin/team-access/mode";
import { LiveSchedulePanel } from "./LiveSchedulePanel";
import { StaffPayrollPanel } from "@/components/admin/payroll/StaffPayrollPanel";
import { getSchedule, listAttendance } from "@/lib/admin/workforce/service";
import { lagosDay } from "@/lib/admin/workforce/lagos";
import { addDays, startOfWeek } from "@/lib/client/format";
import { formatDateShort } from "@/lib/applicant/time";
import { AdminState, reassignHref, STAFF_DIRECTORY_HREF, useUrlParams } from "./parts";
import { GlanceCard, Pill, StateChip, StatePhonePill, isAwaiting, metricsOf, stateOf } from "./detail-kit";
import { AgreementsPanel, AttendancePanel, DocumentsPanel, HistoryPanel, LeavePanel, nextShiftOf, OverviewPanel, SchedulePanel, TrainingPanel, WarningsPanel, type TabKey } from "./StaffPanels";

const TABS: { key: TabKey; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "attendance", label: "Attendance" },
  { key: "schedule", label: "Schedule" },
  { key: "leave", label: "Leave" },
  { key: "payroll", label: "Payroll" },
  { key: "training", label: "Training and SOPs" },
  { key: "documents", label: "Documents" },
  { key: "agreements", label: "Agreements" },
  { key: "warnings", label: "Warnings" },
  { key: "history", label: "History" },
];
/** Links made before the tabs were regrouped still land somewhere sensible. */
const LEGACY: Record<string, TabKey> = { assignment: "history", recruitment: "history", activity: "history" };
const asTab = (v: string): TabKey => (TABS.some((t) => t.key === v) ? (v as TabKey) : (LEGACY[v] ?? "overview"));

export function StaffDetailView({ id }: { id: string }) {
  const live = useStaffMember(id);
  const url = useUrlParams();
  const tabId = useId();

  return (
    <AdminState status={live.status === "empty" ? "ready" : live.status} title="Staff record" what="this staff record" retry={live.retry}>
      <Back />
      {live.status === "empty" || !live.data ? (
        <div className={`${CARD} p-6 min-[768px]:p-8`}>
          <EmptyState icon={Users} title="Staff record not found" description="This person does not exist or is outside your assigned clients and outlets." />
        </div>
      ) : (
        <Body s={live.data} tab={asTab(url.get("tab"))} setTab={(k) => url.set({ tab: k === "overview" ? undefined : k })} tabId={tabId} />
      )}
    </AdminState>
  );
}

function Back() {
  return (
    <Link href={STAFF_DIRECTORY_HREF} className="ap-hit mb-3 inline-flex items-center gap-1.5 text-[14px] font-bold text-(--ap-violet) hover:text-(--ap-plum) max-[767px]:hidden">
      <ChevronLeft className="size-4" aria-hidden="true" /> Staff Directory
    </Link>
  );
}

function Body({ s: record, tab: askedTab, setTab, tabId }: { s: StaffDetail; tab: TabKey; setTab: (k: TabKey) => void; tabId: string }) {
  // Payroll is live only: the preview has no Payroll tab (a ?tab=payroll link lands on Overview).
  const payrollLive = teamAccessMode() === "live";
  const tabs = payrollLive ? TABS : TABS.filter((t) => t.key !== "payroll");
  const tab: TabKey = askedTab === "payroll" && !payrollLive ? "overview" : askedTab;
  const phone = useIsPhone();
  const leave = useStaffLeaveHistory(record.id);
  // Live: this person's REAL warnings (day2-warnings-requests.sql), withdrawn ones left out. Preview (null): the record's own list.
  const warned = useStaffWarnings(record.id).data;
  const s: StaffDetail = warned
    ? { ...record, warnings: warned.filter((w) => w.status !== "withdrawn").map((w) => ({ id: w.id, title: `${w.type} · ${w.severity}`, issuedAt: w.issuedAt, issuedBy: w.issuedBy, summary: w.details })) }
    : record;
  const [openKey, setOpenKey] = useState<TabKey | null>(null);
  const sectionsRef = useRef<HTMLDivElement>(null);
  const liveGlance = useLiveGlance(record.id, record.reference, record.assignments.find((a) => a.status === "current")?.outletId ?? "");
  // Live: the Overview and Attendance tab read the same real attendance and shifts as the cards above.
  const sLive: StaffDetail = liveGlance ? { ...s, attendance: liveGlance.attendance, schedule: liveGlance.schedule } : s;

  const state = stateOf(s);
  const awaiting = isAwaiting(s);
  const m = metricsOf(s);
  const roleLine = [s.role, s.department].filter(Boolean).join(" · ");
  const placeLine = awaiting ? "Not placed with a client yet" : [s.client, s.outlet].filter(Boolean).join(" · ");
  const primaryLabel = awaiting ? "Assign" : "Reassign";

  /** Opens a section from a card, a chip or a menu, and brings it into view. */
  const open = (k: TabKey) => {
    if (phone) setOpenKey(k);
    else setTab(k);
    window.setTimeout(() => sectionsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
  };

  const hl = leave.data;
  const livePending = liveGlance ? (hl?.requests ?? []).filter((q) => q.status === "pending").reduce((n, q) => n + q.days, 0) : 0;
  const lv: { value: ReactNode; unit?: string; caption: string } | null =
    m.leave.pendingDays > 0 || livePending > 0
      ? { value: Math.max(m.leave.pendingDays, livePending), unit: Math.max(m.leave.pendingDays, livePending) === 1 ? "day" : "days", caption: hl?.balance ? `pending approval · ${hl.balance.remaining} ${hl.balance.unit} left` : "pending approval" }
      : hl?.balance
        ? { value: hl.balance.remaining, unit: hl.balance.unit, caption: "leave balance" }
        : hl && hl.takenThisYear > 0
          ? { value: hl.takenThisYear, unit: hl.takenThisYear === 1 ? "day" : "days", caption: "taken this year" }
          : liveGlance && hl
            ? { value: 0, unit: "days", caption: "taken this year" }
            : null;

  const nMissing = s.documents.filter((d) => d.state === "missing").length;
  const nRejected = s.documents.filter((d) => d.state === "rejected").length;
  const docIssues = m.docs.broken > 0 ? [nMissing ? `${nMissing} missing` : "", nRejected ? `${nRejected} rejected` : ""].filter(Boolean).join(", ") : m.docs.review > 0 ? `${m.docs.review} to review` : null;

  /* LEVEL 2: a card only when its data exists. */
  const la = liveGlance?.att ?? null;
  const ld = liveGlance?.docs ?? null;
  const glance = [
    la && la.counted > 0 && !(s.attendance.length > 0 && m.att.pct !== null) ? (
      <GlanceCard key="att-live" icon={CalendarCheck} tile="bg-[#2f9e5b]" title="Attendance" value={`${la.pct}%`} caption={`on time, last ${la.counted} ${la.counted === 1 ? "shift" : "shifts"}`} progress={la.pct / 100} tone={la.absent > 0 ? "warn" : "normal"} chip={la.absent > 0 ? `${la.absent} missed` : null} label={`Attendance, ${la.pct}% on time. Open attendance`} onClick={() => open("attendance")} />
    ) : null,
    // Live with no worked shifts yet: same card as localhost, honest "nothing yet" value.
    liveGlance && !(la && la.counted > 0) && !(s.attendance.length > 0 && m.att.pct !== null) ? (
      <GlanceCard key="att-none" icon={CalendarCheck} tile="bg-[#2f9e5b]" title="Attendance" value="—" caption="no shifts worked yet" label="Attendance, no shifts worked yet. Open attendance" onClick={() => open("attendance")} />
    ) : null,
    s.attendance.length > 0 && m.att.pct !== null ? (
      <GlanceCard key="att" icon={CalendarCheck} tile="bg-[#2f9e5b]" title="Attendance" value={`${m.att.pct}%`} caption={`on time, last ${m.att.counted} ${m.att.counted === 1 ? "shift" : "shifts"}`} progress={m.att.pct / 100} label={`Attendance, ${m.att.pct}% on time. Open attendance`} onClick={() => open("attendance")} />
    ) : null,
    lv ? <GlanceCard key="leave" icon={Sun} tile="bg-[#7a5cb0]" title="Leave" value={lv.value} unit={lv.unit} caption={lv.caption} label={`Leave, ${lv.value} ${lv.unit ?? ""} ${lv.caption}. Open leave`} onClick={() => open("leave")} /> : null,
    liveGlance && m.training.total === 0 ? (
      <GlanceCard key="train-none" icon={Award} tile="bg-[#c98a1b]" title="Training and SOPs" value="—" caption="no training assigned yet" label="Training and SOPs, none assigned yet. Open training" onClick={() => open("training")} />
    ) : null,
    m.training.total > 0 ? (
      <GlanceCard
        key="train"
        icon={Award}
        tile="bg-[#c98a1b]"
        title="Training and SOPs"
        value={m.training.done}
        unit={`of ${m.training.total}`}
        caption="completed"
        progress={m.training.done / m.training.total}
        tone={m.training.notYet > 0 ? "warn" : "normal"}
        chip={m.training.notYet > 0 ? `${m.training.notYet} not yet done` : null}
        label={`Training and SOPs, ${m.training.done} of ${m.training.total} completed. Open training`}
        onClick={() => open("training")}
      />
    ) : null,
    liveGlance && !(ld && ld.total > 0) && m.docs.total === 0 ? (
      <GlanceCard key="docs-none" icon={FileCheck2} tile="bg-[#5b8fd0]" title="Documents" value="—" caption="no documents uploaded yet" label="Documents, none uploaded yet. Open documents" onClick={() => open("documents")} />
    ) : null,
    ld && ld.total > 0 && m.docs.total === 0 ? (
      <GlanceCard
        key="docs-live"
        icon={FileCheck2}
        tile="bg-[#5b8fd0]"
        title="Documents"
        value={ld.valid}
        unit={`of ${ld.total}`}
        caption="verified"
        progress={ld.valid / ld.total}
        tone={ld.missing > 0 ? "bad" : ld.review > 0 ? "warn" : "normal"}
        chip={ld.missing > 0 ? `${ld.missing} missing` : ld.review > 0 ? `${ld.review} to review` : null}
        label={`Documents, ${ld.valid} of ${ld.total} verified. Open documents`}
        onClick={() => open("documents")}
      />
    ) : null,
    m.docs.total > 0 ? (
      <GlanceCard
        key="docs"
        icon={FileCheck2}
        tile="bg-[#5b8fd0]"
        title="Documents"
        value={m.docs.valid}
        unit={`of ${m.docs.total}`}
        caption="valid"
        progress={m.docs.valid / m.docs.total}
        tone={m.docs.broken > 0 ? "bad" : m.docs.review > 0 ? "warn" : "normal"}
        chip={docIssues}
        label={`Documents, ${m.docs.valid} of ${m.docs.total} valid. Open documents`}
        onClick={() => open("documents")}
      />
    ) : null,
  ].filter(Boolean);

  const warningsChip =
    s.warnings.length > 0 ? (
      <button
        type="button"
        onClick={() => open("warnings")}
        aria-label={`${s.warnings.length} ${s.warnings.length === 1 ? "warning" : "warnings"} on record. Open warnings`}
        className="inline-flex items-center gap-1 rounded-full bg-[#fde8ea] px-2.5 py-1 text-[12px] leading-none font-bold text-[#b4232c] focus-visible:ring-2 focus-visible:ring-(--ap-violet) focus-visible:outline-none [html[data-admin-theme=dark]_&]:bg-[#36172a] [html[data-admin-theme=dark]_&]:text-[#f4a9c6]"
      >
        <ShieldAlert className="size-3.5" aria-hidden="true" /> Warnings {s.warnings.length}
      </button>
    ) : null;

  const menuItems = [
    { label: "View documents", onSelect: () => open("documents") },
    { label: "View leave", onSelect: () => open("leave") },
    { label: "View history", onSelect: () => open("history") },
  ];
  const callHref = `tel:${s.phone.replace(/\s+/g, "")}`;

  const panels: Record<TabKey, ReactNode> = {
    overview: <OverviewPanel s={sLive} goTab={open} />,
    attendance: <AttendancePanel s={sLive} live={!!liveGlance} />,
    // Live: this person's real shifts at their current placement's outlet (same rosters as Scheduling). Preview: sample panel.
    schedule: teamAccessMode() === "live" ? <LiveSchedulePanel staffId={s.id} outletId={s.assignments.find((a) => a.status === "current")?.outletId ?? ""} /> : <SchedulePanel s={s} />,
    leave: <LeavePanel live={leave} staffId={s.id} />,
    // Live only: this person's pay across pay periods (payroll.sql). The preview never shows payroll figures.
    payroll: payrollLive ? <StaffPayrollPanel staffId={s.id} /> : null,
    training: <TrainingPanel s={s} />,
    documents: <DocumentsPanel s={s} />,
    agreements: <AgreementsPanel s={s} />,
    warnings: <WarningsPanel s={s} live={warned !== null} />,
    history: <HistoryPanel s={s} />,
  };

  const next = nextShiftOf(s);
  const summary: Record<TabKey, string> = {
    overview: awaiting ? "Awaiting assignment" : `${s.role} at ${s.client}`,
    attendance: m.att.pct !== null ? `${m.att.pct}% on time` : "No attendance yet",
    schedule: next ? `Next: ${formatDateShort(next.date)}, ${next.shift}` : "No upcoming shifts",
    leave: lv ? `${lv.value} ${lv.unit ?? ""} ${lv.caption}`.replace(/\s+/g, " ") : "No leave on record",
    payroll: "Pay across pay periods",
    training: m.training.total ? `${m.training.done} of ${m.training.total} completed` : "None assigned",
    documents: m.docs.total ? `${m.docs.valid} of ${m.docs.total} valid` : "No documents yet",
    agreements: s.agreements.length ? `${s.agreements.filter((a) => a.state === "Accepted").length} of ${s.agreements.length} accepted` : "None yet",
    warnings: s.warnings.length ? `${s.warnings.length} on record` : "None",
    history: `${s.assignments.length} ${s.assignments.length === 1 ? "assignment" : "assignments"}, ${s.activity.length} updates`,
  };

  return (
    <div>
      {/* LEVEL 1, phone: cover, ONE status, Call / Email, a "..." menu, ONE sticky primary action. */}
      <PhoneDetailHead
        backHref={STAFF_DIRECTORY_HREF}
        backLabel="Staff Directory"
        visual={{ kind: "initials", text: initialsOf(s.name) }}
        title={s.name}
        status={<StatePhonePill state={state} status={s.status} />}
        line={
          <>
            {roleLine ? <span className="block">{roleLine}</span> : null}
            <span className="block">{placeLine}</span>
            <span className="block break-all">{s.reference}</span>
            {warningsChip ? <span className="mt-2 block">{warningsChip}</span> : null}
          </>
        }
        actions={
          <>
            <PhoneAction href={callHref} label="Call" icon={<Phone className="size-4" aria-hidden="true" />} />
            <PhoneAction href={`mailto:${s.email}`} label="Email" icon={<Mail className="size-4" aria-hidden="true" />} />
          </>
        }
        menu={<ActionsMenu quiet alignEnd label="More actions" triggerClassName={COVER_ROUND} items={menuItems} />}
      />
      <div aria-hidden="true" className="-mx-[18px] h-3 rounded-b-[28px] bg-(--ap-surface) min-[768px]:hidden max-[380px]:-mx-3.5" />
      <PhoneStickyAction>
        <Link href={reassignHref(s.id)} className={PD_CTA}>
          {primaryLabel}
        </Link>
      </PhoneStickyAction>

      {/* LEVEL 1, desktop and tablet. */}
      <header className="ap-card mb-6 rounded-xl p-5 max-[767px]:hidden">
        <div className="flex flex-col gap-5 min-[1100px]:flex-row min-[1100px]:items-start min-[1100px]:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <AdminAvatar name={s.name} personId={s.id} staffReference={s.reference} size={72} viewable className="mt-0.5" />
            <div className="min-w-0">
              <h1 className={`${DETAIL_TITLE} leading-tight break-words`}>{s.name}</h1>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <StateChip state={state} />
                {warningsChip}
              </div>
              {roleLine ? <p className="mt-2.5 text-[15px] leading-snug break-words text-(--ap-ink-2)">{roleLine}</p> : null}
              <p className="mt-0.5 text-[15px] leading-snug break-words text-(--ap-muted)">{placeLine}</p>
              <p className="mt-1 text-[13px] break-all text-(--ap-muted)">{s.reference}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 min-[1100px]:justify-end">
            <span data-admin-detail="" hidden />
            <a href={callHref} className="ap-btn ap-btn-s h-11 px-4 text-[14px] font-semibold">
              <Phone className="size-4" aria-hidden="true" /> Call
            </a>
            <a href={`mailto:${s.email}`} className="ap-btn ap-btn-s h-11 px-4 text-[14px] font-semibold">
              <Mail className="size-4" aria-hidden="true" /> Email
            </a>
            <Link href={reassignHref(s.id)} className="ap-btn ap-btn-p h-11 px-5 text-[15px] font-semibold text-white!">
              {primaryLabel}
            </Link>
            <ActionsMenu quiet label="More actions" items={menuItems} />
          </div>
        </div>
      </header>

      {/* LEVEL 2: At a glance. */}
      {glance.length > 0 ? (
        <section aria-label="At a glance" className="mb-6 @container">
          <h2 className="mb-3 text-[13px] font-bold tracking-wide text-(--ap-muted) uppercase max-[767px]:mt-4 max-[767px]:mb-2.5 max-[767px]:text-[12px]">At a glance</h2>
          <div className="grid grid-cols-2 gap-3 @min-[880px]:grid-cols-4 @min-[880px]:gap-4">{glance}</div>
        </section>
      ) : null}

      {/* LEVEL 3: detail. */}
      <div ref={sectionsRef} className="scroll-mt-20">
        {phone ? (
          <div className="ap-card overflow-hidden rounded-[24px]">
            {tabs.map((t) => {
              const on = openKey === t.key;
              return (
                <section key={t.key} aria-label={t.label} className="border-t border-(--ap-line-2) first:border-t-0">
                  <h2 className="m-0">
                    <button type="button" aria-expanded={on} aria-controls={`${tabId}-${t.key}`} onClick={() => setOpenKey(on ? null : t.key)} className="flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left focus-visible:ring-2 focus-visible:ring-(--ap-violet) focus-visible:outline-none focus-visible:ring-inset">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[16px] leading-tight font-extrabold text-(--ap-ink)">{t.label}</span>
                        <span className="mt-0.5 block text-[13.5px] leading-snug font-normal break-words text-(--ap-muted)">{summary[t.key]}</span>
                      </span>
                      {t.key === "warnings" && s.warnings.length > 0 ? <Pill tone="bad">{s.warnings.length}</Pill> : null}
                      <ChevronDown className={`size-[18px] shrink-0 text-(--ap-muted) transition-transform ${on ? "rotate-180" : ""}`} aria-hidden="true" />
                    </button>
                  </h2>
                  {on ? (
                    <div id={`${tabId}-${t.key}`} className="px-4 pb-4">
                      {panels[t.key]}
                    </div>
                  ) : null}
                </section>
              );
            })}
          </div>
        ) : (
          <>
            <div role="tablist" aria-label="Staff sections" className="mb-6 flex flex-wrap gap-2">
              {tabs.map((t) => {
                const on = t.key === tab;
                const count = t.key === "warnings" && s.warnings.length > 0 ? s.warnings.length : null;
                return (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    id={`${tabId}-${t.key}`}
                    aria-selected={on}
                    aria-controls={`${tabId}-panel`}
                    onClick={() => setTab(t.key)}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[14px] leading-none font-semibold whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-(--ap-violet) focus-visible:ring-offset-1 focus-visible:outline-none ${on ? "border-[#8b2252] bg-[#8b2252] text-white" : "border-(--ap-line) bg-(--ap-surface) text-(--ap-ink-2) hover:bg-(--ap-line-2)"}`}
                  >
                    {t.label}
                    {count !== null ? <span className={on ? "text-white/80" : "text-(--ap-muted)"}>{count}</span> : null}
                  </button>
                );
              })}
            </div>
            <div id={`${tabId}-panel`} role="tabpanel" aria-labelledby={`${tabId}-${tab}`}>
              {panels[tab]}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Live "At a glance" numbers (lead 2026-11-25): attendance from this person's real check-ins over the last 30 days
 * (present / late / absent; shifts still to come are not counted) and documents from the real staff-document queue.
 * Preview mode returns null, so the record's own sample numbers keep driving the cards there.
 */
/** "2026-11-25T07:44:38Z" -> "8:44 AM" (Lagos). Empty when there is no time. */
function clockOf(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Africa/Lagos" });
}
/** "08:00", "16:00" -> "8:00 AM – 4:00 PM". */
function hhmm(t: string): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(t ?? "");
  if (!m) return "";
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}
function shiftRange(a: string, b: string): string {
  const x = hhmm(a), y = hhmm(b);
  return x && y ? `${x} – ${y}` : "";
}

function useLiveGlance(staffId: string, reference: string, outletId: string) {
  const live = teamAccessMode() === "live";
  const [data, setData] = useState<{ att: { pct: number; counted: number; absent: number } | null; docs: { total: number; valid: number; missing: number; review: number } | null; attendance: AttendanceSample[]; schedule: ScheduleSample[] } | null>(null);
  useEffect(() => {
    if (!live) return;
    let cancelled = false;
    const now = new Date();
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const from = iso(new Date(now.getTime() - 30 * 86_400_000));
    const STATE = { present: "Present", late: "Late", absent: "Absent", "on-leave": "On leave" } as const;
    const att = listAttendance({ search: "", tab: "all", from, to: iso(now), clientId: "", outletId: "", pageSize: 1000 })
      .then((page) => {
        const rows = page.rows.filter((row) => row.staff.id === staffId && row.status !== "not-yet");
        const mine = rows.filter((row) => row.status === "present" || row.status === "late" || row.status === "absent");
        const onTime = mine.filter((row) => row.status === "present").length;
        const list: AttendanceSample[] = rows.map((row) => ({
          id: row.id, date: row.date, shift: shiftRange(row.shiftStart, row.shiftEnd) || row.shiftLabel,
          checkIn: clockOf(row.checkIn), checkOut: clockOf(row.checkOut), state: STATE[row.status as keyof typeof STATE],
        }));
        return { glance: mine.length ? { pct: Math.round((onTime / mine.length) * 100), counted: mine.length, absent: mine.filter((row) => row.status === "absent").length } : null, list };
      })
      .catch(() => ({ glance: null, list: [] as AttendanceSample[] }));
    // Upcoming shifts at the current outlet: this week and the next three (same rosters as Scheduling).
    const week0 = startOfWeek(lagosDay());
    const shifts: Promise<ScheduleSample[]> = outletId
      ? Promise.all([0, 1, 2, 3].map((n) => getSchedule({ outletId, weekStart: addDays(week0, n * 7) }).catch(() => null)))
          .then((pages) => pages.flatMap((p) => (p?.roster && p.roster.outletId === outletId ? p.roster.shifts.filter((x) => x.staff.id === staffId && x.state !== "removing").map((x) => ({ id: x.id, date: x.date, shift: shiftRange(x.start, x.end), outlet: p.roster!.outlet })) : [])))
      : Promise.resolve([]);
    const docs = reference
      ? fetch("/api/admin/staff-documentation/hr-queue", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", cache: "no-store", body: JSON.stringify({ page: 1, pageSize: 50, state: "", search: reference.slice(0, 80) }) })
          .then(async (res) => {
            const j = (await res.json().catch(() => null)) as { ok?: boolean; value?: { items?: { reference?: string; state?: string }[] } } | null;
            const items = (j?.ok && j.value?.items ? j.value.items : []).filter((it) => it.reference === reference);
            if (!items.length) return null;
            return { total: items.length, valid: items.filter((it) => it.state === "verified").length, missing: items.filter((it) => it.state === "requested").length, review: items.filter((it) => it.state === "available").length };
          })
          .catch(() => null)
      : Promise.resolve(null);
    Promise.all([att, docs, shifts]).then(([a, d, sh]) => { if (!cancelled) setData({ att: a.glance, docs: d, attendance: a.list, schedule: sh }); });
    return () => { cancelled = true; };
  }, [live, staffId, reference, outletId]);
  return live ? (data ?? { att: null, docs: null, attendance: [], schedule: [] }) : null;
}
