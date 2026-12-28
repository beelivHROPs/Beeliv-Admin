"use client";

/**
 * One person's submission: every answer beside its question, automatic marks (only where Beeliv has CONFIRMED the answer
 * key), manual mark inputs (0 up to the points) for written answers and any choice question still waiting, a
 * recommendation (Proceed / Hold / Needs another stage, never decided by the score), and a history entry on every save.
 * Appraisals show the answers only. The person links to their applicant profile when they are an applicant.
 *
 * Reused: AdminAvatar (viewable), SelectMenu, DETAIL_TITLE, EmptyState, ErrorPanel, StatusChip (via parts), Section.
 */
import { PaHead } from "@/components/admin/phone/PaHead";
import Link from "next/link";
import { useState } from "react";
import { FileText, X } from "@/components/applicant/icons";
import { DETAIL_TITLE, EmptyState } from "@/components/applicant/primitives";
import { SelectMenu } from "@/components/applicant/SelectMenu";
import { ErrorPanel } from "@/components/staff/ErrorPanel";
import { StatusChip } from "@/components/client/StatusChip";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { formatAnswer } from "@/components/forms/QuestionField";
import { StarRating } from "@/components/shared/StarRating";
import { formatDateTimeFull } from "@/lib/admin/sort";
import { saveMarks, useSubmission } from "@/lib/admin/tests/hooks";
import type { SubmissionDetail } from "@/lib/admin/tests/adapter";
import { autoMark, SAMPLE_DEPARTMENTS } from "@/lib/admin/tests/store";
import type { FormSubmission } from "@/lib/forms/types";
import { AUDIENCE_LABEL, BackLink, DetailSkeleton, Notice, RECO_LABEL, Restricted, Section, SubmissionChip, applicantProfileHref, resultsHref } from "./parts";
import { explainCaught } from "@/lib/shared/error-messages";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import "@/components/admin/phone/pa.css";

type Reco = NonNullable<FormSubmission["recommendation"]>;
const NONE = "__none";
const RECO_OPTIONS = [{ value: NONE, label: "Not decided yet" }, ...(Object.keys(RECO_LABEL) as Reco[]).map((r) => ({ value: r, label: RECO_LABEL[r] }))];

/** `embedded`: shown inside the applicant's own page (their Test tab), so no back link, no name header and no profile link. */
/** `next`: the applicant's next-step action (applicant page only). Offered in one tap once the saved recommendation is Proceed. */
export type NextAction = { label: string; run: () => void } | null;
export function SubmissionDetailView({ formId, submissionId, embedded = false, next = null }: { formId: string; submissionId: string; embedded?: boolean; next?: NextAction }) {
  const live = useSubmission(submissionId);
  const back = embedded ? null : <span className="max-[767px]:hidden"><BackLink href={resultsHref(formId)} label="Results" /></span>;
  if (live.status === "error") {
    return (
      <>
        {back}
        <ErrorPanel title="We could not load this submission" retry={live.retry} />
      </>
    );
  }
  if (live.status === "restricted") {
    return (
      <>
        {back}
        <Restricted what="This submission is" />
      </>
    );
  }
  if (live.status === "empty" || (live.data && live.data.form.id !== formId)) {
    return (
      <>
        {back}
        <div className="ap-card rounded-[20px] p-6 min-[768px]:p-8">
          <EmptyState icon={FileText} title="Submission not found" description="It may have been removed, or it is outside your access." />
        </div>
      </>
    );
  }
  if (!live.data) return <DetailSkeleton label="Loading submission" />;
  return <Detail key={live.data.submission.id} d={live.data} back={back} onSaved={live.setData} embedded={embedded} next={next} />;
}

function Detail({ d, back, onSaved, embedded, next }: { d: SubmissionDetail; back: React.ReactNode; onSaved: (d: SubmissionDetail) => void; embedded: boolean; next: NextAction }) {
  const { form, submission: s } = d;
  const isTest = form.kind === "test";
  const [marks, setMarks] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(s.marks ?? {}).map(([k, v]) => [k, String(v)])));
  const [reco, setReco] = useState<string>(s.recommendation ?? NONE);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const phone = useIsPhone() === true;
  const [open, setOpen] = useState<string | null>(null);

  const needsPerson = (qid: string) => {
    const q = form.questions.find((x) => x.id === qid);
    return !!q && q.marking !== "none" && !!q.points && autoMark(q, s.answers[q.id]) === null;
  };

  // Lead 2026-12-28: a saved "Proceed" offers the applicant's next step right here, so nobody has to go looking for it.
  const proceed = isTest && s.recommendation === "proceed" && next ? next : null;
  const first = s.takerName.split(" ")[0] || "this applicant";

  async function save() {
    const next: Record<string, number> = {};
    const e: Record<string, string> = {};
    for (const q of form.questions) {
      if (!needsPerson(q.id)) continue;
      const raw = (marks[q.id] ?? "").trim();
      if (raw === "") continue;
      const n = Number(raw);
      if (Number.isNaN(n) || n < 0 || n > (q.points ?? 0)) e[q.id] = `Enter a mark from 0 to ${q.points}.`;
      else next[q.id] = n;
    }
    setErrs(e);
    if (Object.keys(e).length) {
      setNotice({ kind: "error", text: "Please fix the highlighted marks." });
      return;
    }
    setBusy(true);
    try {
      onSaved(await saveMarks(s.id, next, reco === NONE ? null : (reco as Reco)));
      setNotice({ kind: "ok", text: "Saved. It is recorded in the history below." });
    } catch (e) {
      setNotice({ kind: "error", text: explainCaught(e, "We could not save. Nothing was changed. Please try again.") });
    } finally {
      setBusy(false);
    }
  }

  if (phone) {
    const pass = form.passMarkPercent;
    const pct = d.score?.percent ?? null;
    const done = !!d.score && d.score.awaitingMarking === 0;
    const chip =
      s.status === "in-progress" ? { tone: "mu", text: "In progress" }
      : isTest && pass !== null && pct !== null && done ? (pct >= pass ? { tone: "ok", text: "Passed" } : { tone: "ro", text: "Below pass" })
      : s.status === "submitted" ? { tone: "wn", text: "To mark" } : { tone: "ok", text: isTest ? "Marked" : "Submitted" };
    const markOf = (qid: string) => {
      const q = form.questions.find((x) => x.id === qid)!;
      const auto = autoMark(q, s.answers[q.id]);
      const got = auto ?? (marks[q.id] !== undefined && marks[q.id] !== "" ? Number(marks[q.id]) : null);
      return { q, auto, got, markable: isTest && q.marking !== "none" && !!q.points };
    };
    const openQ = open && open !== "reco" && open !== "history" ? markOf(open) : null;
    const CH = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="flex-none text-(--ap-muted)"><path d="M9 6l6 6-6 6" /></svg>;
    return (
      <div className={embedded ? "flex flex-col" : "pa pa-body"} style={{ gap: 12, paddingBottom: isTest && !embedded ? 96 : embedded ? 0 : 24 }}>
        {embedded ? (
          <div className="pa-card flex items-center gap-3 px-3.5 py-3">
            <span className="min-w-0 flex-1"><span className="pa-nm block">{form.title}</span><span className="pa-sub block">{isTest ? (pct === null ? "Not marked yet" : `Score ${pct}%`) : "Answers"}{s.submittedAt ? ` · ${formatDateTimeFull(s.submittedAt)}` : ""}</span></span>
            <span className={`pa-chip ${chip.tone} flex-none`}><span className="pa-dot" aria-hidden="true" />{chip.text}</span>
          </div>
        ) : <PaHead avatar={<AdminAvatar name={s.takerName} personId={s.takerId} size={48} viewable />} name={s.takerName} sub={`${form.title}${isTest ? ` · ${pct === null ? "not marked yet" : `${pct}%`}` : ""}`} chip={[chip.text, chip.tone]} />}
        {notice ? <div className="pa-card flex items-center gap-3 px-3.5 py-3" role={notice.kind === "error" ? "alert" : "status"}><span className={`flex-1 text-[14px] ${notice.kind === "error" ? "text-[#b4233c]" : ""}`}>{notice.text}</span><button type="button" aria-label="Close" className="ap-hit -my-2 -mr-2 flex size-10 shrink-0 items-center justify-center rounded-full text-(--ap-muted)" onClick={() => setNotice(null)}><X className="size-4" aria-hidden="true" /></button></div> : null}
        {isTest && d.score ? <p className="pa-sub whitespace-normal! text-[13px]!">{d.score.markedCount} of {d.score.markableCount} marked, {d.score.awaitingMarking} waiting. {pass === null ? "Pass mark: Beeliv to confirm." : `Pass mark ${pass}%, for guidance only.`}</p> : null}
        <p className="pa-cap" style={{ marginBottom: -6 }}>Answers</p>
        <div className="pa-card overflow-hidden">
          {form.questions.map((q, i) => {
            const m = markOf(q.id);
            const text = formatAnswer(q, s.answers[q.id], s.otherText?.[q.id], SAMPLE_DEPARTMENTS);
            const sub = !m.markable ? text || "No answer" : m.auto !== null ? (m.auto >= (q.points ?? 0) ? "Correct" : m.auto > 0 ? "Partly correct" : "Not correct") : m.got !== null ? "Marked by you" : "Waiting for your mark";
            const tone = !m.markable ? "" : m.got === null ? "wn" : m.got >= (q.points ?? 0) ? "ok" : m.got > 0 ? "wn" : "ro";
            return (
              <button key={q.id} type="button" aria-haspopup="dialog" onClick={() => setOpen(q.id)} className="pa-row w-full text-left">
                <span className="min-w-0 flex-1">
                  <span className="pa-nm block">{i + 1}. {q.prompt}</span>
                  <span className={`pa-sub block ${errs[q.id] ? "text-[#b4233c]!" : ""}`}>{errs[q.id] ?? sub}</span>
                </span>
                {m.markable ? <span className={`pa-chip ${tone} flex-none tabular-nums`}><span className="pa-dot" aria-hidden="true" />{m.got === null ? "–" : m.got}/{q.points}</span> : CH}
              </button>
            );
          })}
        </div>
        <div className="pa-card">
          {isTest ? <button type="button" aria-haspopup="dialog" onClick={() => setOpen("reco")} className="pa-row w-full text-left"><span className="min-w-0 flex-1"><span className="pa-nm block text-[15px]!">Your recommendation</span><span className="pa-sub block">{reco === NONE ? "Not decided yet" : RECO_LABEL[reco as Reco]}</span></span>{CH}</button> : null}
          {s.takerType === "applicant" && !embedded ? <Link href={applicantProfileHref(s.takerId)} className="pa-row"><span className="min-w-0 flex-1"><span className="pa-nm block text-[15px]!">Applicant profile</span></span>{CH}</Link> : null}
          {isTest ? <button type="button" aria-haspopup="dialog" onClick={() => setOpen("history")} className="pa-row w-full text-left"><span className="min-w-0 flex-1"><span className="pa-nm block text-[15px]!">History</span><span className="pa-sub block">{s.submittedAt ? `Submitted ${formatDateTimeFull(s.submittedAt)}` : `Started ${formatDateTimeFull(s.startedAt)}`}</span></span>{CH}</button> : null}
        </div>
        {proceed ? (
          <div className="pa-card" style={{ padding: 16 }}>
            <p className="pa-nm text-[15px]!">You recommended Proceed</p>
            <p className="pa-sub mt-0.5 mb-3 whitespace-normal!">Move {first} on to the next step.</p>
            <button type="button" className="pa-pbtn w-full" disabled={busy} onClick={proceed.run}>{proceed.label}</button>
          </div>
        ) : null}
        {isTest ? <div className={embedded ? "" : "pa-foot pa-foot-bare"}><button type="button" className={`${proceed ? "pa-gbtn" : "pa-pbtn"} ${embedded ? "w-full" : ""}`} disabled={busy || s.status === "in-progress"} onClick={() => void save()}>{busy ? "Saving..." : "Save marks"}</button></div> : null}

        <PaSheet title={openQ ? `Question ${form.questions.indexOf(openQ.q) + 1}` : ""} open={!!openQ} onClose={() => setOpen(null)} foot={<button type="button" className="pa-pbtn w-full" onClick={() => setOpen(null)}>Done</button>}>
          {openQ ? (
            <div className="flex flex-col gap-3 pb-2">
              <p className="text-[16px] leading-snug font-bold break-words">{openQ.q.prompt}</p>
              {openQ.q.originalPrompt ? <p className="pa-sub whitespace-normal! text-[12px]!">Original wording: {openQ.q.originalPrompt}</p> : null}
              {openQ.q.type === "rating" && typeof s.answers[openQ.q.id] === "number" ? (
                <div className="rounded-xl bg-(--ap-tint-soft) px-3.5 py-1.5"><StarRating readOnly value={s.answers[openQ.q.id] as number} scale={openQ.q.ratingMax ?? 5} label={openQ.q.prompt} /></div>
              ) : (
                <p className="rounded-xl bg-(--ap-tint-soft) px-3.5 py-2.5 text-[15px] leading-snug break-words whitespace-pre-wrap">{formatAnswer(openQ.q, s.answers[openQ.q.id], s.otherText?.[openQ.q.id], SAMPLE_DEPARTMENTS) || "No answer"}</p>
              )}
              {openQ.markable ? (
                openQ.auto !== null ? <p className="text-[14px]">Marked automatically: <b>{openQ.auto} / {openQ.q.points}</b></p> : (
                  <label className="flex flex-col gap-1.5 text-[14px] font-bold" htmlFor={`pmark-${openQ.q.id}`}>
                    Mark (0 to {openQ.q.points})
                    <input id={`pmark-${openQ.q.id}`} className="ap-input" type="number" inputMode="decimal" min={0} max={openQ.q.points} step="0.5" value={marks[openQ.q.id] ?? ""} aria-invalid={!!errs[openQ.q.id] || undefined} disabled={s.status === "in-progress"} onChange={(e) => setMarks((m) => ({ ...m, [openQ.q.id]: e.target.value }))} />
                    <span className="text-[12px] font-normal text-(--ap-muted)">{openQ.q.marking === "auto" ? "Answer key not confirmed yet, so a person marks this one." : "Marked by a person."}</span>
                    {errs[openQ.q.id] ? <span role="alert" className="text-[13px] font-semibold text-(--ap-rose)">{errs[openQ.q.id]}</span> : null}
                  </label>
                )
              ) : null}
            </div>
          ) : null}
        </PaSheet>
        <PaSheet title="Your recommendation" open={open === "reco"} onClose={() => setOpen(null)}>
          <p className="pa-sub mb-2 whitespace-normal! text-[13px]!">The score only helps you decide. The recommendation is yours, and nobody is rejected because of a score.</p>
          {RECO_OPTIONS.map((o) => <PaSheetRow key={o.value} title={o.label} selected={reco === o.value} onClick={() => { setReco(o.value); setOpen(null); }} />)}
        </PaSheet>
        <PaSheet title="History" open={open === "history"} onClose={() => setOpen(null)}>
          {d.history.length === 0 ? <p className="pa-empty">Nothing recorded yet. Saving marks adds an entry here.</p> : (
            <ol className="m-0 flex list-none flex-col gap-3 p-0 pb-3">
              {d.history.map((h) => <li key={h.id} className="text-[14px] leading-snug"><b>{h.actor}</b> · {h.action}<span className="block text-[12px] text-(--ap-muted)">{formatDateTimeFull(h.at)}</span></li>)}
            </ol>
          )}
        </PaSheet>
      </div>
    );
  }

  return (
    <div>
      {back}
      {embedded ? (
        <header className="ap-card mb-4 rounded-[20px] p-5 min-[768px]:p-6">
          <div className="flex flex-col gap-4 min-[900px]:flex-row min-[900px]:items-start min-[900px]:justify-between">
            <div className="min-w-0">
              <h2 className="text-[18px] leading-tight font-bold break-words">{form.title}</h2>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px] text-(--ap-ink-2)">
                <SubmissionChip status={s.status} />
                <span>{s.submittedAt ? `Submitted ${formatDateTimeFull(s.submittedAt)}` : `Started ${formatDateTimeFull(s.startedAt)}, not submitted`}</span>
              </div>
            </div>
            {isTest && d.score ? (
              <div className="rounded-2xl bg-(--ap-tint-soft) px-4 py-3 min-[900px]:min-w-[220px]">
                <p className="text-[12px] font-bold text-(--ap-muted)">Score so far</p>
                <p className="text-[22px] leading-tight font-bold tabular-nums">{d.score.percent === null ? "Not marked yet" : `${d.score.percent}%`}</p>
                <p className="text-[13px] text-(--ap-muted)">{d.score.markedCount} / {d.score.markableCount} marked, {d.score.awaitingMarking} waiting</p>
                <p className="mt-1 text-[12px] text-(--ap-muted)">{form.passMarkPercent === null ? "Pass mark: Beeliv to confirm." : `Pass mark: ${form.passMarkPercent}%. For guidance only.`}</p>
              </div>
            ) : null}
          </div>
        </header>
      ) : (
      <header className="ap-card mb-4 rounded-[20px] p-5 min-[768px]:p-6">
        <div className="flex flex-col gap-4 min-[900px]:flex-row min-[900px]:items-start min-[900px]:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <AdminAvatar name={s.takerName} personId={s.takerId} size={56} viewable />
            <div className="min-w-0">
              <h1 className={`${DETAIL_TITLE} leading-tight break-words`}>{s.takerName}</h1>
              <p className="mt-1 text-[14px] break-words text-(--ap-ink-2)">
                {form.title} (version {s.formVersion}) · {AUDIENCE_LABEL[form.audience]}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px] text-(--ap-ink-2)">
                <SubmissionChip status={s.status} />
                <span>{s.submittedAt ? `Submitted ${formatDateTimeFull(s.submittedAt)}` : `Started ${formatDateTimeFull(s.startedAt)}, not submitted`}</span>
                {s.takerType === "applicant" ? (
                  <Link href={applicantProfileHref(s.takerId)} className="font-bold text-(--ap-violet) hover:text-(--ap-plum)">Open applicant profile</Link>
                ) : null}
              </div>
            </div>
          </div>
          {isTest && d.score ? (
            <div className="rounded-2xl bg-(--ap-tint-soft) px-4 py-3 min-[900px]:min-w-[220px]">
              <p className="text-[12px] font-bold text-(--ap-muted)">Score so far</p>
              <p className="text-[22px] leading-tight font-bold tabular-nums">{d.score.percent === null ? "Not marked yet" : `${d.score.percent}%`}</p>
              <p className="text-[13px] text-(--ap-muted)">
                {d.score.markedCount} / {d.score.markableCount} marked, {d.score.awaitingMarking} waiting
              </p>
              <p className="mt-1 text-[12px] text-(--ap-muted)">{form.passMarkPercent === null ? "Pass mark: Beeliv to confirm." : `Pass mark: ${form.passMarkPercent}%. For guidance only.`}</p>
            </div>
          ) : null}
        </div>
      </header>
      )}

      {notice ? <Notice kind={notice.kind} onClose={() => setNotice(null)}>{notice.text}</Notice> : null}

      <div className="flex flex-col gap-4">
        <Section title="Answers">
          <ol className="m-0 flex list-none flex-col p-0">
            {form.questions.map((q, i) => {
              const raw = s.answers[q.id];
              const text = formatAnswer(q, raw, s.otherText?.[q.id], SAMPLE_DEPARTMENTS);
              const auto = autoMark(q, raw);
              const markable = isTest && q.marking !== "none" && !!q.points;
              return (
                <li key={q.id} className="border-t border-(--ap-line-2) py-4 first:border-t-0 first:pt-0 last:pb-0">
                  <p className="text-[15px] leading-snug font-bold break-words">{i + 1}. {q.prompt}</p>
                  {q.originalPrompt ? <p className="mt-0.5 text-[12px] text-(--ap-muted)">Original wording: {q.originalPrompt}</p> : null}
                  {q.type === "rating" && typeof raw === "number" ? (
                    <div className="mt-2 rounded-xl bg-(--ap-tint-soft) px-3.5 py-1.5">
                      <StarRating readOnly value={raw} scale={q.ratingMax ?? 5} label={q.prompt} />
                    </div>
                  ) : (
                    <p className={`mt-2 rounded-xl bg-(--ap-tint-soft) px-3.5 py-2.5 text-[15px] leading-snug break-words whitespace-pre-wrap ${text ? "text-(--ap-ink)" : "text-(--ap-muted)"}`}>{text || "No answer"}</p>
                  )}
                  {markable ? (
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
                      {auto !== null ? (
                        <StatusChip tone={auto > 0 ? "ok" : "bad"}>Marked automatically: {auto} / {q.points}</StatusChip>
                      ) : (
                        <>
                          <label className="inline-flex items-center gap-2 text-[14px]" htmlFor={`mark-${q.id}`}>
                            Mark (0 to {q.points})
                            <input
                              id={`mark-${q.id}`}
                              className="ap-input !h-11 !w-24"
                              type="number"
                              inputMode="decimal"
                              min={0}
                              max={q.points}
                              step="0.5"
                              value={marks[q.id] ?? ""}
                              aria-invalid={!!errs[q.id] || undefined}
                              disabled={s.status === "in-progress"}
                              onChange={(e) => setMarks((m) => ({ ...m, [q.id]: e.target.value }))}
                            />
                          </label>
                          {q.marking === "auto" ? <span className="text-[12px] text-(--ap-muted)">Answer key not confirmed yet, so a person marks this one.</span> : <span className="text-[12px] text-(--ap-muted)">Marked by a person.</span>}
                        </>
                      )}
                      {errs[q.id] ? <span role="alert" className="text-[13px] font-semibold text-(--ap-rose)">{errs[q.id]}</span> : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </Section>

        {isTest ? (
          <Section title="Your recommendation">
            <div className="grid max-w-[520px] gap-3">
              <p className="text-[14px] text-(--ap-muted)">The score only helps you decide. The recommendation is yours, and nobody is rejected because of a score.</p>
              <SelectMenu label="Recommendation" value={reco} options={RECO_OPTIONS} onChange={setReco} />
              <button type="button" disabled={busy || s.status === "in-progress"} onClick={() => void save()} className="ap-btn ap-btn-p h-12 px-5 text-[15px] font-semibold text-white! max-[600px]:w-full min-[601px]:w-fit">
                {busy ? "Saving..." : "Save marks and recommendation"}
              </button>
              {proceed ? (
                <div className="mt-2 flex flex-col gap-3 rounded-2xl bg-(--ap-surface-2) p-4 min-[601px]:flex-row min-[601px]:items-center min-[601px]:justify-between">
                  <div>
                    <p className="text-[15px] font-bold">You recommended Proceed</p>
                    <p className="text-[14px] text-(--ap-muted)">Move {first} on to the next step.</p>
                  </div>
                  <button type="button" disabled={busy} onClick={proceed.run} className="ap-btn ap-btn-p h-12 px-5 text-[15px] font-semibold text-white! max-[600px]:w-full">{proceed.label}</button>
                </div>
              ) : null}
            </div>
          </Section>
        ) : null}

        {isTest ? (
          <Section title="History">
            {d.history.length === 0 ? (
              <p className="text-[14px] text-(--ap-muted)">Nothing recorded yet. Saving marks adds an entry here.</p>
            ) : (
              <ol className="m-0 flex list-none flex-col gap-3 p-0">
                {d.history.map((h) => (
                  <li key={h.id} className="text-[14px] leading-snug">
                    <b>{h.actor}</b> · {h.action}
                    <span className="block text-[12px] text-(--ap-muted)">{formatDateTimeFull(h.at)}</span>
                  </li>
                ))}
              </ol>
            )}
          </Section>
        ) : null}
      </div>
    </div>
  );
}
