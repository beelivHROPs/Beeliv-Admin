"use client";

/**
 * Interview detail + scorecard (spec 6.4, 14, 16). Criteria come from the
 * adapter (configurable). Ratings are 1-5; the total is a guide and the human
 * recommendation is chosen separately. Saving is in-memory in the mock and
 * appends a history entry. This screen never approves or selects anyone: final
 * approval belongs to Operations (HR only submits from the applicant record).
 * Reused: Card/CARD, StatusChip (Client), RowMenu-free buttons, Disc, Initials,
 * NoticeBanner, ErrorPanel, EmptyState, RelativeTime.
 */
import { PaHead } from "@/components/admin/phone/PaHead";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ActionsMenu } from "@/components/admin/applicants/ActionsMenu";
import { useState } from "react";
import { Calendar, Check, ChevronLeft, MapPin, Users, Video } from "@/components/applicant/icons";
import { DETAIL_TITLE, EmptyState } from "@/components/applicant/primitives";
import { CARD } from "@/components/applicant/SectionCard";
import { RelativeTime } from "@/components/applicant/RelativeTime";
import { Disc } from "@/components/admin/overview/Disc";
import { Initials } from "@/components/admin/overview/Sections";
import { ErrorPanel } from "@/components/staff/ErrorPanel";
import { applicantHref } from "@/lib/admin/links";
import { saveInterviewScorecard, useInterview } from "@/lib/admin/interviews/hooks";
import { useCan } from "@/lib/admin/role-access";
import { SCORER_LABEL } from "@/lib/journeys/types";
import { METHOD_LABEL, OUTCOME_LABEL, PREVIEW_RECOMMENDATIONS, RECOMMENDATION_LABEL, type InterviewDetail, type InterviewOutcome, type InterviewRecommendation } from "@/lib/admin/interviews/types";
import { StatusChip } from "@/components/client/StatusChip";
import { StarRating } from "@/components/shared/StarRating";
import { COVER_ROUND, PD_CTA, PhoneAction, PhoneDetailHead, PhoneFacts, PhoneMore, PhoneStickyAction } from "@/components/admin/PhoneDetail";
import { InterviewDialogs, type Intent } from "./InterviewDialogs";
import { InterviewStatusChip, InterviewStatusPill, NoticeBanner, RestrictedPanel, type Notice } from "./ui";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { TopbarMenu } from "@/components/admin/PhoneDetail";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import "@/components/admin/phone/pa.css";
import { chipOfInterview } from "./PhoneInterviews";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const H2 = "ap-serif mb-3 text-[18px] leading-tight";

function Back() {
  return (
    <Link href="/admin/recruitment/interviews" className="ap-hit mb-3 inline-flex items-center gap-1.5 text-[15px] font-bold text-(--ap-violet) hover:text-(--ap-plum) max-[767px]:hidden">
      <ChevronLeft className="size-4" aria-hidden="true" /> Interviews
    </Link>
  );
}

export function InterviewDetailView({ id }: { id: string }) {
  const live = useInterview(id);
  const router = useRouter();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [intent, setIntent] = useState<Intent | null>(null);
  const mayScoreCap = useCan("interviews.score");
  const phone = useIsPhone();
  const [panel, setPanel] = useState<"score" | "history" | "menu" | null>(null);

  if (live.status === "restricted") return <RestrictedPanel title="Interview" what="This interview" />;
  if (live.status === "error") {
    return (
      <>
        <Back />
        <ErrorPanel title="We could not load this interview" retry={live.retry} />
      </>
    );
  }
  if (live.status === "empty") {
    return (
      <>
        <Back />
        <div className="ap-card rounded-[20px] p-6 min-[768px]:p-8">
          <EmptyState icon={Users} title="Interview not found" description="This interview does not exist or is outside your assigned clients and outlets." />
        </div>
      </>
    );
  }
  const d = live.data;
  if (!d) return <DetailSkeleton />;
  const c = d.capabilities;
  // Scoring controls are hidden (never greyed) for roles that may not score this stage.
  // Live: the server already decided (canManage + client scope); no client-side role check on top.
  const canScore = c.canScore && (d.liveResult ? true : mayScoreCap);
  // Phones: Reschedule (or Join) is an outline action and the scorecard / Schedule is the sticky button; the rest sits in the cover's More menu.
  const phoneMenu = [
    ...(c.canSchedule && canScore ? [{ label: "Schedule interview", onSelect: () => setIntent({ kind: "schedule", row: d }) }] : []),
    ...(c.canCancel ? [{ label: "Cancel interview", tone: "danger" as const, onSelect: () => setIntent({ kind: "cancel", row: d }) }] : []),
  ];

  const dialogs = intent ? (
    <InterviewDialogs
      key={`${intent.kind}-${intent.row?.id}`}
      intent={intent}
      interviewers={d.interviewerOptions}
      schedulable={[]}
      onClose={() => setIntent(null)}
      onSaved={(next, text, sound) => {
        setIntent(null);
        setNotice({ kind: "ok", text, sound });
        if (next.id !== d.id) router.replace(`/admin/recruitment/interviews/${next.id}`);
        else live.setData(next);
      }}
      onFailed={(text) => {
        setIntent(null);
        setNotice({ kind: "error", text });
      }}
    />
  ) : null;

  if (phone) {
    // Stage 3 phone, design sheet PA_Interview: head card, Details, rows (Score and notes, Reschedule, Applicant profile, History), one floating action.
    const chip = chipOfInterview(d);
    const CH = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="flex-none text-(--ap-muted)"><path d="M9 6l6 6-6 6" /></svg>;
    const tile = (path: React.ReactNode) => <span className="pa-tile-ic" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{path}</svg></span>;
    const facts: [string, React.ReactNode][] = [
      ["When", d.at ? new Date(d.at).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "Not booked yet"],
      ...(d.at ? [["Length", `${d.durationMins} minutes`] as [string, React.ReactNode]] : []),
      ...(d.method ? [["Method", METHOD_LABEL[d.method]] as [string, React.ReactNode]] : []),
      ...(d.location ? [["Where", d.location] as [string, React.ReactNode]] : []),
      ...(d.link ? [["Link", <a key="l" href={d.link} target="_blank" rel="noopener noreferrer" className="pa-link">Join the call</a>] as [string, React.ReactNode]] : []),
      ["Interviewer", d.interviewer?.name ?? "Not set"],
      ...(d.clientRequest ? [["Requested by", d.clientRequest.by] as [string, React.ReactNode], ["Client", d.clientRequest.joins ? "Joining the call" : "Not joining"] as [string, React.ReactNode]] : []),
    ];
    const primary = c.canSchedule && !d.at ? { label: "Schedule interview", run: () => setIntent({ kind: "schedule", row: d }) } : canScore ? { label: d.scorecard.submittedAt ? "Update score and notes" : "Add score and notes", run: () => setPanel("score") } : null;
    return (
      <div className="pa pa-body" style={{ gap: 12, paddingBottom: primary ? 96 : undefined }}>
        {c.canCancel ? (
          <TopbarMenu>
            <button type="button" className="pa-dk-rb flex size-10 flex-none items-center justify-center rounded-full bg-white text-[#1f1a20] shadow-[0_1px_2px_rgba(28,18,40,.06),0_6px_14px_-6px_rgba(28,18,40,.18)]" aria-label="More actions" onClick={() => setPanel("menu")}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="18" cy="12" r="1.6" /></svg>
            </button>
          </TopbarMenu>
        ) : null}
        <PaHead avatar={<AdminAvatar name={d.candidateName} placementId={d.applicantId} size={48} />} name={d.candidateName} sub={`${d.vacancy} · ${d.client}`} chip={[chip.text, chip.tone]} />
        <NoticeBanner notice={notice} onClose={() => setNotice(null)} />
        {d.status === "scheduled" && d.clientRequest?.declined ? <ClientDeclined r={d.clientRequest} /> : null}
        <p className="pa-cap" style={{ marginBottom: -6 }}>{d.stageName || "Details"}</p>
        <div className="pa-card">{facts.map(([k, v]) => <div key={k} className="pa-kv"><span>{k}</span><b>{v}</b></div>)}</div>
        <div className="pa-card">
          {canScore || d.scorecard.submittedAt || d.liveResult ? (
            <button type="button" aria-haspopup="dialog" onClick={() => setPanel("score")} className="pa-row w-full text-left">{tile(<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />)}<span className="min-w-0 flex-1"><span className="pa-nm block text-[15px]!">Score and notes</span><span className="pa-sub block">{d.scorecard.submittedAt ? "Saved" : "After the interview"}</span></span>{CH}</button>
          ) : null}
          {c.canReschedule ? <button type="button" aria-haspopup="dialog" onClick={() => setIntent({ kind: "reschedule", row: d })} className="pa-row w-full text-left">{tile(<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />)}<span className="min-w-0 flex-1"><span className="pa-nm block text-[15px]!">Reschedule</span><span className="pa-sub block">Pick a new time</span></span>{CH}</button> : null}
          <Link href={applicantHref(d.applicantId)} className="pa-row">{tile(<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20a8 8 0 0 1 16 0" />)}<span className="min-w-0 flex-1"><span className="pa-nm block text-[15px]!">Applicant profile</span></span>{CH}</Link>
          <button type="button" aria-haspopup="dialog" onClick={() => setPanel("history")} className="pa-row w-full text-left">{tile(<path d="M12 7v5l3 2M3 12a9 9 0 1 0 3-6.7M3 4v4h4" />)}<span className="min-w-0 flex-1"><span className="pa-nm block text-[15px]!">History</span></span>{CH}</button>
        </div>
        {primary ? <div className="pa-foot pa-foot-bare"><button type="button" className="pa-pbtn" onClick={primary.run}>{primary.label}</button></div> : null}
        <PaSheet title="Score and notes" open={panel === "score"} onClose={() => setPanel(null)}>
          <div className="pa-applicant-panel flex flex-col gap-3 pb-4">
            <Scorecard key={`${d.id}-${d.scorecard.submittedAt ?? "new"}-${canScore}`} d={d} editable={canScore} onSaved={(next) => { live.setData(next); setPanel(null); setNotice({ kind: "ok", text: "Score and notes saved. They are in the interview history." }); }} onFailed={() => setNotice({ kind: "error", text: "We could not save the scorecard. Nothing was changed. Please try again." })} />
          </div>
        </PaSheet>
        <PaSheet title="History" open={panel === "history"} onClose={() => setPanel(null)}>
          <div className="pa-applicant-panel flex flex-col gap-3 pb-4"><History d={d} />{d.pathway.length ? <Pathway d={d} /> : null}</div>
        </PaSheet>
        <PaSheet title="More actions" open={panel === "menu"} onClose={() => setPanel(null)}>
          {c.canCancel ? <PaSheetRow title="Cancel interview" sub="The applicant is told; the record is kept" onClick={() => { setPanel(null); setIntent({ kind: "cancel", row: d }); }} /> : null}
        </PaSheet>
        {dialogs}
      </div>
    );
  }

  return (
    <div>
      <Back />
      {/* Phones: cover, one status, Applicant / Reschedule, a short counted list, ONE sticky primary action. The scorecard stays in view; history and pathway are folded. */}
      <PhoneDetailHead
        backHref="/admin/recruitment/interviews"
        backLabel="Interviews"
        visual={{ kind: "person", name: d.candidateName, placementId: d.applicantId }}
        title={d.candidateName}
        status={<InterviewStatusPill status={d.status} />}
        line={`${d.stageName} · ${d.vacancy}, ${d.client}`}
        actions={
          <>
            <PhoneAction href={applicantHref(d.applicantId)} label="Applicant" />
            {c.canReschedule ? <PhoneAction label="Reschedule" onClick={() => setIntent({ kind: "reschedule", row: d })} /> : d.link ? <PhoneAction href={d.link} label="Join" /> : null}
          </>
        }
        menu={
          phoneMenu.length > 0 ? <ActionsMenu quiet alignEnd label="More actions" triggerClassName={COVER_ROUND} items={phoneMenu} /> : null
        }
      />
      <PhoneFacts
        title="Interview"
        rows={[
          { label: "When", value: d.at ? `${new Date(d.at).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}, ${d.durationMins} min` : "Not scheduled yet" },
          { label: "Interviewer", value: d.interviewer?.name ?? null },
          { label: "Method", value: d.method ? METHOD_LABEL[d.method] : null },
          { label: "Where", value: d.location || null },
        ]}
      />
      {canScore || c.canSchedule ? (
        <PhoneStickyAction>
          {canScore ? (
            <button type="button" onClick={() => document.getElementById("sc-h")?.scrollIntoView({ behavior: "smooth", block: "start" })} className={PD_CTA}>
              {d.scorecard.submittedAt ? "Update scorecard" : "Fill in scorecard"}
            </button>
          ) : (
            <button type="button" onClick={() => setIntent({ kind: "schedule", row: d })} className={PD_CTA}>
              Schedule interview
            </button>
          )}
        </PhoneStickyAction>
      ) : null}
      <NoticeBanner notice={notice} onClose={() => setNotice(null)} />
      <header className={`${CARD} mb-4 max-[767px]:hidden`}>
        <div className="flex flex-col gap-5 min-[1100px]:flex-row min-[1100px]:items-start min-[1100px]:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <Initials name={d.candidateName} size="size-16" />
            <div className="min-w-0">
              <h1 className={`${DETAIL_TITLE} leading-tight break-words`}>{d.candidateName}</h1>
              <p className="mt-1 text-[14px] break-all text-(--ap-muted)">{d.applicantReference}</p>
              <p className="mt-2 text-[15px] leading-snug break-words">
                <b>{d.stageName}</b> for {d.vacancy}, {d.client}
              </p>
              {d.clientRequest ? (
                <p className="mt-1 text-[14px] text-(--ap-muted)">
                  Requested by <b className="text-(--ap-ink)">{d.clientRequest.by}</b> · {d.clientRequest.joins ? "Client joining the call" : "Beeliv runs it"}
                </p>
              ) : null}
              {d.status === "scheduled" && d.clientRequest?.declined ? <ClientDeclined r={d.clientRequest} /> : null}
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px] text-(--ap-ink-2)">
                <InterviewStatusChip status={d.status} />
                {d.at ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="size-4 shrink-0" aria-hidden="true" /> {when(d.at)}, {d.durationMins} min
                  </span>
                ) : (
                  <span className="text-(--ap-muted)">Not scheduled yet</span>
                )}
                {d.interviewer ? <span>Interviewer: {d.interviewer.name}</span> : null}
              </div>
              {d.method ? (
                <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-(--ap-muted)">
                  <span className="inline-flex items-center gap-1.5">
                    {d.method === "video" ? <Video className="size-4" aria-hidden="true" /> : <MapPin className="size-4" aria-hidden="true" />}
                    {METHOD_LABEL[d.method]}
                  </span>
                  {d.location ? <span>{d.location}</span> : null}
                  {d.link ? (
                    <span className="break-all">
                      Meeting link:{" "}
                      <a href={d.link} target="_blank" rel="noopener noreferrer" className="font-semibold text-(--ap-violet) underline">
                        {d.link}
                      </a>
                    </span>
                  ) : null}
                </p>
              ) : null}
            </div>
          </div>
          <div className={`flex flex-wrap gap-2.5 max-[600px]:flex-col min-[1100px]:max-w-[420px] min-[1100px]:justify-end`}>
            <span data-admin-detail="" hidden />
            {canScore ? (
              <button
                type="button"
                onClick={() => document.getElementById("sc-h")?.scrollIntoView({ behavior: "smooth", block: "start" })}
                className="ap-btn ap-btn-p h-12 px-5 text-white!"
              >
                {d.scorecard.submittedAt ? "Update scorecard" : "Fill in scorecard"}
              </button>
            ) : c.canSchedule ? (
              <button type="button" onClick={() => setIntent({ kind: "schedule", row: d })} className="ap-btn ap-btn-p h-12 px-5 text-white!">
                Schedule interview
              </button>
            ) : null}
            <ActionsMenu
              items={[
                ...(c.canSchedule && canScore ? [{ label: "Schedule interview", onSelect: () => setIntent({ kind: "schedule", row: d }) }] : []),
                ...(c.canReschedule ? [{ label: "Reschedule", onSelect: () => setIntent({ kind: "reschedule", row: d }) }] : []),
                { label: "View applicant", onSelect: () => router.push(applicantHref(d.applicantId)) },
                ...(c.canCancel ? [{ label: "Cancel interview", tone: "danger" as const, onSelect: () => setIntent({ kind: "cancel", row: d }) }] : []),
              ]}
            />
          </div>
        </div>
      </header>

      <div className="@container">
        <div className="grid grid-cols-1 gap-4 @min-[1000px]:grid-cols-[minmax(0,1fr)_320px] @min-[1000px]:items-start @min-[1000px]:gap-5">
          <div className="flex min-w-0 flex-col gap-4 @min-[1000px]:order-1">
            <Scorecard key={`${d.id}-${d.scorecard.submittedAt ?? "new"}-${canScore}`} d={d} editable={canScore} onSaved={(next) => { live.setData(next); setNotice({ kind: "ok", text: "Scorecard saved. It is in the interview history." }); }} onFailed={() => setNotice({ kind: "error", text: "We could not save the scorecard. Nothing was changed. Please try again." })} />
            <PhoneMore title="History">
              <History d={d} />
            </PhoneMore>
          </div>
          <aside className="flex flex-col gap-4 @min-[1000px]:order-2 @min-[1000px]:sticky @min-[1000px]:top-24">
            {d.pathway.length ? (
              <PhoneMore title="Pathway">
                <Pathway d={d} />
              </PhoneMore>
            ) : null}
          </aside>
        </div>
      </div>

      {intent ? (
        <InterviewDialogs
          key={`${intent.kind}-${intent.row?.id}`}
          intent={intent}
          interviewers={d.interviewerOptions}
          schedulable={[]}
          onClose={() => setIntent(null)}
          onSaved={(next, text, sound) => {
            setIntent(null);
            setNotice({ kind: "ok", text, sound });
            // Live: scheduling a "To schedule" record creates the interview under its own id.
            if (next.id !== d.id) router.replace(`/admin/recruitment/interviews/${next.id}`);
            else live.setData(next);
          }}
          onFailed={(text) => {
            setIntent(null);
            setNotice({ kind: "error", text });
          }}
        />
      ) : null}
    </div>
  );
}

/* ---------- scorecard ---------- */

function Scorecard({ d, editable, onSaved, onFailed }: { d: InterviewDetail; editable: boolean; onSaved: (d: InterviewDetail) => void; onFailed: () => void }) {
  const [ratings, setRatings] = useState<Record<string, number>>(d.scorecard.ratings);
  const [notes, setNotes] = useState(d.scorecard.notes);
  const [rec, setRec] = useState<InterviewRecommendation | null>(d.scorecard.recommendation);
  const [outcome, setOutcome] = useState<InterviewOutcome | null>(d.liveResult?.outcome ?? null);
  const liveResult = d.liveResult ?? null;
  const recs = liveResult?.recommendations ?? PREVIEW_RECOMMENDATIONS;
  // Live: Passed / Not passed is required, and a reason is required when Not passed.
  const outcomeMissing = !!liveResult && !outcome;
  const reasonMissing = !!liveResult && outcome === "not_passed" && !notes.trim();
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);

  const rated = d.criteria.filter((c) => ratings[c.id]).length;
  // Guide total only: rating x weight over the stage's criteria. It decides nothing.
  const total = d.criteria.reduce((a, c) => a + (ratings[c.id] ?? 0) * c.weight, 0);
  const maxTotal = d.criteria.reduce((a, c) => a + c.scale * c.weight, 0);
  const missing = rated < d.criteria.length || !rec || outcomeMissing || reasonMissing;

  async function save() {
    setTried(true);
    if (missing || !rec) return;
    setBusy(true);
    try {
      onSaved(await saveInterviewScorecard(d.id, { ratings, notes: notes.trim(), recommendation: rec, ...(outcome ? { outcome } : {}) }));
    } catch {
      onFailed();
    } finally {
      setBusy(false);
    }
  }

  if (!editable && liveResult && d.status === "completed") return <LiveResultView d={d} />;
  if (!editable) {
    return (
      <section className={CARD} aria-labelledby="sc-h">
        <h2 id="sc-h" className={H2}>
          Scorecard
        </h2>
        <p className="text-[15px] leading-snug text-(--ap-muted)">
          {d.status === "cancelled"
            ? "This interview was cancelled, so there is nothing to score."
            : d.status === "to-schedule"
              ? "The scorecard opens once the interview is scheduled."
              : liveResult
                ? "Your account can view this interview. Recording the result is done by HR for this client."
                : `Scoring for this stage is done by ${d.whoMayScore.map((r) => SCORER_LABEL[r]).join(", ") || "no one"}.`}
        </p>
      </section>
    );
  }

  return (
    <section className={CARD} aria-labelledby="sc-h">
      <h2 id="sc-h" className={H2}>
        Scorecard
      </h2>
      <p className="mb-4 text-[14px] leading-snug text-(--ap-muted)">Tap the stars to rate each criterion, from 1 (weak) up to 5 (excellent). The total is a guide only. Your recommendation is your own judgment.</p>
      <ul className="m-0 flex list-none flex-col gap-4 p-0">
        {d.criteria.map((c) => (
          <li key={c.id} className="border-b border-(--ap-line-2) pb-4 last:border-b-0 last:pb-0">
            <div className="flex flex-col gap-2 min-[640px]:flex-row min-[640px]:items-center min-[640px]:justify-between">
              <div className="min-w-0">
                <p id={`lbl-${c.id}`} className="text-[15px] font-bold">
                  {c.label}
                </p>
                {c.hint ? <p className="text-[13px] text-(--ap-muted)">{c.hint}</p> : null}
                {tried && !ratings[c.id] ? <p className="mt-1 text-[13px] font-semibold text-(--ap-rose)">Choose a rating.</p> : null}
              </div>
              <StarRating
                label={c.label}
                scale={c.scale}
                value={ratings[c.id] ?? null}
                onChange={(n) =>
                  setRatings((r) => {
                    const next = { ...r };
                    if (n === null) delete next[c.id];
                    else next[c.id] = n;
                    return next;
                  })
                }
              />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[15px] font-semibold tabular-nums" aria-live="polite">
        Total (guide only): {total} of {maxTotal} <span className="font-normal text-(--ap-muted)">({rated} of {d.criteria.length} rated)</span>
      </p>

      <label htmlFor="sc-notes" className="mt-5 block text-[14px] font-semibold text-(--ap-ink-2)">
        Interviewer notes{liveResult && outcome === "not_passed" ? " (required when Not passed)" : ""}
      </label>
      <textarea id="sc-notes" className="ap-input mt-1.5" rows={4} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />

      <p id="sc-rec" className="mt-5 text-[14px] font-semibold text-(--ap-ink-2)">
        Recommendation
      </p>
      <div role="radiogroup" aria-labelledby="sc-rec" className="mt-1.5 grid grid-cols-1 gap-2 min-[560px]:grid-cols-2">
        {recs.map((r) => {
          const on = rec === r;
          return (
            <button key={r} type="button" role="radio" aria-checked={on} onClick={() => setRec(r)} className={`flex h-12 items-center gap-2.5 rounded-xl border px-3.5 text-left text-[15px] font-bold transition-colors ${on ? "border-(--ap-violet) bg-(--ap-tint) text-(--ap-violet)" : "border-(--ap-line) text-(--ap-ink-2) hover:bg-(--ap-tint-soft)"}`}>
              <span className={`flex size-5 shrink-0 items-center justify-center rounded-full border ${on ? "border-(--ap-violet) bg-(--ap-violet) text-white" : "border-(--ap-faint)"}`}>{on ? <Check className="size-3.5" aria-hidden="true" /> : null}</span>
              {RECOMMENDATION_LABEL[r]}
            </button>
          );
        })}
      </div>
      {tried && !rec ? <p className="mt-1 text-[13px] font-semibold text-(--ap-rose)">Choose a recommendation.</p> : null}
      {liveResult ? (
        <>
          <p id="sc-out" className="mt-5 text-[14px] font-semibold text-(--ap-ink-2)">
            Result
          </p>
          <div role="radiogroup" aria-labelledby="sc-out" className="mt-1.5 grid grid-cols-1 gap-2 min-[560px]:grid-cols-2">
            {(Object.keys(OUTCOME_LABEL) as InterviewOutcome[]).map((o) => {
              const on = outcome === o;
              return (
                <button key={o} type="button" role="radio" aria-checked={on} onClick={() => setOutcome(o)} className={`flex h-12 items-center gap-2.5 rounded-xl border px-3.5 text-left text-[15px] font-bold transition-colors ${on ? "border-(--ap-violet) bg-(--ap-tint) text-(--ap-violet)" : "border-(--ap-line) text-(--ap-ink-2) hover:bg-(--ap-tint-soft)"}`}>
                  <span className={`flex size-5 shrink-0 items-center justify-center rounded-full border ${on ? "border-(--ap-violet) bg-(--ap-violet) text-white" : "border-(--ap-faint)"}`}>{on ? <Check className="size-3.5" aria-hidden="true" /> : null}</span>
                  {OUTCOME_LABEL[o]}
                </button>
              );
            })}
          </div>
          {tried && outcomeMissing ? <p className="mt-1 text-[13px] font-semibold text-(--ap-rose)">Choose Passed or Not passed.</p> : null}
          {tried && reasonMissing ? <p className="mt-1 text-[13px] font-semibold text-(--ap-rose)">Add a short reason in the notes.</p> : null}
          <p className="mt-3 text-[13px] leading-snug text-(--ap-muted)">Passed moves the applicant to Documentation. Not passed closes the application; the record and history are kept. The applicant never sees scores or notes.</p>
        </>
      ) : (
        <p className="mt-3 text-[13px] leading-snug text-(--ap-muted)">A recommendation to proceed does not select the candidate. Final approval belongs to Operations; HR submits for approval from the applicant record.</p>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy} onClick={() => void save()} className="ap-btn ap-btn-p h-12 px-6 text-white! max-[600px]:w-full">
          {busy ? "Saving..." : liveResult ? "Save result" : d.scorecard.submittedAt ? "Update scorecard" : "Save scorecard"}
        </button>
        {d.scorecard.submittedAt && d.scorecard.submittedBy ? (
          <span className="text-[13px] text-(--ap-muted)">
            Last saved by {d.scorecard.submittedBy} <RelativeTime iso={d.scorecard.submittedAt} />
          </span>
        ) : null}
      </div>
    </section>
  );
}

/** Live, completed: the recorded result, read only (a completed interview cannot be re-scored). */
function LiveResultView({ d }: { d: InterviewDetail }) {
  const total = d.criteria.reduce((a, c) => a + (d.scorecard.ratings[c.id] ?? 0), 0);
  const outcome = d.liveResult?.outcome ?? null;
  return (
    <section className={CARD} aria-labelledby="sc-h">
      <h2 id="sc-h" className={H2}>
        Scorecard
      </h2>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {d.criteria.map((c) => (
          <li key={c.id} className="flex flex-col gap-1 border-b border-(--ap-line-2) pb-3 last:border-b-0 last:pb-0 min-[640px]:flex-row min-[640px]:items-center min-[640px]:justify-between">
            <p className="text-[15px] font-bold">{c.label}</p>
            <StarRating label={c.label} scale={c.scale} value={d.scorecard.ratings[c.id] ?? null} readOnly />
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[15px] font-semibold tabular-nums">
        Total (guide only): {total} of {d.criteria.length * 5}
      </p>
      <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-[15px]">
        <dt className="text-(--ap-muted)">Recommendation</dt>
        <dd className="m-0 font-semibold">{d.scorecard.recommendation ? RECOMMENDATION_LABEL[d.scorecard.recommendation] : "Not recorded"}</dd>
        <dt className="text-(--ap-muted)">Result</dt>
        <dd className="m-0 font-semibold">{outcome ? OUTCOME_LABEL[outcome] : "Not recorded"}</dd>
        {d.scorecard.notes ? (
          <>
            <dt className="text-(--ap-muted)">Notes</dt>
            <dd className="m-0 whitespace-pre-wrap break-words">{d.scorecard.notes}</dd>
          </>
        ) : null}
      </dl>
      {d.scorecard.submittedAt ? (
        <p className="mt-3 text-[13px] text-(--ap-muted)">
          Recorded <RelativeTime iso={d.scorecard.submittedAt} />
        </p>
      ) : null}
    </section>
  );
}

/* ---------- history and pathway ---------- */

function History({ d }: { d: InterviewDetail }) {
  return (
    <section className={CARD} aria-labelledby="hist-h">
      <h2 id="hist-h" className={H2}>
        History
      </h2>
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {d.history.map((h) => (
          <li key={h.id} className="flex gap-3">
            <Disc icon={Check} tone="brand" className="size-8" />
            <div className="min-w-0 text-[14px] leading-snug">
              <p className="font-bold break-words">
                {h.action}
                {h.from || h.to ? <span className="font-normal text-(--ap-muted)"> ({h.from ? `${h.from} to ` : ""}{h.to})</span> : null}
              </p>
              {h.note ? <p className="break-words text-(--ap-ink-2)">{h.note}</p> : null}
              <p className="text-[13px] text-(--ap-muted)">
                {h.actor}, <RelativeTime iso={h.at} />
              </p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Pathway({ d }: { d: InterviewDetail }) {
  return (
    <section className={CARD} aria-labelledby="path-h">
      <h2 id="path-h" className={H2}>
        Interview stages
      </h2>
      <ol className="m-0 flex list-none flex-col gap-2.5 p-0">
        {d.pathway.map((p) => (
          <li key={p.stageId} className="flex items-center justify-between gap-3 text-[14px]">
            <span className={`min-w-0 break-words ${p.stageId === d.stageId ? "font-bold text-(--ap-violet)" : "text-(--ap-ink-2)"}`}>{p.stageName}</span>
            {p.state === "not-required" ? <StatusChip tone="mute">Not set up</StatusChip> : <InterviewStatusChip status={p.state} />}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[13px] leading-snug text-(--ap-muted)">Stages are configurable and some apply only where required. </p>
    </section>
  );
}

function DetailSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading interview">
      <div className="ap-shimmer mb-3 h-5 w-28 rounded-lg" />
      <div className="ap-shimmer mb-4 h-[170px] rounded-2xl" />
      <div className="ap-shimmer h-[360px] rounded-2xl" />
    </div>
  );
}

/** The client said they can't make the booked time: HR picks a new one (Reschedule clears this). */
function ClientDeclined({ r }: { r: NonNullable<InterviewDetail["clientRequest"]> }) {
  return (
    <p role="status" className="mt-2 rounded-xl bg-(--ap-warn-bg) px-3.5 py-2.5 text-[14px] leading-snug text-(--ap-ink)">
      <b>{r.by} can&apos;t make this time.</b> {r.declineNote ? `"${r.declineNote}" ` : ""}Reschedule to pick a new one.
    </p>
  );
}
