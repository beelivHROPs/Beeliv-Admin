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
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import "@/components/admin/phone/pa.css";
import { useLiveAgreements, useLiveStaffActivity, useLiveTraining } from "@/lib/admin/staff/live-training";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { COVER_ROUND, PD_CTA, PhoneAction, PhoneDetailHead, PhoneStickyAction } from "@/components/admin/PhoneDetail";
import { ActionsMenu } from "@/components/admin/applicants/ActionsMenu";
import { Award, CalendarCheck, ChevronDown, FileCheck2, FileText, Mail, MapPin, Phone, Sun, Users } from "@/components/applicant/icons";
import { CardLink, DetailBack, DetailGrid, DetailHeader, DetailTabs, DK_GHOST, DK_PRIMARY, KvCard, MetaItem, PrimaryInner, RailCard, RailRow, Timeline } from "@/components/admin/detail/DetailKit";
import { useIsPhone } from "@/components/applicant/motion";
import { EmptyState } from "@/components/applicant/primitives";
import { CARD } from "@/components/applicant/SectionCard";
import { ShieldAlert } from "@/components/client/icons";
import { useStaffMember } from "@/lib/admin/staff/hooks";
import type { AttendanceSample, ScheduleSample, StaffDetail } from "@/lib/admin/staff/types";
import { useStaffLeaveHistory, useStaffWarnings } from "@/lib/admin/workforce/hooks";
import { teamAccessMode } from "@/lib/admin/team-access/mode";
import { LiveSchedulePanel } from "./LiveSchedulePanel";
import { StaffPayrollPanel } from "@/components/admin/payroll/StaffPayrollPanel";
import { StaffPayLedger } from "@/components/admin/payroll/StaffPayLedger";
import { getSchedule, listAttendance } from "@/lib/admin/workforce/service";
import { lagosDay } from "@/lib/admin/workforce/lagos";
import { addDays, startOfWeek } from "@/lib/client/format";
import { formatDate, formatDateShort } from "@/lib/applicant/time";
import { AdminState, reassignHref, STAFF_DIRECTORY_HREF, useUrlParams } from "./parts";
import { GlanceCard, Pill, STATE_LABEL, StateChip, StatePhonePill, isAwaiting, metricsOf, stateOf } from "./detail-kit";
import { AgreementsPanel, assignedHrText, AttendancePanel, DocumentsPanel, HistoryPanel, LeavePanel, nextShiftOf, OverviewPanel, SchedulePanel, TrainingPanel, WarningsPanel, type TabKey } from "./StaffPanels";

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
const SECTION_ICON: Record<TabKey, ReactNode> = {
  overview: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20a8 8 0 0 1 16 0" />,
  attendance: <path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4" />,
  schedule: <path d="M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z" />,
  leave: <path d="M12 3v2M12 19v2M5 12H3M21 12h-2M6 6l1.5 1.5M16.5 16.5 18 18M6 18l1.5-1.5M16.5 7.5 18 6M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" />,
  payroll: <path d="M3 7h18v10H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />,
  training: <path d="M5 4h14v16H5zM9 9h6M9 13h6M9 17h3" />,
  documents: <path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />,
  agreements: <path d="M7 3h7l5 5v13H7zM14 3v5h5M10 14l2 2 4-4" />,
  warnings: <path d="M12 3 2 20h20zM12 10v4M12 17h.01" />,
  history: <path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2" />,
};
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
  return <DetailBack href={STAFF_DIRECTORY_HREF} label="Staff directory" />;
}

function Body({ s: record, tab: askedTab, setTab, tabId }: { s: StaffDetail; tab: TabKey; setTab: (k: TabKey) => void; tabId: string }) {
  // Payroll: real pay periods on live; the preview shows the same tab over sample periods (lib/admin/payroll/mock.ts).
  const tabs = TABS;
  const tab: TabKey = askedTab;
  const phone = useIsPhone();
  const leave = useStaffLeaveHistory(record.id);
  // Live: this person's REAL warnings (day2-warnings-requests.sql), withdrawn ones kept and marked (the file keeps its history). Preview (null): the record's own list.
  const warned = useStaffWarnings(record.id).data;
  // Live: SOPs that apply to this person and whether they've read / signed them (the SOP pages' own lists).
  const liveTraining = useLiveTraining(record.reference);
  // Live: which agreements this person accepted during account setup.
  const liveAgreements = useLiveAgreements(record.id);
  const liveActivity = useLiveStaffActivity(record.id);
  const base: StaffDetail = { ...record, ...(Array.isArray(liveTraining) ? { training: liveTraining } : {}), ...(Array.isArray(liveAgreements) ? { agreements: liveAgreements } : {}), ...(Array.isArray(liveActivity) ? { activity: liveActivity } : {}) };
  const s: StaffDetail = warned
    ? { ...base, warnings: warned.map((w) => ({ id: w.id, title: `${w.type} · ${w.severity}${w.status === "withdrawn" ? " · Withdrawn" : ""}`, issuedAt: w.issuedAt, issuedBy: w.issuedBy,
        summary: w.status === "withdrawn" ? [w.details, w.withdrawnReason ? `Withdrawn: ${w.withdrawnReason}` : "Withdrawn"].filter(Boolean).join("\n") : w.details })) }
    : base;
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
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const rawTab = params.get("tab");
  const open = (k: TabKey) => {
    // Phone (Stage 3): each section is its own page, pushed so the top-bar back returns to the record.
    if (phone) { router.push(`${pathname}?tab=${k}`, { scroll: true }); return; }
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
      <GlanceCard board={!phone} key="att-live" icon={CalendarCheck} tile="bg-[#2f9e5b]" title="Attendance" value={`${la.pct}%`} caption={`on time, last ${la.counted} ${la.counted === 1 ? "shift" : "shifts"}`} progress={la.pct / 100} tone={la.absent > 0 ? "warn" : "normal"} chip={la.absent > 0 ? `${la.absent} missed` : null} label={`Attendance, ${la.pct}% on time. Open attendance`} onClick={() => open("attendance")} />
    ) : null,
    // Live with no worked shifts yet: same card as localhost, honest "nothing yet" value.
    liveGlance && !(la && la.counted > 0) && !(s.attendance.length > 0 && m.att.pct !== null) ? (
      <GlanceCard board={!phone} key="att-none" icon={CalendarCheck} tile="bg-[#2f9e5b]" title="Attendance" value="—" caption="no shifts worked yet" label="Attendance, no shifts worked yet. Open attendance" onClick={() => open("attendance")} />
    ) : null,
    s.attendance.length > 0 && m.att.pct !== null ? (
      <GlanceCard board={!phone} key="att" icon={CalendarCheck} tile="bg-[#2f9e5b]" title="Attendance" value={`${m.att.pct}%`} caption={`on time, last ${m.att.counted} ${m.att.counted === 1 ? "shift" : "shifts"}`} progress={m.att.pct / 100} label={`Attendance, ${m.att.pct}% on time. Open attendance`} onClick={() => open("attendance")} />
    ) : null,
    lv ? <GlanceCard board={!phone} key="leave" icon={Sun} tile="bg-[#7a5cb0]" title="Leave" value={lv.value} unit={lv.unit} caption={lv.caption} label={`Leave, ${lv.value} ${lv.unit ?? ""} ${lv.caption}. Open leave`} onClick={() => open("leave")} /> : null,
    liveGlance && m.training.total === 0 ? (
      <GlanceCard board={!phone} key="train-none" icon={Award} tile="bg-[#c98a1b]" title="Training and SOPs" value="—" caption="no training assigned yet" label="Training and SOPs, none assigned yet. Open training" onClick={() => open("training")} />
    ) : null,
    m.training.total > 0 ? (
      <GlanceCard
        board={!phone}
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
      <GlanceCard board={!phone} key="docs-none" icon={FileCheck2} tile="bg-[#5b8fd0]" title="Documents" value="—" caption="no documents uploaded yet" label="Documents, none uploaded yet. Open documents" onClick={() => open("documents")} />
    ) : null,
    ld && ld.total > 0 && m.docs.total === 0 ? (
      <GlanceCard
        board={!phone}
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
        board={!phone}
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
  ].filter(Boolean).filter((el) => phone || !String((el as { key?: string | null }).key).startsWith("docs")); // board: 3 cards on desktop; documents sit under "Needs you" and the Documents tab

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
    overview: <div className="flex flex-col gap-6"><OverviewPanel s={sLive} goTab={open} /></div>,
    attendance: <AttendancePanel s={sLive} live={!!liveGlance} />,
    // Live: this person's real shifts at their current placement's outlet (same rosters as Scheduling). Preview: sample panel.
    schedule: teamAccessMode() === "live" ? <LiveSchedulePanel staffId={s.id} outletId={s.assignments.find((a) => a.status === "current")?.outletId ?? ""} /> : <SchedulePanel s={s} />,
    leave: <LeavePanel live={leave} staffId={s.id} />,
    // This person's pay across pay periods (payroll.sql on live; sample periods in the preview).
    payroll: <div className="flex flex-col gap-4"><StaffPayLedger staffId={s.id} /><StaffPayrollPanel staffId={s.id} /></div>,
    training: liveTraining === "loading" ? <div className="ap-shimmer h-[160px] rounded-2xl" role="status" aria-busy="true" aria-label="Loading SOPs" /> : <TrainingPanel s={s} />,
    documents: <DocumentsPanel s={s} />,
    agreements: liveAgreements === "loading" ? <div className="ap-shimmer h-[160px] rounded-2xl" role="status" aria-busy="true" aria-label="Loading agreements" /> : <AgreementsPanel s={s} />,
    warnings: <WarningsPanel s={s} live={warned !== null} />,
    history: liveActivity === "loading" ? <div className="ap-shimmer h-[160px] rounded-2xl" role="status" aria-busy="true" aria-label="Loading history" /> : <HistoryPanel s={s} />,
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

  /* Desktop Overview (approved DETAIL board): numbers and work details on the left, "Needs you" and history on the right.
     Every row comes from data already on this page; nothing is shown when there is nothing to show. */
  const cur = s.assignments.find((a) => a.status === "current");
  const pendingDays = Math.max(m.leave.pendingDays, livePending);
  const docsNeed = ld && m.docs.total === 0 ? (ld.missing > 0 ? `${ld.missing} missing` : ld.review > 0 ? `${ld.review} to review` : null) : docIssues;
  const needs = [
    awaiting ? <RailRow key="assign" icon={MapPin} title="Not placed with a client yet" sub="Assign them to a client and outlet" href={reassignHref(s.id)} /> : null,
    docsNeed ? <RailRow key="docs" icon={FileText} tone="sand" title="Documents" sub={docsNeed} onClick={() => open("documents")} /> : null,
    pendingDays > 0 ? <RailRow key="leave" icon={Sun} title="Leave request" sub={`${pendingDays} ${pendingDays === 1 ? "day" : "days"} waiting for approval`} onClick={() => open("leave")} /> : null,
    m.training.notYet > 0 ? <RailRow key="train" icon={Award} tone="sand" title="Training and SOPs" sub={`${m.training.notYet} not yet done`} onClick={() => open("training")} /> : null,
  ].filter(Boolean);
  const recentActivity = [...s.activity].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3);
  const desktopOverview = (
    <DetailGrid
      main={
        <>
          {glance.length > 0 ? <div className="dk-stats">{glance}</div> : null}
          <KvCard
            title="Work details"
            rows={[
              { label: "Client", value: cur?.client ?? (awaiting ? "Not placed yet" : "") },
              { label: "Outlet", value: cur?.outlet },
              { label: "Role", value: cur?.role ?? s.role },
              { label: "Department", value: s.department },
              { label: "Start date", value: cur ? formatDate(cur.start) : "" },
              { label: "Employment", value: s.employmentState },
              { label: "Assigned HR", value: assignedHrText(s) },
            ]}
          />
          <OverviewPanel s={sLive} goTab={open} board />
        </>
      }
      rail={
        <>
          <RailCard title="Needs you">{needs.length > 0 ? needs : <p className="dk-row dk-sub">Nothing needs you right now.</p>}</RailCard>
          <RailCard title="History" action={s.activity.length > 0 ? <CardLink onClick={() => open("history")}>All</CardLink> : null}>
            <Timeline
              empty="No activity yet."
              items={recentActivity.map((a) => ({ id: a.id, title: a.to ? `${a.action}: ${a.to}` : a.action, sub: `by ${a.actor} · ${formatDateShort(a.at)}` }))}
            />
          </RailCard>
        </>
      }
    />
  );

  // Stage 3 phone (sheet PA_StaffRec): photo, name, role · place, status; Call / Email; three numbers; one row per
  // section, each its own page (?tab=<section>); ONE primary action at the end. Desktop below is untouched.
  if (phone) {
    const label = (k: TabKey) => (k === "overview" ? "Profile" : TABS.find((t) => t.key === k)?.label ?? "");
    const tone = state === "awaiting" ? "mu" : s.status === "active" ? "ok" : s.status === "on-leave" ? "wn" : "ro";
    const statusChip = <span className={`pa-chip ${tone}`}><span className="pa-dot" aria-hidden="true" />{STATE_LABEL[state]}</span>;
    if (rawTab && TABS.some((t) => t.key === rawTab)) {
      const k = rawTab as TabKey;
      return (
        <div className="pa pa-body" style={{ gap: 12 }}>
          <div>
            <h1 className="pa-h1 text-[24px]!">{label(k)}</h1>
            <p className="pa-sub mt-1">{s.name}</p>
          </div>
          <div className="min-w-0">{panels[k]}</div>
        </div>
      );
    }
    const attPct = la ? la.pct : m.att.pct;
    const nums: { k: TabKey; value: ReactNode; label: string }[] = [
      { k: "attendance", value: attPct !== null && attPct !== undefined ? `${attPct}%` : "—", label: "Attendance" },
      { k: "leave", value: lv ? `${lv.value}${lv.unit ? ` ${lv.unit}` : ""}` : "—", label: lv?.caption === "leave balance" ? "Leave left" : lv ? "Leave" : "Leave" },
      { k: "warnings", value: s.warnings.length, label: s.warnings.length === 1 ? "Warning" : "Warnings" },
    ];
    const rowSub: Record<TabKey, string> = { ...summary, overview: "Personal details, work history, bank, next of kin" };
    return (
      <div className="pa pa-body" style={{ gap: 12 }}>
        <div className="flex flex-col items-center gap-1 text-center">
          <AdminAvatar name={s.name} personId={s.id} staffReference={s.reference} size={84} viewable />
          <h1 className="pa-h1 mt-2 text-[24px]!">{s.name}</h1>
          <span className="text-[14px] text-(--ap-muted)">{[s.role, awaiting ? "Not placed yet" : s.client].filter(Boolean).join(" · ")}</span>
          <span className="mt-1.5 flex flex-wrap justify-center gap-1.5">
            {statusChip}
            {s.warnings.length ? <span className="pa-chip ro"><span className="pa-dot" aria-hidden="true" />{s.warnings.length} {s.warnings.length === 1 ? "warning" : "warnings"}</span> : null}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <a href={callHref} className="pa-card flex h-[60px] flex-col items-center justify-center gap-1 text-[13px] font-bold text-[var(--ap-violet,var(--admin-primary))]"><Phone className="size-5" aria-hidden="true" />Call</a>
          <a href={`mailto:${s.email}`} className="pa-card flex h-[60px] flex-col items-center justify-center gap-1 text-[13px] font-bold text-[var(--ap-violet,var(--admin-primary))]"><Mail className="size-5" aria-hidden="true" />Email</a>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {nums.map((n) => (
            <button key={n.k} type="button" onClick={() => open(n.k)} className="pa-card p-3 text-center">
              <b className="block text-[22px] leading-tight text-(--ap-ink) tabular-nums">{n.value}</b>
              <span className="pa-sub block whitespace-normal!">{n.label}</span>
            </button>
          ))}
        </div>
        <div className="pa-card overflow-hidden">
          {TABS.map((t) => (
            <button key={t.key} type="button" onClick={() => open(t.key)} className="pa-row w-full text-left">
              <span className="pa-tile-ic" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{SECTION_ICON[t.key]}</svg></span>
              <span className="min-w-0 flex-1"><span className="pa-nm block truncate text-[15px]!">{label(t.key)}</span><span className="pa-sub block truncate">{rowSub[t.key]}</span></span>
              {t.key === "warnings" && s.warnings.length > 0 ? <span className="pa-chip ro flex-none"><span className="pa-dot" aria-hidden="true" />{s.warnings.length}</span> : null}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="flex-none text-(--ap-muted)"><path d="M9 6l6 6-6 6" /></svg>
            </button>
          ))}
        </div>
        <div className="pa-foot pa-foot-bare"><Link href={reassignHref(s.id)} className="pa-pbtn flex items-center justify-center">{primaryLabel}</Link></div>
      </div>
    );
  }

  return (
    <div>
      {/* LEVEL 1, phone: cover, ONE status, Call / Email, a "..." menu, ONE sticky primary action. */}
      <PhoneDetailHead
        backHref={STAFF_DIRECTORY_HREF}
        backLabel="Staff Directory"
        visual={{ kind: "person", name: s.name, personId: s.id, staffReference: s.reference }}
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

      {/* LEVEL 1, desktop and tablet (approved DETAIL board): photo, name + ONE status, one line, contact, ONE primary action. */}
      <DetailHeader
        visual={<AdminAvatar name={s.name} personId={s.id} staffReference={s.reference} size={84} viewable />}
        title={s.name}
        status={
          <>
            <StateChip state={state} />
            {warningsChip}
          </>
        }
        line={[roleLine, placeLine].filter(Boolean).join(" · ")}
        meta={
          <>
            <MetaItem icon={Mail}>{s.email}</MetaItem>
            <MetaItem icon={Phone}>{s.phone}</MetaItem>
            <MetaItem>Staff ID {s.reference}</MetaItem>
          </>
        }
        actions={
          <>
            <span data-admin-detail="" hidden />
            <a href={callHref} className={DK_GHOST}>
              <Phone className="size-4" aria-hidden="true" /> Call
            </a>
            <a href={`mailto:${s.email}`} className={DK_GHOST}>
              <Mail className="size-4" aria-hidden="true" /> Email
            </a>
            <Link href={reassignHref(s.id)} className={DK_PRIMARY}>
              <PrimaryInner label={primaryLabel} />
            </Link>
            <ActionsMenu quiet label="More actions" items={menuItems} />
          </>
        }
      />

      {/* LEVEL 2: At a glance. */}
      {phone && glance.length > 0 ? (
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
            <DetailTabs label="Staff sections" tabs={tabs.map((t) => ({ ...t, count: t.key === "warnings" ? s.warnings.length : null }))} value={tab} onChange={setTab} idBase={tabId} />
            <div id={`${tabId}-panel`} role="tabpanel" aria-labelledby={`${tabId}-${tab}`}>
              {tab === "overview" ? desktopOverview : panels[tab]}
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
