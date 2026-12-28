"use client";

/**
 * Applicant 360 (spec 28.2). Header + permission-aware actions, eight tabs,
 * and a side column (Next Required Action + progress rail). Layout reflows by
 * the container width: side column beside the tabs when wide, above them when
 * not; the tab bar wraps (pills) or becomes a dropdown on phones, so nothing
 * scrolls sideways or clips.
 *
 * Hiding an action is presentation only: the capability flags come from the
 * adapter, and the backend must re-check every action and write the audit
 * history record. HR has no Approve-as-Staff action: only "Submit for approval".
 * The Head of Operations never "submits": where a selection decision is due it
 * sees "Approve selection" and "Decline" instead (capabilities come from the adapter).
 */
import Link from "next/link";
import { useId, useState } from "react";
import { Mail, Phone, Users } from "@/components/applicant/icons";
import { CardLink, DetailBack, DetailHeader, DetailTabs, DK_GHOST, DK_PRIMARY, MetaItem, NextStep, PrimaryInner, RailCard, StepBar, Timeline } from "@/components/admin/detail/DetailKit";
import { APPLICATION_STAGES } from "@/lib/applicant/types";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { FilterDropdown } from "@/components/applicant/FilterTabs";
import { EmptyState } from "@/components/applicant/primitives";
import { ErrorPanel } from "@/components/staff/ErrorPanel";
import { playAdminSound } from "@/lib/admin/sound";
import { formatDateShort } from "@/lib/applicant/time";
import { useApplicant, useApplicantWrites } from "@/lib/admin/applicants/hooks";
import { InterviewDialogs } from "@/components/admin/interviews/InterviewDialogs";
import type { InterviewRow } from "@/lib/admin/interviews/types";
import type { ApplicantDetail, RecruitmentAction } from "@/lib/admin/applicants/types";
import { NoteSheet, type NoteSheetConfig } from "./NoteSheet";
import { ClientReviewPanel } from "./ClientReviewPanel";
import { ActivityPanel, ApplicationPanel, DocumentsPanel, InterviewsPanel, NotesPanel, OverviewPanel, ScreeningPanel } from "./Panels";
import { InitialsAvatar, StageChip, StagePill } from "./parts";
import { COVER_ROUND, PD_CTA, PhoneAction, PhoneDetailHead, PhoneFacts, PhoneMore, PhoneStickyAction } from "@/components/admin/PhoneDetail";
import { ActionsMenu } from "./ActionsMenu";
import { PhoneApplicant } from "./PhoneApplicant";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { ProgressRail } from "./Rail";
import { useUrlParams } from "./url";
import { TestPanel } from "./TestPanel";
import { explainCaught } from "@/lib/shared/error-messages";

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "application", label: "Application" },
  { key: "test", label: "Test" },
  { key: "documents", label: "Documents" },
  { key: "interviews", label: "Interviews" },
  { key: "client-review", label: "Client review" },
  { key: "notes", label: "Notes" },
  { key: "history", label: "History" },
] as const;
type TabKey = (typeof TABS)[number]["key"];
/** Older links: Screening now sits in Application, Assessments in Test, Activity is History. */
const LEGACY_TAB: Record<string, TabKey> = { screening: "application", assessments: "test", activity: "history" };

const SHEETS: Partial<Record<RecruitmentAction, NoteSheetConfig>> = {
  hold: { title: "Put this application on hold", description: "The application is kept, not rejected. A note is required.", label: "Reason for the hold", confirmLabel: "Put on hold", tone: "neutral" },
  reject: { title: "Reject this application", description: "The record is retained for history. A note is required.", label: "Reason for rejecting", confirmLabel: "Reject application", tone: "danger" },
  "talent-pool": { title: "Move to Talent Pool", description: "They stay on record and can be matched to future roles. Their application and history are kept. The vacancy they applied for is saved as the source.", label: "Note (optional)", confirmLabel: "Move to Talent Pool", tone: "neutral", noteOptional: true },
  "request-info": { title: "Request more information", description: "Describe what is needed from the applicant.", label: "What do you need?", confirmLabel: "Send request", tone: "neutral" },
};
/** Head of Operations declining a selection (stage 4). The reason is required and kept in the history. */
const DECLINE_SHEET: NoteSheetConfig = { title: "Decline this selection", description: "The application closes as not selected. The record and history are kept. A reason is required.", label: "Reason for declining", confirmLabel: "Decline", tone: "danger" };
const sheetFor = (action: RecruitmentAction, a: ApplicantDetail | null): NoteSheetConfig | undefined => (action === "reject" && a?.capabilities.canApproveSelection ? DECLINE_SHEET : SHEETS[action]);

/** The schedule dialog's subject for a shortlisted applicant with no interview yet (live key "<applicationId>.new"). */
function scheduleRowOf(a: ApplicantDetail): InterviewRow {
  return {
    id: `${a.id}.new`, applicantId: a.id, candidateName: a.name, vacancyId: a.vacancyId, vacancy: a.vacancy, client: a.client, stageId: "interview", stageName: "Interview",
    at: null, durationMins: 45, interviewer: null, method: null, location: null, link: null, defaults: null, status: "to-schedule",
    totalScore: null, maxScore: null, recommendation: null, nextAction: null, needsAttention: false,
  };
}

export function ApplicantDetailView({ id }: { id: string }) {
  const live = useApplicant(id);
  const url = useUrlParams();
  const [sheet, setSheet] = useState<RecruitmentAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState(false);
  const writes = useApplicantWrites();
  const tabId = useId();
  const phone = useIsPhone();

  if (live.status === "error" || live.status === "restricted") {
    return (
      <>
        <Back />
        <ErrorPanel title={live.status === "restricted" ? "This applicant is not available for this account" : "We could not load this applicant"} retry={live.retry} />
      </>
    );
  }
  if (live.status === "empty") {
    return (
      <>
        <Back />
        <div className="ap-card rounded-[20px] p-6 min-[768px]:p-8">
          <EmptyState icon={Users} title="Applicant not found" description="This applicant does not exist or is outside your assigned clients and outlets." />
        </div>
      </>
    );
  }
  const a = live.data;
  if (!a) return <DetailSkeleton />;

  const rawTab = url.get("tab");
  const tab: TabKey = TABS.some((t) => t.key === rawTab) ? (rawTab as TabKey) : LEGACY_TAB[rawTab] ?? "overview";

  async function run(action: RecruitmentAction, note?: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      live.setData(await writes.perform(id, { action, note }));
      // Sound only after the adapter confirmed (the page already shows the new stage).
      playAdminSound(action === "shortlist" || action === "submit-for-approval" || action === "approve-selection" ? "approved" : action === "reject" ? "rejected" : "saved");
      return true;
    } catch (e) {
      setError(explainCaught(e, "That action could not be completed. Nothing was changed.", "application"));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function onAction(action: RecruitmentAction) {
    if (sheetFor(action, a)) {
      setError(null);
      setSheet(action);
      return;
    }
    if (action === "verify-documents") {
      const ok = await confirmAction({
        tone: "neutral",
        title: "Mark the documents as verified?",
        description: "It goes to the Head of Operations for approval.",
        confirmLabel: "Documents verified",
      });
      if (ok) await run(action);
      return;
    }
    if (action === "approve-selection") {
      const ok = await confirmAction({
        tone: "neutral",
        title: `Approve this selection for ${a?.name ?? "this applicant"}?`,
        description: "HR can then continue with the next step for this applicant.",
        points: ["Your decision is recorded with your name and the time.", "It cannot be changed here once saved."],
        confirmLabel: "Approve selection",
      });
      if (ok) await run(action);
      return;
    }
    const isShortlist = action === "shortlist";
    const ok = await confirmAction({
      tone: "neutral",
      title: isShortlist ? "Shortlist this applicant?" : "Submit for approval?",
      description: isShortlist ? "They move to the shortlist. The change is recorded in their activity history." : "The selection goes to Operations. Final approval is theirs; you cannot approve it.",
      confirmLabel: isShortlist ? "Shortlist" : "Submit for approval",
    });
    if (ok) await run(action);
  }

  async function addNote(body: string) {
    live.setData(await writes.addNote(id, body));
  }

  const panel_application = (
      <div className="flex flex-col gap-4">
        <ApplicationPanel a={a} />
        <ScreeningPanel a={a} />
      </div>
    );
  const panel_interviews = (
      <div className="flex flex-col gap-4">
        <InterviewsPanel a={a} kind="interview" />
        <InterviewsPanel a={a} kind="assessment" />
      </div>
    );
  const panel = {
    overview: <OverviewPanel a={a} />,
    application: panel_application,
    test: <TestPanel a={a} next={primaryOf(a, onAction, () => { setError(null); setScheduling(true); })} />,
    documents: <DocumentsPanel a={a} />,
    interviews: panel_interviews,
    "client-review": <ClientReviewPanel a={a} />,
    notes: <NotesPanel a={a} onAdd={addNote} />,
    history: <ActivityPanel a={a} />,
  }[tab];

  const setTab = (k: TabKey) => url.set({ tab: k === "overview" ? undefined : k });
  // The Test tab shows when the job has a test step (or the steps are not known).
  const tabs = TABS.filter((t) => t.key !== "test" || !a.journeyKinds || a.journeyKinds.includes("test-or-form"));

  const dialogs = (
    <>
      {scheduling ? (
        <InterviewDialogs
          intent={{ kind: "schedule", row: scheduleRowOf(a) }}
          interviewers={[]}
          schedulable={[]}
          onClose={() => setScheduling(false)}
          onSaved={() => {
            setScheduling(false);
            playAdminSound("saved");
            live.retry();
          }}
          onFailed={(text) => {
            setScheduling(false);
            setError(text);
          }}
        />
      ) : null}

      {sheet && sheetFor(sheet, a) ? (
        <NoteSheet
          config={sheetFor(sheet, a) as NoteSheetConfig}
          busy={busy}
          error={error}
          onCancel={() => setSheet(null)}
          onSubmit={async (note) => {
            if (await run(sheet, note)) {
              setSheet(null);
              // After a Reject, offer to keep the person for future roles (explicitly asked, never automatic).
              if (sheet === "reject" && !a.capabilities.canApproveSelection) {
                const keep = await confirmAction({
                  tone: "neutral",
                  title: "Add to Talent Pool?",
                  description: "Keep them for future roles.",
                  confirmLabel: "Add to Talent Pool",
                  cancelLabel: "Not now",
                });
                if (keep) await run("talent-pool");
              }
            }
          }}
        />
      ) : null}
    </>
  );

  if (phone) {
    return (
      <>
        <PhoneApplicant
          a={a}
          busy={busy}
          error={sheet ? null : error}
          primary={primaryOf(a, onAction, () => { setError(null); setScheduling(true); })}
          onAction={(x) => void onAction(x)}
          initialTab={rawTab}
          onAddNote={addNote}
        />
        {dialogs}
      </>
    );
  }

  return (
    <div>
      <Back />
      <Header a={a} busy={busy} error={error} onAction={onAction} onSchedule={() => { setError(null); setScheduling(true); }} />

      {/* Phones: the rest of the record (progress, every section) sits behind one tappable row. */}
      <PhoneMore title="More details">
      <div className="mb-3 rounded-2xl border border-(--ap-line) bg-(--ap-surface) p-4 min-[768px]:hidden">
        <ProgressRail a={a} />
      </div>
      <div className="@container">
        <div className="min-w-0">
          <div className="min-w-0">
            {/* Tabs: wrapping pills from tablet up, a dropdown on phones. */}
            <div className="max-[767px]:mb-3">
              <DetailTabs label="Applicant sections" tabs={tabs} value={tab} onChange={setTab} idBase={tabId} className="max-[767px]:hidden" />
              <div className="min-[768px]:hidden">
                <FilterDropdown label="Applicant section" prefix="Section" options={tabs.map((t) => ({ key: t.key, label: t.label }))} current={tabs.find((t) => t.key === tab) ?? tabs[0]} onChange={setTab} />
              </div>
            </div>
            <ApplicantSteps a={a} />
            <div id={`${tabId}-panel`} role="tabpanel" aria-labelledby={`${tabId}-${tab}`}>
              {tab === "overview" ? (
                <div className="dk-grid">
                  <div className="min-w-0">{panel}</div>
                  {/* Desktop rail (approved DETAIL board): the next step and the latest history. Phones show these in their own layout. */}
                  <div className="flex min-w-0 flex-col gap-[22px] max-[767px]:hidden">
                    <ApplicantNextStep a={a} busy={busy} primary={primaryOf(a, onAction, () => { setError(null); setScheduling(true); })} />
                    <RailCard title="History" action={a.activity.length > 0 ? <CardLink onClick={() => setTab("history")}>All</CardLink> : null}>
                      <Timeline empty="Nothing has happened yet." items={[...a.activity].sort((x, y) => y.at.localeCompare(x.at)).slice(0, 3).map((e) => ({ id: e.id, title: e.action, sub: `by ${e.actor} · ${formatDateShort(e.at)}` }))} />
                    </RailCard>
                  </div>
                </div>
              ) : (
                panel
              )}
            </div>
          </div>
        </div>
      </div>
      </PhoneMore>

      {dialogs}
    </div>
  );
}

function Back() {
  return <DetailBack href="/admin/recruitment/applicants" label="Applicants" />;
}

function Header({ a, busy, error, onAction, onSchedule }: { a: ApplicantDetail; busy: boolean; error: string | null; onAction: (x: RecruitmentAction) => void; onSchedule: () => void }) {
  const c = a.capabilities;
  const hasActions = c.canShortlist || c.canSubmitForApproval || c.canApproveSelection || c.canHold || c.canReject || c.canRequestInfo || c.canMoveToTalentPool || !!c.canScheduleInterview || !!c.canVerifyDocuments;
  const approver = c.canApproveSelection;
  const primary = primaryOf(a, onAction, onSchedule);
  const menuItems = [
    ...(c.canRequestInfo ? [{ label: "Request more information", onSelect: () => onAction("request-info") }] : []),
    ...(c.canHold ? [{ label: "Put on hold", onSelect: () => onAction("hold") }] : []),
    ...(c.canMoveToTalentPool ? [{ label: "Move to Talent Pool", onSelect: () => onAction("talent-pool") }] : []),
    ...(c.canReject ? [{ label: approver ? "Decline" : "Reject", tone: "danger" as const, onSelect: () => onAction("reject") }] : []),
  ];
  return (
    <>
    {/* Phones: cover, one status, Call / Email, a short counted list, ONE sticky primary action. */}
    <PhoneDetailHead
      backHref="/admin/recruitment/applicants"
      backLabel="Applicants"
      visual={{ kind: "person", name: a.name, placementId: a.id }}
      title={a.name}
      status={<StagePill row={a} />}
      line={`${a.location} · Applied ${formatDateShort(a.appliedAt)}`}
      actions={
        <>
          <PhoneAction href={`tel:${a.phone.replace(/\s+/g, "")}`} label="Call" icon={<Phone className="size-4" aria-hidden="true" />} />
          <PhoneAction href={`mailto:${a.email}`} label="Email" icon={<Mail className="size-4" aria-hidden="true" />} />
        </>
      }
      menu={<ActionsMenu quiet alignEnd label="More actions" disabled={busy} triggerClassName={COVER_ROUND} items={menuItems} />}
    />
    <div className="min-[768px]:hidden">
      <PhoneFacts
        title="Application"
        rows={[
          { label: "Role", value: a.vacancy },
          { label: "Client", value: a.outlet ? `${a.client} (${a.outlet})` : a.client },
          { label: "Next step", value: a.nextRequired.title },
          { label: "Recruiter", value: a.recruiter?.name ?? "Unassigned" },
          { label: "Expected salary", value: a.expectedSalary.allowed ? a.expectedSalary.value : null },
        ]}
      />
      {error ? (
        <p role="alert" className="mt-2 text-[15px] font-semibold text-(--ap-rose)">
          {error}
        </p>
      ) : null}
    </div>
    {primary ? (
      <PhoneStickyAction>
        <button type="button" disabled={busy} onClick={primary.run} className={PD_CTA}>
          {primary.label}
        </button>
      </PhoneStickyAction>
    ) : null}
    {/* Desktop and tablet (approved DETAIL board): photo, name + stage, one line, contact, ONE plum primary. */}
    <DetailHeader
      visual={<InitialsAvatar name={a.name} applicationId={a.id} size={84} />}
      title={a.name}
      status={<StageChip row={a} />}
      line={[`${a.vacancy} · ${a.client}${a.outlet ? ` (${a.outlet})` : ""}`, `applied ${formatDateShort(a.appliedAt)}`, a.location].filter(Boolean).join(" · ")}
      meta={
        <>
          <MetaItem icon={Mail}>{a.email}</MetaItem>
          <MetaItem icon={Phone}>{a.phone}</MetaItem>
          <MetaItem>Recruiter: {a.recruiter?.name ?? "Unassigned"}</MetaItem>
          <MetaItem>{a.reference}</MetaItem>
        </>
      }
      actions={
        hasActions ? (
          <>
            <span data-admin-detail="" hidden />
            {c.canApproveSelection ? (
              <button type="button" disabled={busy} onClick={() => onAction("reject")} className={DK_GHOST}>
                Decline
              </button>
            ) : null}
            {desktopButtons(a, onAction, onSchedule).map((b, i, all) => (
              <button key={b.label} type="button" disabled={busy} onClick={b.run} className={i === all.length - 1 ? DK_PRIMARY : DK_GHOST}>
                {i === all.length - 1 ? <PrimaryInner label={b.label} /> : b.label}
              </button>
            ))}
            <ActionsMenu
              quiet
              disabled={busy}
              items={[
                ...(c.canRequestInfo ? [{ label: "Request more information", onSelect: () => onAction("request-info") }] : []),
                ...(c.canHold ? [{ label: "Put on hold", onSelect: () => onAction("hold") }] : []),
                ...(c.canMoveToTalentPool ? [{ label: "Move to Talent Pool", onSelect: () => onAction("talent-pool") }] : []),
                ...(c.canReject && !c.canApproveSelection ? [{ label: "Reject", tone: "danger" as const, onSelect: () => onAction("reject") }] : []),
              ]}
            />
          </>
        ) : null
      }
      below={
        <>
          {error ? (
            <p role="alert" className="mt-4 text-[15px] font-semibold text-(--ap-rose)">
              {error}
            </p>
          ) : null}
          {a.staffRecord ? (
            <p role="status" className="mt-4 rounded-xl bg-(--ap-tint-soft) px-4 py-3 text-[15px] leading-snug">
              <b>Approved.</b> Staff number <b className="tabular-nums">{a.staffRecord.reference}</b>.{" "}
              <Link href={`/admin/staff/directory/${a.staffRecord.id}`} className="font-bold text-(--ap-violet) underline">
                Open the staff record
              </Link>{" "}
              to send the Staff app invitation.
            </p>
          ) : null}
        </>
      }
    />
    </>
  );
}

type Btn = { label: string; run: () => void };

/** Every main action the capabilities allow, in the order the header showed them. */
function desktopButtons(a: ApplicantDetail, onAction: (x: RecruitmentAction) => void, onSchedule: () => void): Btn[] {
  const c = a.capabilities;
  return [
    ...(c.canShortlist ? [{ label: "Shortlist", run: () => onAction("shortlist") }] : []),
    ...(c.canScheduleInterview ? [{ label: "Schedule interview", run: onSchedule }] : []),
    ...(c.canVerifyDocuments ? [{ label: "Documents verified", run: () => onAction("verify-documents") }] : []),
    ...(c.canSubmitForApproval ? [{ label: "Submit for approval", run: () => onAction("submit-for-approval") }] : []),
    ...(c.canApproveSelection ? [{ label: "Approve selection", run: () => onAction("approve-selection") }] : []),
  ].reverse();
}

/** The ONE primary action (phone sticky button and the desktop "Next step" card). */
function primaryOf(a: ApplicantDetail, onAction: (x: RecruitmentAction) => void, onSchedule: () => void): Btn | null {
  const c = a.capabilities;
  return c.canShortlist ? { label: "Shortlist", run: () => onAction("shortlist") }
    : c.canScheduleInterview ? { label: "Schedule interview", run: onSchedule }
    : c.canVerifyDocuments ? { label: "Documents verified", run: () => onAction("verify-documents") }
    : c.canSubmitForApproval ? { label: "Submit for approval", run: () => onAction("submit-for-approval") }
    : c.canApproveSelection ? { label: "Approve selection", run: () => onAction("approve-selection") } : null;
}

const OWNER_WAIT = { applicant: "Waiting on the applicant", operations: "Waiting on Operations" } as const;

function ApplicantNextStep({ a, busy, primary }: { a: ApplicantDetail; busy: boolean; primary: Btn | null }) {
  const n = a.nextRequired;
  const wait = n.owner === "applicant" || n.owner === "operations" ? OWNER_WAIT[n.owner] : null;
  return (
    <NextStep
      title={n.title}
      body={
        n.detail || wait ? (
          <>
            {n.detail ? <p className="m-0">{n.detail}</p> : null}
            {wait ? <p className="mt-1 mb-0 font-bold text-(--ap-warn)">{wait}</p> : null}
          </>
        ) : null
      }
    >
      {primary ? (
        <button type="button" disabled={busy} onClick={primary.run} className={`${DK_PRIMARY} dk-wide`}>
          <PrimaryInner label={primary.label} />
        </button>
      ) : null}
    </NextStep>
  );
}

/** Desktop step bar over the 8 locked stages. Hold / Rejected / Talent pool are shown on the stage the person was at. */
function ApplicantSteps({ a }: { a: ApplicantDetail }) {
  const retained = a.status === "hold" ? "On hold at this step" : a.status === "rejected" ? "Rejected at this step" : a.status === "talent-pool" ? "In the talent pool" : null;
  return <StepBar label="Recruitment progress" steps={APPLICATION_STAGES} current={a.stage} note={retained} />;
}

function DetailSkeleton() {
  const sk = "ap-shimmer rounded-2xl";
  return (
    <div role="status" aria-busy="true" aria-label="Loading applicant">
      <h1 className="sr-only">Applicant</h1>
      <div className={`${sk} mb-3 h-6 w-28`} />
      <div className={`${sk} mb-4 h-[170px] w-full`} />
      <div className="grid grid-cols-1 gap-4 min-[1280px]:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col gap-4">
          <div className={`${sk} h-11 w-full`} />
          <div className={`${sk} h-[260px] w-full`} />
        </div>
        <div className={`${sk} h-[300px] w-full`} />
      </div>
    </div>
  );
}
