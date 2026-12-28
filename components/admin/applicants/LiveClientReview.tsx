"use client";

/**
 * Share this applicant with the client (live, docs/contracts/client-recruitment.sql). HR writes what the client reads; the client
 * sees that, the role, experience, skills and the names of verified documents, and answers. It never moves the application.
 */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { FoldCard } from "@/components/admin/Fold";
import { CancelButton, FIELD_LABEL, PrimaryButton, SheetFrame } from "@/components/admin/offers/Sheet";
import { Chip } from "@/components/applicant/primitives";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { toast } from "@/components/ui/toast";
import { formatDate } from "@/lib/applicant/time";
import { errorFromReply, networkError } from "@/lib/shared/error-messages";
import { teamAccessMode } from "@/lib/admin/team-access/mode";

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
interface ClientInterview { id: string; state: string; startsAt: string; declined: boolean }
interface Item { join: boolean; iv: ClientInterview | null; profile: string; interview: string; sharedAt: string; withdrawn: boolean; feedback: string; feedbackAt: string; comments: { id: string; text: string; at: string; by: string }[] }
const ANSWER: Record<string, { tone: "ok" | "warn" | "mute"; text: string }> = { interested: { tone: "ok", text: "Interested" }, "interview-requested": { tone: "warn", text: "Wants an interview" }, "not-suitable": { tone: "mute", text: "Not suitable" } };

async function call(action: string, body: Rec): Promise<Rec> {
  const res = await fetch(`/api/admin/candidates/${action}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {
    throw networkError();
  });
  const j = rec(await res.json().catch(() => null));
  if (j.ok === true) return j;
  throw errorFromReply(j, undefined, { invalid_transition: "Shortlist the applicant first. A closed or paused application can't be shared.", not_found: "They are not shared any more. Reload the page." });
}
function toItem(raw: unknown): Item | null {
  const i = rec(raw);
  if (!str(i.id)) return null;
  const iv = rec(i.interview);
  return { join: i.interviewJoin === true, iv: str(iv.id) ? { id: str(iv.id), state: str(iv.state), startsAt: str(iv.startsAt), declined: iv.declined === true } : null, profile: str(i.profileSummary), interview: str(i.interviewSummary), sharedAt: str(i.sharedAt), withdrawn: i.withdrawn === true, feedback: str(i.feedback), feedbackAt: str(i.feedbackAt), comments: (Array.isArray(i.comments) ? i.comments : []).map(rec).map((c) => ({ id: str(c.id), text: str(c.text), at: str(c.at), by: str(c.by) || "Client" })) };
}
const message = (e: unknown) => (e instanceof Error ? e.message : "Please try again.");

export function LiveClientReview({ applicationId, clientName }: { applicationId: string; clientName: string }) {
  return teamAccessMode() === "live" ? <Body applicationId={applicationId} clientName={clientName} /> : null;
}

/** Shared by the desktop card and the phone page: load, share, stop sharing. */
export function useCandidateShare(applicationId: string, clientName: string) {
  const [data, setData] = useState<{ item: Item | null; canShare: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    call("get", { applicationId }).then((j) => { setFailed(false); setData({ item: toItem(j.item), canShare: j.canShare === true }); }, () => setFailed(true));
  }, [applicationId]);
  useEffect(() => load(), [load]);
  const item = data?.item ?? null;
  const shared = !!item && !item.withdrawn;
  /** Returns an error message, or null when saved. */
  async function share(profile: string, interview: string): Promise<string | null> {
    setBusy(true);
    try {
      const j = await call("share", { applicationId, profile: profile.trim(), interview: interview.trim() });
      setData((d) => ({ item: toItem(j.item), canShare: d?.canShare ?? true }));
      toast.add({ title: shared ? "Saved" : `Shared with ${clientName}`, type: "success" });
      return null;
    } catch (e) {
      return message(e);
    } finally {
      setBusy(false);
    }
  }
  async function withdraw() {
    const ok = await confirmAction({ tone: "danger", title: `Stop sharing with ${clientName}?`, description: "The client will no longer see them.", confirmLabel: "Stop sharing" });
    if (!ok) return;
    setBusy(true);
    try {
      const j = await call("withdraw", { applicationId });
      setData((d) => ({ item: toItem(j.item), canShare: d?.canShare ?? true }));
      toast.add({ title: "No longer shared", type: "success" });
    } catch (e) {
      toast.add({ title: "That wasn't saved", description: message(e), type: "error" });
    } finally {
      setBusy(false);
    }
  }
  return { data, failed, busy, load, item, shared, share, withdraw };
}
export type { Item as SharedCandidate };

/** The client asked to interview them: book it here (it then shows as booked, done, or "can't make it"). */
export function clientInterviewOf(item: Item | null, applicationId: string, clientName: string): { text: string; href: string; action: string; warn: boolean } | null {
  if (!item || item.withdrawn || item.feedback !== "interview-requested") return null;
  const base = `/admin/recruitment/interviews/${applicationId}`;
  const iv = item.iv;
  if (iv && iv.state === "scheduled") {
    const at = new Date(iv.startsAt).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
    return iv.declined ? { text: `${clientName} can't make ${at}. Pick a new time.`, href: `${base}.${iv.id}`, action: "Rebook", warn: true } : { text: `Booked for ${at}${item.join ? `, ${clientName} joining` : ""}`, href: `${base}.${iv.id}`, action: "Open", warn: false };
  }
  if (iv && iv.state === "completed") return { text: "Interview done", href: `${base}.${iv.id}`, action: "Open", warn: false };
  return { text: item.join ? `${clientName} wants an interview and will join it` : `${clientName} wants an interview. Beeliv runs it`, href: `${base}.new`, action: "Book interview", warn: true };
}
export { ANSWER as CLIENT_ANSWER };

function Body({ applicationId, clientName }: { applicationId: string; clientName: string }) {
  const { data, failed, busy, load, item, share: save, withdraw } = useCandidateShare(applicationId, clientName);
  const shared = !!item && !item.withdrawn;
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState("");
  const [interview, setInterview] = useState("");
  function open() {
    setProfile(item?.profile ?? "");
    setInterview(item?.interview ?? "");
    setError(null);
    setEditing(true);
  }
  async function share() {
    setError(null);
    const err = await save(profile, interview);
    if (err) setError(err);
    else setEditing(false);
  }

  return (
    <FoldCard title="Client review">
      {failed && !data ? (
        <div className="flex flex-wrap items-center gap-3 text-[15px]">This couldn&apos;t be loaded. <button type="button" onClick={load} className="ap-btn ap-btn-s ap-btn-sm">Try again</button></div>
      ) : !data ? (
        <div className="ap-shimmer h-16 rounded-xl" role="status" aria-label="Loading the client review" />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-[15px]">
            {shared ? <Chip tone="ok">Shared with {clientName}</Chip> : <span className="text-(--ap-muted)">{item ? "No longer shared." : `Not shared with ${clientName} yet.`}</span>}
            {shared ? <span className="text-[14px] text-(--ap-muted)">{formatDate(item.sharedAt)}</span> : null}
            <span className="ml-auto flex flex-wrap gap-2">
              {data.canShare ? <button type="button" disabled={busy} onClick={open} className="ap-btn ap-btn-s ap-btn-sm">{shared ? "Edit summary" : "Share with client"}</button> : null}
              {shared ? <button type="button" disabled={busy} onClick={() => void withdraw()} className="ap-btn ap-btn-s ap-btn-sm">Stop sharing</button> : null}
            </span>
          </div>
          {shared ? (
            <div className="flex flex-wrap items-center gap-2 text-[15px]">
              <span className="text-(--ap-muted)">Client&apos;s answer:</span>
              {ANSWER[item.feedback] ? <Chip tone={ANSWER[item.feedback].tone}>{ANSWER[item.feedback].text}</Chip> : <span>Waiting</span>}
              {item.feedbackAt ? <span className="text-[14px] text-(--ap-muted)">{formatDate(item.feedbackAt)}</span> : null}
            </div>
          ) : null}
          {(() => {
            const ci = clientInterviewOf(item, applicationId, clientName);
            return ci ? (
              <div className={`flex flex-wrap items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-[15px] ${ci.warn ? "bg-(--ap-warn-bg)" : "bg-(--ap-tint-soft)"}`}>
                <span className="min-w-0 flex-1">{ci.text}</span>
                <Link href={ci.href} className="ap-btn ap-btn-s ap-btn-sm">{ci.action}</Link>
              </div>
            ) : null;
          })()}
          {item?.comments.length ? (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {item.comments.map((c) => (
                <li key={c.id} className="rounded-xl bg-(--ap-tint-soft) px-3.5 py-2.5 text-[14px] leading-snug">
                  <b>{c.by}</b> <span className="text-(--ap-muted)">{formatDate(c.at)}</span>
                  <span className="mt-0.5 block break-words whitespace-pre-line">{c.text}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
      {editing ? (
        <SheetFrame title={shared ? "Edit what the client sees" : `Share with ${clientName}`} description="The client sees this, the role, experience, skills and the names of verified documents. Never contact details or your notes." busy={busy} onClose={() => setEditing(false)}
          footer={<><CancelButton onClick={() => setEditing(false)} disabled={busy} /><PrimaryButton disabled={busy || !profile.trim()} onClick={() => void share()}>{busy ? "Saving..." : shared ? "Save" : "Share"}</PrimaryButton></>}>
          <label htmlFor="cr-profile" className={FIELD_LABEL}>Profile summary</label>
          <textarea id="cr-profile" rows={4} maxLength={1500} className="ap-input mt-1.5" value={profile} onChange={(e) => setProfile(e.target.value)} />
          <label htmlFor="cr-interview" className={FIELD_LABEL}>Interview summary (optional)</label>
          <textarea id="cr-interview" rows={3} maxLength={1500} className="ap-input mt-1.5" value={interview} onChange={(e) => setInterview(e.target.value)} />
          {error ? <p role="alert" className="mt-3 text-[14px] font-semibold text-(--ap-rose)">{error}</p> : null}
        </SheetFrame>
      ) : null}
    </FoldCard>
  );
}
