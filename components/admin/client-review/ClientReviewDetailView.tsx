"use client";

/**
 * Client Review detail (HR, spec 6.5). Candidate summary (masked), exactly what
 * the client sees in their profile pack, the client's feedback and comments,
 * submission details and history. Actions: Submit to client, Withdraw
 * submission, Record client feedback received outside the app, Return to
 * shortlist. HR never approves selection: the client's answer informs Beeliv
 * and Operations decides (REC-001). Which actions show comes from the adapter
 * (`capabilities`); the backend re-checks every action.
 *
 * Reused: Section / Facts / ActivityList / Restricted (vacancies parts),
 * AdminAvatar, Client StatusChip, RowMenu, EmptyState, ErrorPanel.
 */
import { PaHead } from "@/components/admin/phone/PaHead";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Group } from "@/components/admin/applicants/PhoneApplicantSection";
import { useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { RowMenu } from "@/components/admin/overview/RowMenu";
import { ActivityList, Facts, Restricted, Section } from "@/components/admin/vacancies/parts";
import { AttentionBadge } from "@/components/applicant/AttentionBadge";
import { CircleHelp, FileCheck2, LockKeyhole } from "@/components/applicant/icons";
import { DETAIL_TITLE, EmptyState } from "@/components/applicant/primitives";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { performApplicantAction } from "@/lib/admin/applicants/hooks";
import { ErrorPanel } from "@/components/staff/ErrorPanel";
import { useClientReview } from "@/lib/admin/client-review/hooks";
import type { ClientReviewDetail } from "@/lib/admin/client-review/types";
import { applicantHref } from "@/lib/admin/links";
import { ACTION_LABEL, useReviewActions, type ReviewAction } from "./actions";
import { dateTime, daysText, LIST_HREF, ReviewChip, submittedOn } from "./meta";
import { BackLink, DetailSkeleton, NoticeBanner, type Notice } from "./parts";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { TopbarMenu } from "@/components/admin/PhoneDetail";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import "@/components/admin/phone/pa.css";
import { chip } from "./PhoneClientReviews";

const BACK = <BackLink href={LIST_HREF} label="Client Review" />;

export function ClientReviewDetailView({ id }: { id: string }) {
  const live = useClientReview(id);
  const phone = useIsPhone() === true;
  // Phone: the content panels are their own pages (`?view=<key>`, pushed so the top-bar back returns here). Lead 2026-12-21.
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const rawView = params.get("view");
  const view = rawView === "pack" || rawView === "interview" || rawView === "feedback" || rawView === "history" ? rawView : null;
  const [panel, setPanel] = useState<null | "menu">(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const actions = useReviewActions({
    onDone: (d, text) => {
      live.setData(d);
      setNotice({ kind: "ok", text });
    },
    onError: (text) => setNotice({ kind: "error", text }),
  });

  async function moveToPool(name: string, applicantId: string) {
    await confirmAction({
      tone: "neutral",
      title: `Move ${name} to the Talent Pool?`,
      description: "They stay on record and can be matched to future roles. Their application and history are kept.",
      points: ["The move is written to their activity history."],
      confirmLabel: "Move to Talent Pool",
      onConfirm: async () => {
        try {
          await performApplicantAction(applicantId, { action: "talent-pool" });
          setNotice({ kind: "ok", text: `${name} was moved to the Talent Pool.` });
        } catch {
          setNotice({ kind: "error", text: `We could not move ${name}. Nothing was changed. Please try again.` });
        }
      },
    });
  }

  if (live.status === "error") {
    return (
      <>
        {BACK}
        <ErrorPanel title="We could not load this submission" retry={live.retry} />
      </>
    );
  }
  if (live.status === "restricted") {
    return (
      <>
        {BACK}
        <Restricted what="This submission" />
      </>
    );
  }
  if (live.status === "empty") {
    return (
      <>
        {BACK}
        <div className="ap-card rounded-[20px] p-6 min-[768px]:p-8">
          <h1 className="sr-only">Submission not found</h1>
          <EmptyState icon={CircleHelp} title="Submission not found" description="This submission does not exist or is outside your assigned clients and outlets." action={<Link href={LIST_HREF} className="ap-btn ap-btn-s ap-btn-sm">Back to Client Review</Link>} />
        </div>
      </>
    );
  }
  const d = live.data;
  if (!d) return <DetailSkeleton label="Client Review" />;

  const target = { id: d.id, name: d.candidateName, contacts: d.contacts };
  const cap = d.capabilities;
  const secondary: ReviewAction[] = [];
  if (cap.canRecordFeedback) secondary.push("record");
  if (cap.canWithdraw) secondary.push("withdraw");
  if (cap.canReturnToShortlist) secondary.push("return");

  if (phone) {
    const mainAction: ReviewAction | null = cap.canSubmit ? "submit" : cap.canRecordFeedback && d.decision === "awaiting" ? "record" : null;
    const menu = secondary.filter((a) => a !== mainAction);
    const pool = d.decision === "not-suitable" && d.status === "submitted";
    const when = (() => {
      if (!d.submittedAt) return "";
      const at = new Date(d.submittedAt); const today = new Date(); today.setHours(0, 0, 0, 0);
      const days = Math.round((today.getTime() - new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime()) / 86400000);
      return days <= 0 ? " today" : days === 1 ? " yesterday" : days < 7 ? ` ${days} days ago` : ` on ${at.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
    })();
    const CH = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none text-[#8a828c]"><path d="M9 6l6 6-6 6" /></svg>;
    const tile = (path: React.ReactNode) => <span className="pa-tile-ic soft" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{path}</svg></span>;
    const row = (key: "pack" | "interview" | "feedback" | "history", title: string, sub: string | null, icon: React.ReactNode) => (
      <button type="button" onClick={() => router.push(`${pathname}?view=${key}`, { scroll: true })} className="pa-row w-full text-left">
        {tile(icon)}
        <span className="min-w-0 flex-1"><span className="pa-nm block text-[15px]!">{title}</span>{sub ? <span className="pa-sub block">{sub}</span> : null}</span>
        {CH}
      </button>
    );
    const lastComment = d.comments[d.comments.length - 1];
    if (view) {
      const TITLE = { pack: "What the client sees", interview: "Interview and test summary", feedback: "Client feedback", history: "History" } as const;
      return (
        <div className="pa pa-body" style={{ gap: 12 }}>
          <div className="px-1">
            <h1 className="pa-h1 text-[24px]!">{TITLE[view]}</h1>
            <p className="pa-sub m-0 mt-1 whitespace-normal!">{d.candidateName} · {d.vacancy}</p>
          </div>
          {view === "pack" ? (
            <>
              <Group title="Profile summary"><p className="pa-a m-0 p-3.5 font-normal! leading-relaxed whitespace-pre-line">{d.pack.profileSummary}</p></Group>
              <Group title="Experience and skills">
                <div className="flex flex-col gap-3 p-3.5">
                  <p className="pa-a m-0 font-normal! leading-relaxed whitespace-pre-line">{d.pack.experienceSummary}</p>
                  {d.pack.skills.length ? <div className="flex flex-wrap gap-1.5">{d.pack.skills.map((k) => <span key={k} className="pa-chip mu">{k}</span>)}</div> : null}
                </div>
              </Group>
              <Group title="Approved documents" count={d.pack.documents.length ? String(d.pack.documents.length) : undefined}>
                {d.pack.documents.length ? d.pack.documents.map((n) => (
                  <div key={n} className="pa-row">{tile(<><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20z" /><path d="M14 3.5V8h4" /></>)}<span className="pa-nm min-w-0 flex-1 text-[15px]!">{n}</span></div>
                )) : <p className="pa-empty">None shared.</p>}
              </Group>
              <p className="pa-sub m-0 px-1 whitespace-normal!">Identity and banking details are never shared with the client.</p>
            </>
          ) : view === "interview" ? (
            <Group title="Summary sent to the client"><p className="pa-a m-0 p-3.5 font-normal! leading-relaxed whitespace-pre-line">{d.pack.interviewSummary}</p></Group>
          ) : view === "feedback" ? (
            <>
              <Group title="Client's answer">
                <div className="pa-qa"><span className="pa-q">Current answer</span><span className="pa-a"><ReviewChip status={d.status} decision={d.decision} /></span></div>
              </Group>
              <Group title="Comments" count={d.comments.length ? String(d.comments.length) : undefined}>
                {d.comments.length === 0 ? <p className="pa-empty">No comments from the client.</p> : d.comments.map((c) => (
                  <div key={c.id} className="pa-qa"><span className="pa-q">{c.source === "recorded-by-hr" ? `Recorded by ${c.by}` : c.by} · {dateTime(c.at)}</span><span className="pa-a whitespace-pre-line">{c.text}</span></div>
                ))}
              </Group>
              {d.submissionNote ? <Group title="Note sent with the profile"><p className="pa-a m-0 p-3.5 font-normal! leading-relaxed whitespace-pre-line">{d.submissionNote}</p></Group> : null}
            </>
          ) : (
            <Group title="What happened">
              {d.history.length === 0 ? <p className="pa-empty">Nothing has happened yet.</p> : [...d.history].reverse().map((h) => (
                <div key={h.id} className="pa-qa">
                  <span className="pa-a">{h.action}</span>
                  <span className="pa-q">{h.actor} · {dateTime(h.at)}{h.from || h.to ? ` · ${h.from ?? "None"} to ${h.to ?? "None"}` : ""}</span>
                  {h.note ? <span className="pa-q-note">{h.note}</span> : null}
                </div>
              ))}
            </Group>
          )}
        </div>
      );
    }
    return (
      <div className="pa pa-body" style={{ gap: 12 }}>
        {menu.length > 0 || pool ? (
          <TopbarMenu>
            <button type="button" className="pa-dk-rb flex size-10 flex-none items-center justify-center rounded-full bg-white text-[#1f1a20] shadow-[0_1px_2px_rgba(28,18,40,.06),0_6px_14px_-6px_rgba(28,18,40,.18)]" aria-label="More actions" disabled={actions.busy} onClick={() => setPanel("menu")}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="18" cy="12" r="1.6" /></svg>
            </button>
          </TopbarMenu>
        ) : null}
        <PaHead avatar={<AdminAvatar name={d.candidateName} photoUrl={d.photoUrl} placementId={d.applicantId} size={48} />} name={d.candidateName} sub={`${d.vacancy} · ${d.status === "ready" ? d.client : `sent to ${d.client}${when}`}`} chip={chip(d)} />
        <NoticeBanner notice={notice} onClose={() => setNotice(null)} />
        <div className="pa-card overflow-hidden">
          {row("pack", "What the client sees", "Profile, experience, approved documents", <><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></>)}
          {row("interview", "Interview and test summary", null, <><path d="M9 4h6v3H9zM7 5.5H5.5v15h13v-15H17" /><path d="M9 13l2 2 4-4" /></>)}
          {row("feedback", "Client feedback", lastComment ? lastComment.text : d.decision === "awaiting" && d.status === "submitted" ? "No answer yet" : "No comments", <path d="M4 5h16v11H8l-4 4z" />)}
          {row("history", "History", null, <path d="M12 7v5l3 2M3 12a9 9 0 1 0 3-6.7M3 4v4h4" />)}
          <Link href={applicantHref(d.applicantId)} className="pa-row">
            {tile(<><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></>)}
            <span className="min-w-0 flex-1"><span className="pa-nm block text-[15px]!">Applicant profile</span></span>
            {CH}
          </Link>
        </div>
        <div className="pa-card">
          <div className="pa-kv"><span>Experience</span><b>{d.experienceYears === null ? "Not set" : `${d.experienceYears} years`}</b></div>
          <div className="pa-kv"><span>Identity number</span><b>{d.identityMasked}</b></div>
          <div className="pa-kv"><span>Sent to</span><b>{d.submittedTo ? d.submittedTo.name : "Not sent"}</b></div>
          {d.daysWaiting !== null ? <div className="pa-kv"><span>Waiting</span><b>{daysText(d.daysWaiting)}{d.overdue ? " (overdue)" : ""}</b></div> : null}
        </div>
        {mainAction === "record" ? <p className="m-0 text-[13px] text-(--ap-muted)">Record the client&apos;s answer here if they replied by phone or email.</p> : null}
        <p className="m-0 text-[13px] text-(--ap-muted)">The client&apos;s answer informs Beeliv. Final approval belongs to Operations.</p>
        {mainAction ? <div className="pa-foot pa-foot-bare"><button type="button" className="pa-pbtn" disabled={actions.busy} onClick={() => actions.start(target, mainAction)}>{mainAction === "record" ? "Record client\u2019s answer" : ACTION_LABEL[mainAction]}</button></div> : null}

        <PaSheet title="More actions" open={panel === "menu"} onClose={() => setPanel(null)}>
          {menu.map((a) => <PaSheetRow key={a} title={<span className={a === "withdraw" ? "text-[#b4233c]" : undefined}>{ACTION_LABEL[a]}</span>} onClick={() => { setPanel(null); actions.start(target, a); }} />)}
          {pool ? <PaSheetRow title="Move to Talent Pool" onClick={() => { setPanel(null); void moveToPool(d.candidateName, d.applicantId); }} /> : null}
        </PaSheet>
        {actions.dialog}
      </div>
    );
  }

  return (
    <div>
      {BACK}
      <header className="ap-card mb-4 rounded-[20px] p-5 min-[768px]:p-6">
        <div className="flex flex-col gap-5 min-[1100px]:flex-row min-[1100px]:items-start min-[1100px]:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <AdminAvatar name={d.candidateName} photoUrl={d.photoUrl} placementId={d.applicantId} size={64} />
            <div className="min-w-0">
              <h1 className={`${DETAIL_TITLE} leading-tight break-words`}>{d.candidateName}</h1>
              <p className="mt-1 text-[13px] break-all text-(--ap-muted)">{d.applicantReference}</p>
              <p className="mt-2 text-[15px] leading-snug break-words">
                {d.vacancy} · <b>{d.client}</b>
                {d.outlet && d.outlet !== d.client ? `, ${d.outlet}` : ""}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px] text-(--ap-ink-2)">
                <ReviewChip status={d.status} decision={d.decision} />
                {d.recordedByHr ? <span>Recorded by HR</span> : null}
                <span>Submitted: {submittedOn(d.submittedAt)}</span>
                {d.daysWaiting !== null ? (
                  <span className="inline-flex items-center gap-1.5">
                    {d.overdue ? <AttentionBadge className="size-5" halo={false} /> : null}
                    Waiting {daysText(d.daysWaiting)}
                    {d.overdue ? " (overdue)" : ""}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 max-[600px]:flex-col max-[600px]:items-stretch min-[1100px]:max-w-[460px] min-[1100px]:justify-end">
            {cap.canSubmit ? (
              <button type="button" disabled={actions.busy} onClick={() => actions.start(target, "submit")} className="ap-btn ap-btn-p h-12 px-5 text-[15px] font-semibold text-white!">
                {ACTION_LABEL.submit}
              </button>
            ) : null}
            <Link href={applicantHref(d.applicantId)} className="ap-btn ap-btn-s h-12 px-5 text-[15px] font-semibold">
              View applicant
            </Link>
            {d.decision === "not-suitable" && d.status === "submitted" ? (
              <button type="button" onClick={() => void moveToPool(d.candidateName, d.applicantId)} className="ap-btn ap-btn-s h-12 px-5 text-[15px] font-semibold">
                Move to Talent Pool
              </button>
            ) : null}
            {secondary.length > 0 ? <RowMenu keep label={`More actions for ${d.candidateName}`} items={secondary.map((a) => ({ label: ACTION_LABEL[a], tone: a === "withdraw" ? ("danger" as const) : ("default" as const), onSelect: () => actions.start(target, a) }))} /> : null}
          </div>
        </div>
        <p className="mt-4 border-t border-(--ap-line-2) pt-3 text-[13px] text-(--ap-muted)">The client&apos;s answer informs Beeliv. It does not approve or hire anyone. Final approval belongs to Operations.</p>
      </header>

      <NoticeBanner notice={notice} onClose={() => setNotice(null)} />

      <div className="grid grid-cols-1 gap-4 min-[1100px]:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <div className="flex min-w-0 flex-col gap-4">
          <Section title="Candidate summary">
            <div className="@container">
              <Facts
                items={[
                  { label: "Applying for", value: d.vacancy },
                  { label: "Client / outlet", value: `${d.client}${d.outlet && d.outlet !== d.client ? `, ${d.outlet}` : ""}` },
                  { label: "Experience", value: d.experienceYears === null ? "Not set" : `${d.experienceYears} years` },
                  {
                    label: "Identity number",
                    value: (
                      <span className="inline-flex items-center gap-1.5 text-(--ap-muted)">
                        <LockKeyhole className="size-3.5" aria-hidden="true" /> {d.identityMasked}
                      </span>
                    ),
                  },
                ]}
              />
            </div>
            <p className="mt-3 text-[13px] text-(--ap-muted)">Identity and banking details stay hidden here and are never shared with the client.</p>
          </Section>

          <Section title="What the client sees">
            <p className="mb-3 text-[13px] text-(--ap-muted)">This is the profile pack the client opens from their Recruitment page. Only Beeliv-approved fields are shown.</p>
            <div className="flex flex-col gap-4">
              <Block title="Profile summary">
                <p className="text-[15px] leading-[1.6] text-(--ap-ink-2)">{d.pack.profileSummary}</p>
              </Block>
              <Block title="Relevant experience and skills">
                <p className="text-[15px] leading-[1.6] text-(--ap-ink-2)">{d.pack.experienceSummary}</p>
                <ul className="m-0 mt-3 flex list-none flex-wrap gap-1.5 p-0" aria-label="Skills">
                  {d.pack.skills.map((s) => (
                    <li key={s} className="rounded-full bg-(--ap-tint) px-3 py-1 text-[13px] font-semibold text-(--ap-violet)">
                      {s}
                    </li>
                  ))}
                </ul>
              </Block>
              <Block title="Interview and assessment summary">
                <p className="text-[15px] leading-[1.6] text-(--ap-ink-2)">{d.pack.interviewSummary}</p>
              </Block>
              <Block title="Approved documents (names only)">
                <ul className="m-0 flex list-none flex-col gap-2 p-0">
                  {d.pack.documents.map((n) => (
                    <li key={n} className="flex items-center gap-3 rounded-xl border border-(--ap-line-2) bg-(--ap-tint-soft) px-3.5 py-2.5">
                      <FileCheck2 className="size-[18px] shrink-0 text-(--ap-violet)" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-(--ap-ink)">{n}</span>
                    </li>
                  ))}
                </ul>
              </Block>
            </div>
          </Section>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <FeedbackSection d={d} />
          <Section title="Submission">
            <Facts items={[{ label: "Sent to", value: d.submittedTo ? `${d.submittedTo.name}, ${d.submittedTo.role}` : "Not submitted" }, { label: "Note to the client", value: d.submissionNote ?? "None" }]} />
          </Section>
          <Section title="History">
            <ActivityList items={d.history.map((h) => ({ id: h.id, actor: h.actor, at: h.at, action: h.action, from: h.from, to: h.to, reason: h.note ?? undefined }))} />
          </Section>
        </div>
      </div>
      {actions.dialog}
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-1.5 text-[14px] font-bold text-(--ap-ink)">{title}</h3>
      {children}
    </div>
  );
}

function FeedbackSection({ d }: { d: ClientReviewDetail }) {
  return (
    <Section title="Client feedback">
      <div className="flex flex-wrap items-center gap-2 text-[14px] text-(--ap-muted)">
        Current: <ReviewChip status={d.status} decision={d.decision} />
      </div>
      {d.status === "submitted" && d.decision === "awaiting" ? <p className="mt-3 text-[14px] text-(--ap-muted)">The client has not answered yet. If they answered by phone or in person, use Record client feedback.</p> : null}
      {d.comments.length === 0 ? (
        <p className="mt-3 text-[14px] text-(--ap-muted)">No comments from the client.</p>
      ) : (
        <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
          {d.comments.map((c) => (
            <li key={c.id} className="rounded-xl bg-(--ap-tint-soft) px-3.5 py-2.5">
              <p className="text-[14px] leading-snug break-words text-(--ap-ink-2)">{c.text}</p>
              <span className="mt-1 block text-[12px] text-(--ap-muted)">
                {c.source === "recorded-by-hr" ? `Recorded by ${c.by}` : c.by}, {dateTime(c.at)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
