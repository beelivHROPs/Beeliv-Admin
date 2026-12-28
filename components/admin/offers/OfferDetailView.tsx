"use client";

/**
 * Offer detail (HR, spec 6.5 / 23.4). Header with the allowed actions, the
 * lifecycle, offer facts, pay terms with Public / Internal visibility, the
 * approval (Operations decides; shown read-only, HR has no approve action),
 * "what the applicant sees", the Convert-to-staff step once Accepted, and the
 * history. Which actions show comes from the adapter's `allowedActions`;
 * hiding a button is presentation only, the backend re-checks every action.
 *
 * Reused: DETAIL_TITLE / EmptyState, confirmAction, ErrorPanel, RowMenu, Disc,
 * AdminAvatar, AttentionBadge, Vacancies Section / Facts / ActivityList.
 */
import { PaHead } from "@/components/admin/phone/PaHead";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ActionsMenu } from "@/components/admin/applicants/ActionsMenu";
import { useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { useUrlParams } from "@/components/admin/applicants/url";
import { Disc } from "@/components/admin/overview/Disc";
import { AttentionBadge } from "@/components/applicant/AttentionBadge";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { Award, Check, ChevronLeft, Exclaim, Pencil, X } from "@/components/applicant/icons";
import { DETAIL_TITLE, EmptyState } from "@/components/applicant/primitives";
import { StatusChip } from "@/components/client/StatusChip";
import { ErrorPanel } from "@/components/staff/ErrorPanel";
import { playAdminSound, type SoundName } from "@/lib/admin/sound";
import { useOfferOutcomeSound } from "@/lib/admin/offers/use-outcome-sound";
import { SHOW_PROTOTYPE_CONTROLS } from "@/lib/prototype";
import { useAccessRole } from "@/lib/admin/role-access";
import { approveOffer, convertOfferToStaff, devSimulateApplicantResponse, devSimulateOperationsApproval, resendOffer, sendOffer, submitOffer, useOffer, withdrawOffer } from "@/lib/admin/offers/hooks";
import type { ConvertInput, OfferAction, OfferDetail } from "@/lib/admin/offers/types";
import { offersAreLive } from "@/lib/admin/offers/service";
import { ApplicantPreview } from "./ApplicantPreview";
import { ACTION_LABEL, STATUS_LABEL as STATUS_TEXT, applicantRecordHref, formatIsoDate, formatYmd, offerEditHref, OFFERS_HREF } from "./meta";
import { ConvertSheet, ResendSheet } from "./OfferSheets";
import { ActivityList, Facts, LifecycleStepper, NeedsConfirmation, OfferStatusChip, OfferStatusPill, Restricted, Section } from "./parts";
import { COVER_ROUND, PD_CTA, PhoneAction, PhoneDetailHead, PhoneFacts, PhoneMore, PhoneStickyAction } from "@/components/admin/PhoneDetail";
import { ReasonSheet } from "./Sheet";
import { explainCaught } from "@/lib/shared/error-messages";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { TopbarMenu } from "@/components/admin/PhoneDetail";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import "@/components/admin/phone/pa.css";

const SAVED_TEXT: Record<string, string> = { draft: "The offer was saved as a draft.", updated: "Your changes were saved." };
const PRIMARY: OfferAction[] = ["submit", "approve", "send", "convert"];
type Asking = "withdraw" | "resend" | "convert" | null;

export function OfferDetailView({ id }: { id: string }) {
  const live = useOffer(id);
  const url = useUrlParams();
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(() => {
    if (url.get("terms") === "failed") return { kind: "error", text: "The offer was saved, but its extra terms were not. Edit the draft to add them again." };
    const t = SAVED_TEXT[url.get("saved")];
    return t ? { kind: "ok", text: t } : null;
  });
  const [asking, setAsking] = useState<Asking>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  // Operations decides; it never "submits for approval" (project lead 2026-10-17). Copy below follows the role; the server enforces it.
  const isOps = useAccessRole() === "operations";
  const [sheetError, setSheetError] = useState<string | null>(null);
  const phone = useIsPhone() === true;
  const [panel, setPanel] = useState<null | "menu" | "preview" | "pay" | "approval" | "convert" | "history">(null);
  // Accepted -> cork pop, declined -> low thud, when the answer arrives while this page is open (never on first load).
  useOfferOutcomeSound(live.data ? { [live.data.id]: live.data.status } : {});

  if (live.status === "error") {
    return (
      <>
        <Back />
        <ErrorPanel title="We could not load this offer" retry={live.retry} />
      </>
    );
  }
  if (live.status === "restricted") {
    return (
      <>
        <Back />
        <Restricted what="This offer" />
      </>
    );
  }
  if (live.status === "empty") {
    return (
      <>
        <Back />
        <div className="ap-card rounded-[20px] p-6 min-[768px]:p-8">
          <EmptyState icon={Award} title="Offer not found" description="This offer does not exist or is outside your assigned clients and outlets." />
        </div>
      </>
    );
  }
  const o = live.data;
  if (!o) return <DetailSkeleton />;

  async function run(work: () => Promise<OfferDetail>, done: string, closeSheet = false, sound?: SoundName) {
    setBusy(true);
    setSheetError(null);
    try {
      const d = await work();
      live.setData(d);
      setNotice({ kind: "ok", text: done });
      if (sound) playAdminSound(sound); // only after the adapter confirmed
      if (closeSheet) setAsking(null);
    } catch (e) {
      const text = explainCaught(e, "That did not go through. Nothing was changed. Please try again.");
      if (closeSheet) setSheetError(text);
      else setNotice({ kind: "error", text });
    } finally {
      setBusy(false);
    }
  }

  async function start(a: OfferAction) {
    if (!o) return;
    if (a === "withdraw" || a === "resend" || a === "convert") {
      setSheetError(null);
      setAsking(a);
      return;
    }
    if (a === "approve") {
      await confirmAction({
        tone: "neutral",
        title: `Approve the offer for ${o.applicant.name}?`,
        description: "HR can then send it to the applicant.",
        points: ["Your decision is recorded with your name and the time.", "Status changes to Approved."],
        confirmLabel: "Approve offer",
        onConfirm: () => run(() => approveOffer(o.id), "The offer was approved. HR can now send it.", false, "approved"),
      });
    } else if (a === "submit") {
      await confirmAction({
        tone: "neutral",
        title: "Submit this offer for approval?",
        description: "You can't edit it while it waits.",
        points: ["Status changes from Draft to Submitted for approval.", "HR cannot approve an offer. Operations decides.", "The applicant sees nothing yet."],
        confirmLabel: "Submit for approval",
        onConfirm: () => run(() => submitOffer(o.id), "The offer was submitted for approval."),
      });
    } else if (a === "send") {
      await confirmAction({
        tone: "neutral",
        title: `Send the offer to ${o.applicant.name}?`,
        description: "They can review and respond in their app.",
        points: ["This action does not send an email.", "You can withdraw the offer until it is accepted."],
        confirmLabel: "Send offer",
        onConfirm: () => run(() => sendOffer(o.id), "The offer was sent. The applicant gets an in-app notification.", false, "saved"),
      });
    }
  }

  const primary = o.allowedActions.filter((a) => PRIMARY.includes(a));
  const secondary = o.allowedActions.filter((a) => !PRIMARY.includes(a) && a !== "edit");
  const canEdit = o.allowedActions.includes("edit");
  const mainAction: OfferAction | null = primary[0] ?? null;
  // Phones: the main action is the ONE sticky button; Edit has its own outline action; everything else is in the cover's More menu.
  const phoneMenu = [
    ...primary.slice(1).map((a) => ({ label: ACTION_LABEL[a], onSelect: () => void start(a) })),
    ...secondary.map((a) => ({ label: ACTION_LABEL[a], tone: a === "withdraw" ? ("danger" as const) : ("default" as const), onSelect: () => void start(a) })),
  ];

  const askSheets = (
    <>
      {asking === "withdraw" ? (
        <ReasonSheet
          title={`Withdraw the offer for ${o.applicant.name}?`}
          description="The offer is taken back and the applicant can no longer respond. The record and its history are kept."
          label="Reason for withdrawing"
          confirmLabel="Withdraw offer"
          danger
          busy={busy}
          error={sheetError}
          onCancel={() => setAsking(null)}
          onSubmit={(reason) => run(() => withdrawOffer(o.id, reason), "The offer was withdrawn.", true, "rejected")}
        />
      ) : null}
      {asking === "resend" ? <ResendSheet offer={o} busy={busy} error={sheetError} onCancel={() => setAsking(null)} onSubmit={(exp) => run(() => resendOffer(o.id, exp), "The offer was resent. The applicant gets an in-app notification.", true, "saved")} /> : null}
      {asking === "convert" ? (
        <ConvertSheet offer={o} busy={busy} error={sheetError} onCancel={() => setAsking(null)} onSubmit={(input: ConvertInput) => run(() => convertOfferToStaff(o.id, input), offersAreLive() ? "Staff record created. They have been told to finish their staff setup." : "A pending staff-activation record was created.", true)} />
      ) : null}
    </>
  );

  if (phone) {
    const TONE: Record<string, string> = { draft: "mu", "pending-approval": "wn", approved: "in", sent: "in", viewed: "in", accepted: "ok", declined: "ro", expired: "mu", withdrawn: "mu" };
    const CH = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="flex-none text-(--ap-muted)"><path d="M9 6l6 6-6 6" /></svg>;
    const tile = (d: React.ReactNode) => <span className="pa-tile-ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg></span>;
    const row = (key: typeof panel, icon: React.ReactNode, title: string, sub?: string) => (
      <button type="button" aria-haspopup="dialog" onClick={() => setPanel(key)} className="pa-row w-full text-left">{tile(icon)}<span className="min-w-0 flex-1"><span className="pa-nm block text-[15px]!">{title}</span>{sub ? <span className="pa-sub block">{sub}</span> : null}</span>{CH}</button>
    );
    const menu = [
      ...(mainAction && canEdit ? [{ label: "Edit draft", run: () => router.push(offerEditHref(o.id)), danger: false }] : []),
      ...primary.slice(1).map((a) => ({ label: ACTION_LABEL[a], run: () => void start(a), danger: false })),
      ...secondary.map((a) => ({ label: ACTION_LABEL[a], run: () => void start(a), danger: a === "withdraw" })),
    ];
    const pay = o.pay.find((p) => p.visibility === "public") ?? o.pay[0];
    const approvalText = o.approval === null ? (o.sentAt ? "Sent without another approval" : "Not submitted yet") : o.approval.state === "waiting" ? (isOps ? "Waiting for your decision" : "Waiting for Operations") : `Approved by ${o.approval.by}`;
    const last = o.history[0];
    return (
      <div className="pa pa-body" style={{ gap: 12, paddingBottom: mainAction || canEdit ? 96 : 24 }}>
        {menu.length > 0 ? (
          <TopbarMenu>
            <button type="button" className="pa-dk-rb flex size-10 flex-none items-center justify-center rounded-full bg-white text-[#1f1a20] shadow-[0_1px_2px_rgba(28,18,40,.06),0_6px_14px_-6px_rgba(28,18,40,.18)]" aria-label="More actions" disabled={busy} onClick={() => setPanel("menu")}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="18" cy="12" r="1.6" /></svg>
            </button>
          </TopbarMenu>
        ) : null}
        <PaHead avatar={<AdminAvatar name={o.applicant.name} photoUrl={o.applicant.photoUrl} placementId={o.applicant.id} size={48} />} name={o.applicant.name} sub={`${o.role} · ${o.client}`} chip={[o.status === "pending-approval" ? "Waiting approval" : STATUS_TEXT[o.status], TONE[o.status]]} />
        {notice ? (
          // The message gets the full width; its actions sit on one line under it (never squeezed beside it).
          <div className="pa-card flex flex-col gap-2 px-4 py-3.5" role={notice.kind === "error" ? "alert" : "status"}>
            <span className={`text-[14px] leading-snug ${notice.kind === "error" ? "text-[#b4233c]" : ""}`}>{notice.text}</span>
            <span className="flex items-center gap-5">
              {notice.kind === "error" && notice.text.startsWith("Draw your signature first") ? <Link href="/admin/settings#s-signature" className="pa-link text-[14px] font-bold">Draw signature</Link> : null}
              <button type="button" aria-label="Close" className="ap-hit -my-2 -mr-2 flex size-10 shrink-0 items-center justify-center rounded-full text-(--ap-muted)" onClick={() => setNotice(null)}><X className="size-4" aria-hidden="true" /></button>
            </span>
          </div>
        ) : null}
        {o.needsAttention && o.status === "approved" ? <p className="pa-sub whitespace-normal! text-[14px]!">Approved by Operations and ready to send.</p> : null}
        <p className="pa-cap" style={{ marginBottom: -6 }}>Offer</p>
        <div className="pa-card">
          {[
            ["Pay", pay ? pay.value : "Not set"],
            ["Start date", formatYmd(o.startDate)],
            ["Employment", o.employmentType],
            ["Outlet", o.outlet],
            ["Respond by", o.expiresAt ? formatYmd(o.expiresAt) : "No date set"],
            ...(o.reportingTo ? [["Reporting to", o.reportingTo]] : []),
          ].map(([k, v]) => <div key={k} className="pa-kv"><span>{k}</span><b>{v}</b></div>)}
        </div>
        <div className="pa-card">
          {o.status !== "withdrawn" ? <Link href={`/admin/recruitment/offers/${o.id}/letter`} className="pa-row">{tile(<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></>)}<span className="min-w-0 flex-1"><span className="pa-nm block text-[15px]!">Offer letter</span><span className="pa-sub block">View or download the PDF</span></span>{CH}</Link> : null}
          {row("preview", <><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20a8 8 0 0 1 16 0" /></>, "What the applicant sees")}
          {row("pay", <><path d="M3 7h18v10H3z" /><circle cx="12" cy="12" r="2.5" /></>, "Pay terms", `${o.pay.length} ${o.pay.length === 1 ? "line" : "lines"}`)}
          {/* Only when an approval was really asked for (pay outside the job's range). Pay inside the range goes straight out. */}
          {o.approval !== null ? row("approval", <><path d="M5 12l4 4L19 6" /></>, "Approval", approvalText) : null}
          {o.status === "accepted" ? row("convert", <><path d="M16 11V7a4 4 0 0 0-8 0v4M5 11h14v10H5z" /></>, "Convert to staff", o.activation ? (o.activation.placed ? "Placed" : "Starts on the start date") : "Not done yet") : null}
          {row("history", <><path d="M12 7v5l3 2M3 12a9 9 0 1 0 3-6.7M3 4v4h4" /></>, "History", last ? last.action : undefined)}
          <Link href={applicantRecordHref(o.applicant.id)} className="pa-row">{tile(<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20a8 8 0 0 1 16 0" />)}<span className="min-w-0 flex-1"><span className="pa-nm block text-[15px]!">Applicant profile</span></span>{CH}</Link>
        </div>
        {mainAction ? <div className="pa-foot pa-foot-bare"><button type="button" className="pa-pbtn" disabled={busy} onClick={() => void start(mainAction)}>{ACTION_LABEL[mainAction]}</button></div>
          : canEdit ? <div className="pa-foot pa-foot-bare"><Link href={offerEditHref(o.id)} className="pa-pbtn">Edit draft</Link></div> : null}

        <PaSheet title="More actions" open={panel === "menu"} onClose={() => setPanel(null)}>
          {menu.map((m) => <PaSheetRow key={m.label} title={m.danger ? <span className="text-[#b4233c]">{m.label}</span> : m.label} onClick={() => { setPanel(null); m.run(); }} />)}
        </PaSheet>
        <PaSheet title="What the applicant sees" open={panel === "preview"} onClose={() => setPanel(null)}>
          <div className="pb-4">
            <ApplicantPreview status={o.status} data={{ role: o.role, outlet: o.outlet, client: o.client, location: o.location, employmentType: o.employmentType, startDate: o.startDate, reportingTo: o.reportingTo, expiresAt: o.expiresAt, letterFileName: o.letterFileName, pay: o.pay }} />
          </div>
        </PaSheet>
        <PaSheet title="Pay terms" open={panel === "pay"} onClose={() => setPanel(null)}>
          {o.pay.map((p) => <div key={p.key} className="pa-kv"><span className="min-w-0">{p.label}<span className="block text-[12px]">{p.visibility === "public" ? "Shown to the applicant" : "Internal only"}</span></span><b>{p.value}</b></div>)}
          <p className="pa-sub mt-3 mb-4 whitespace-normal! text-[13px]!">Public lines are shown to the applicant. Internal-only lines stay with HR and Operations.</p>
        </PaSheet>
        <PaSheet title="Approval" open={panel === "approval"} onClose={() => setPanel(null)}>
          <div className="flex flex-col gap-3 pb-4">
            <LifecycleStepper status={o.status} />
            <p className="text-[15px]">{approvalText}{o.approval?.state === "approved" && o.approval.at ? `, ${formatIsoDate(o.approval.at)}` : ""}.</p>
            {o.status === "declined" && o.declineReason ? <p className="text-[14px]">Reason given by the applicant: {o.declineReason}</p> : null}
            {o.status === "withdrawn" && o.withdrawReason ? <p className="text-[14px]">Reason for withdrawing: {o.withdrawReason}</p> : null}
            <p className="pa-sub whitespace-normal! text-[13px]!">{offersAreLive() ? "Pay outside the job's salary range needs the Head of Operations." : "HR submits an offer; only Operations approves it."}</p>
          </div>
        </PaSheet>
        <PaSheet title="Convert to staff" open={panel === "convert"} onClose={() => setPanel(null)}>
          <div className="pb-4 text-[14px] leading-snug">
            {o.activation ? (
              <>
                {o.activation.staffReference ? <div className="pa-kv"><span>Staff number</span><b>{o.activation.staffReference}</b></div> : null}
                <div className="pa-kv"><span>Client</span><b>{o.activation.clientName}</b></div>
                <div className="pa-kv"><span>Outlet</span><b>{o.activation.outletName}</b></div>
                <div className="pa-kv"><span>Start date</span><b>{formatYmd(o.activation.startDate)}</b></div>
                <p className="pa-sub mt-3 whitespace-normal! text-[13px]!">Created {formatIsoDate(o.activation.createdAt)} by {o.activation.createdBy}. Staff access is added to the same account.</p>
              </>
            ) : <p>{o.applicant.name} accepted. Convert them to staff to add staff access to the same person and record their first assignment. No second account is created.</p>}
          </div>
        </PaSheet>
        <PaSheet title="History" open={panel === "history"} onClose={() => setPanel(null)}>
          <div className="pb-4"><ActivityList items={o.history} /></div>
        </PaSheet>
        {askSheets}
      </div>
    );
  }

  return (
    <div>
      <Back />
      {/* Phones: cover, one status, View applicant / Edit, a short counted list, ONE sticky primary action. */}
      <PhoneDetailHead
        backHref={OFFERS_HREF}
        backLabel="Offers"
        visual={{ kind: "person", name: o.applicant.name, photoUrl: o.applicant.photoUrl, placementId: o.applicant.id }}
        title={o.applicant.name}
        status={<OfferStatusPill status={o.status} />}
        line={`${o.role} · ${o.client}, ${o.outlet}`}
        actions={
          <>
            <PhoneAction href={applicantRecordHref(o.applicant.id)} label="Applicant" />
            {canEdit ? <PhoneAction href={offerEditHref(o.id)} label="Edit" icon={<Pencil className="size-4" aria-hidden="true" />} /> : null}
          </>
        }
        menu={
          phoneMenu.length > 0 ? (
            <ActionsMenu quiet alignEnd label="More actions" disabled={busy} triggerClassName={COVER_ROUND} items={phoneMenu} />
          ) : null
        }
      />
      <PhoneFacts
        title="Offer"
        rows={[
          { label: "Role", value: o.role },
          { label: "Vacancy", value: o.vacancy },
          { label: "Starts", value: formatYmd(o.startDate) },
          { label: "Respond by", value: o.expiresAt ? formatYmd(o.expiresAt) : null },
          { label: "Reporting to", value: o.reportingTo || null },
        ]}
      />
      {mainAction || canEdit ? (
        <PhoneStickyAction>
          {mainAction ? (
            <button type="button" disabled={busy} onClick={() => start(mainAction)} className={PD_CTA}>
              {ACTION_LABEL[mainAction]}
            </button>
          ) : (
            <Link href={offerEditHref(o.id)} className={PD_CTA}>
              Edit draft
            </Link>
          )}
        </PhoneStickyAction>
      ) : null}
      <header className="ap-card mb-4 rounded-[20px] p-5 max-[767px]:hidden min-[768px]:p-6">
        <div className="flex flex-col gap-5 min-[1100px]:flex-row min-[1100px]:items-start min-[1100px]:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <AdminAvatar name={o.applicant.name} photoUrl={o.applicant.photoUrl} placementId={o.applicant.id} size={56} />
            <div className="min-w-0">
              <h1 className={`${DETAIL_TITLE} leading-tight break-words`}>{o.applicant.name}</h1>
              <p className="mt-1 text-[13px] break-all text-(--ap-muted)">{o.reference}</p>
              <p className="mt-2 text-[15px] leading-snug break-words">
                <b>{o.role}</b> · {o.vacancy} · {o.client}, {o.outlet}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px] text-(--ap-ink-2)">
                <OfferStatusChip status={o.status} />
                <span>Starts {formatYmd(o.startDate)}</span>
                {o.expiresAt ? <span>Respond by {formatYmd(o.expiresAt)}</span> : null}
                <Link href={applicantRecordHref(o.applicant.id)} className="ap-hit font-bold text-(--ap-violet) hover:text-(--ap-plum)">
                  View applicant record
                </Link>
              </div>
              {o.needsAttention && o.status === "approved" ? (
                <p className="mt-3 flex items-center gap-2 text-[14px] font-semibold text-(--ap-ink)">
                  <AttentionBadge className="size-5" halo={false} /> Approved by Operations and ready to send.
                </p>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 max-[600px]:flex-col max-[600px]:items-stretch min-[1100px]:max-w-[480px] min-[1100px]:justify-end">
            {mainAction ? (
              <button type="button" disabled={busy} onClick={() => start(mainAction)} className="ap-btn ap-btn-p h-12 px-5 text-[15px] font-semibold text-white!">
                {ACTION_LABEL[mainAction]}
              </button>
            ) : canEdit ? (
              <Link href={offerEditHref(o.id)} className="ap-btn ap-btn-p h-12 px-5 text-[15px] font-semibold text-white!">
                <Pencil className="size-4" aria-hidden="true" /> Edit draft
              </Link>
            ) : null}
            <ActionsMenu
              disabled={busy}
              items={[
                ...(mainAction && canEdit ? [{ label: "Edit draft", onSelect: () => router.push(offerEditHref(o.id)) }] : []),
                ...primary.slice(1).map((a) => ({ label: ACTION_LABEL[a], onSelect: () => void start(a) })),
                ...secondary.map((a) => ({ label: ACTION_LABEL[a], tone: a === "withdraw" ? ("danger" as const) : ("default" as const), onSelect: () => void start(a) })),
              ]}
            />
          </div>
        </div>
      </header>

      {notice ? (
        <div role={notice.kind === "error" ? "alert" : "status"} className="ap-card mb-4 flex items-center gap-3 rounded-2xl p-3.5">
          <Disc icon={notice.kind === "ok" ? Check : Exclaim} tone={notice.kind === "ok" ? "ok" : "urgent"} />
          <p className="min-w-0 flex-1 text-[15px] font-semibold text-(--ap-ink)">{notice.text}</p>
          {notice.kind === "error" && notice.text.startsWith("Draw your signature first") ? (
            <Link href="/admin/settings#s-signature" className="ap-btn ap-btn-s ap-btn-sm shrink-0">Draw signature</Link>
          ) : null}
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss message" className="ap-hit flex size-10 shrink-0 items-center justify-center rounded-lg text-(--ap-muted) hover:bg-(--ap-line-2)">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <PhoneMore title="More details">
      <div className="grid grid-cols-1 items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1fr)_400px]">
        <div className="@container flex min-w-0 flex-col gap-4">
          <Section title="Lifecycle">
            <LifecycleStepper status={o.status} />
            {o.status === "declined" && o.declineReason ? <p className="mt-3 text-[14px] text-(--ap-ink-2)">Reason given by the applicant: {o.declineReason}</p> : null}
            {o.status === "withdrawn" && o.withdrawReason ? <p className="mt-3 text-[14px] text-(--ap-ink-2)">Reason for withdrawing: {o.withdrawReason}</p> : null}
            {o.status === "expired" ? <p className="mt-3 text-[14px] text-(--ap-ink-2)">The applicant did not respond by {o.expiresAt ? formatYmd(o.expiresAt) : "the response date"}.</p> : null}
          </Section>

          <Section title="Approval">
            {o.approval === null ? (
              <p className="text-[14px] text-(--ap-muted)">{offersAreLive() && o.allowedActions.includes("send") ? "The pay is within the job's salary range, so it can be sent without another approval." : offersAreLive() && o.sentAt ? "Sent without another approval: the pay was within the job's salary range." : isOps ? "Not approved yet. As Head of Operations you can approve it directly." : "Not submitted yet. Once you submit it, Operations reviews it."}</p>
            ) : o.approval.state === "waiting" ? (
              <p className="flex flex-wrap items-center gap-2 text-[15px]">
                {isOps ? (
                  <>
                    <StatusChip tone="warn">Waiting for your decision</StatusChip> HR submitted this offer. Approve it, or withdraw it.
                  </>
                ) : (
                  <>
                    <StatusChip tone="warn">Waiting for Operations</StatusChip> You can withdraw the offer while it waits.
                  </>
                )}
              </p>
            ) : (
              <p className="flex flex-wrap items-center gap-2 text-[15px]">
                <StatusChip tone="ok">Approved</StatusChip> by <b>{o.approval.by}</b>
                {o.approval.at ? `, ${formatIsoDate(o.approval.at)}` : ""}
              </p>
            )}
            <p className="mt-2.5 text-[13px] text-(--ap-muted)">{isOps ? offersAreLive() ? "Pay outside the job's salary range needs your approval." : "HR submits an offer; only Operations approves it (REC-001). You approve directly, so there is nothing to submit." : offersAreLive() ? "Pay outside the job's salary range needs the Head of Operations." : "Read-only. HR submits an offer; only Operations approves it (REC-001). HR has no approve action."}</p>
          </Section>

          <Section title="Offer details">
            <Facts
              items={[
                { label: "Applicant", value: o.applicant.name },
                { label: "Vacancy", value: o.vacancy },
                { label: "Client and outlet", value: `${o.client}, ${o.outlet}` },
                { label: "Role", value: o.role },
                { label: "Employment type", value: o.employmentType },
                { label: "Location", value: o.location || "Not set" },
                { label: "Reporting to", value: o.reportingTo || "Not set" },
                { label: "Start date", value: formatYmd(o.startDate) },
                { label: "Respond by", value: o.expiresAt ? formatYmd(o.expiresAt) : "No expiry set" },
                { label: "Sent", value: o.sentAt ? formatIsoDate(o.sentAt) : "Not sent" },
                { label: "Viewed", value: o.viewedAt ? formatIsoDate(o.viewedAt) : "Not yet" },
                { label: "Answered", value: o.respondedAt ? formatIsoDate(o.respondedAt) : "Not yet" },
              ]}
            />
          </Section>

          <Section title="Pay terms">
            <ul className="m-0 flex list-none flex-col p-0">
              {o.pay.map((p) => (
                <li key={p.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-(--ap-line-2) py-2.5 last:border-b-0">
                  <span className="min-w-0 text-[15px] break-words">
                    <b>{p.label}</b>
                    <span className="block text-[14px] text-(--ap-ink-2)">{p.value}</span>
                  </span>
                  <StatusChip tone={p.visibility === "public" ? "ok" : "mute"}>{p.visibility === "public" ? "Public" : "Internal only"}</StatusChip>
                </li>
              ))}
            </ul>
            <p className="mt-2.5 text-[13px] text-(--ap-muted)">Public lines are shown to the applicant. Internal-only lines stay with HR and Operations.</p>
          </Section>

          {o.status === "accepted" ? (
            <Section title="Convert to staff">
              {o.activation ? (
                <div>
                  <p className="flex flex-wrap items-center gap-2 text-[15px]">
                    <StatusChip tone={o.activation.placed ? "ok" : "warn"}>{o.activation.placed ? "Placed" : offersAreLive() ? "Starts on the start date" : "Pending activation"}</StatusChip> Created {formatIsoDate(o.activation.createdAt)} by {o.activation.createdBy}
                  </p>
                  <div className="mt-3">
                    <Facts
                      items={[
                        ...(o.activation.staffReference ? [{ label: "Staff number", value: o.activation.staffReference }] : []),
                        { label: "Client", value: o.activation.clientName },
                        { label: "Outlet", value: o.activation.outletName },
                        { label: "Role", value: o.activation.role },
                        { label: "Start date", value: formatYmd(o.activation.startDate) },
                      ]}
                    />
                  </div>
                  <p className="mt-3 text-[13px] text-(--ap-muted)">Staff access is added to the same account. {offersAreLive() ? "It opens once they accept the staff agreements and their start date arrives." : "It is not active until the placement is confirmed."}</p>
                </div>
              ) : (
                <p className="text-[14px] leading-snug text-(--ap-ink-2)">{o.applicant.name} accepted. Convert them to staff to add staff access to the same person and record their first assignment. No second account is created.</p>
              )}
              {offersAreLive() ? null : <div className="mt-3">
                <NeedsConfirmation>Which lifecycle point switches staff access on, and who confirms the placement.</NeedsConfirmation>
              </div>}
            </Section>
          ) : null}

          <Section title="History">
            <ActivityList items={o.history} />
          </Section>
        </div>

        <aside className="@container flex min-w-0 flex-col gap-4 min-[1100px]:sticky min-[1100px]:top-4" aria-label="What the applicant sees">
          <Section title="What the applicant sees">
            <ApplicantPreview
              status={o.status}
              data={{ role: o.role, outlet: o.outlet, client: o.client, location: o.location, employmentType: o.employmentType, startDate: o.startDate, reportingTo: o.reportingTo, expiresAt: o.expiresAt, letterFileName: o.letterFileName, pay: o.pay }}
            />
            {o.status !== "withdrawn" ? (
              <Link href={`/admin/recruitment/offers/${o.id}/letter`} className="ap-btn ap-btn-s mt-3 h-11 w-full">
                View letter / Download PDF
              </Link>
            ) : null}
          </Section>
          {SHOW_PROTOTYPE_CONTROLS && (o.status === "pending-approval" || o.status === "sent" || o.status === "viewed") ? <DevControls o={o} busy={busy} run={run} /> : null}
        </aside>
      </div>
      </PhoneMore>

      {askSheets}
    </div>
  );
}

/** DEV ONLY: stands in for the Operations app and the Applicant app so the whole lifecycle can be exercised. Delete with the mock. */
function DevControls({ o, busy, run }: { o: OfferDetail; busy: boolean; run: (work: () => Promise<OfferDetail>, done: string) => Promise<void> }) {
  const btn = "ap-btn ap-btn-s ap-btn-sm";
  return (
    <section className="rounded-2xl border border-dashed border-(--ap-line) p-4" aria-label="Prototype controls">
      <b className="text-[13px] text-(--ap-muted)">Prototype only: simulate the other side</b>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {o.status === "pending-approval" ? (
          <button type="button" disabled={busy} className={btn} onClick={() => run(() => devSimulateOperationsApproval(o.id), "Simulated: Operations approved the offer.")}>
            Operations approves
          </button>
        ) : null}
        {o.status === "sent" ? (
          <button type="button" disabled={busy} className={btn} onClick={() => run(() => devSimulateApplicantResponse(o.id, "viewed"), "Simulated: the applicant opened the offer.")}>
            Applicant opens it
          </button>
        ) : null}
        {o.status === "sent" || o.status === "viewed" ? (
          <>
            <button type="button" disabled={busy} className={btn} onClick={() => run(() => devSimulateApplicantResponse(o.id, "accepted"), "Simulated: the applicant accepted.")}>
              Applicant accepts
            </button>
            <button type="button" disabled={busy} className={btn} onClick={() => run(() => devSimulateApplicantResponse(o.id, "declined"), "Simulated: the applicant declined.")}>
              Applicant declines
            </button>
          </>
        ) : null}
      </div>
    </section>
  );
}

function Back() {
  return (
    <Link href={OFFERS_HREF} className="ap-hit mb-3 inline-flex items-center gap-1.5 text-[14px] font-bold text-(--ap-violet) hover:text-(--ap-plum) max-[767px]:hidden">
      <ChevronLeft className="size-4" aria-hidden="true" /> Offers
    </Link>
  );
}

function DetailSkeleton() {
  const sk = "ap-shimmer rounded-2xl";
  return (
    <div role="status" aria-busy="true" aria-label="Loading offer">
      <Back />
      <div className={`${sk} mb-4 h-[150px]`} />
      <div className={`${sk} mb-4 h-[90px]`} />
      <div className={`${sk} h-[300px]`} />
    </div>
  );
}
