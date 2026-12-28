"use client";

/**
 * Applicant documents on live (docs/contracts/applicant-documentation.sql), plus the signed onboarding terms. Each row opens the
 * document page (LiveDocumentPage), where the file is shown and HR verifies it or asks for a new copy. The database decides who
 * may do what, records every opening, and refuses a decision on a file that person has not opened.
 */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { FoldCard } from "@/components/admin/Fold";
import { FileText } from "@/components/applicant/icons";
import { Chip } from "@/components/applicant/primitives";
import { formatDate, formatTime } from "@/lib/applicant/time";
import { errorFromReply, networkError } from "@/lib/shared/error-messages";

export type Rec = Record<string, unknown>;
export const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
export const str = (v: unknown) => (typeof v === "string" ? v : "");
export type State = "missing" | "checking" | "to_review" | "verified" | "resubmission_required";
export interface Doc { slot: string; state: State; versionId: string; mediaType: string; checkedAt: string; message: string; reviewedBy: string; reviewedAt: string }
interface Data { docs: Doc[]; canReview: boolean; signed: { signature: string; at: string } | null }
export const LABEL: Record<string, string> = { cv: "CV", "passport-photo": "Passport photograph", "valid-id": "Valid ID" };
export const CHIP: Record<State, { tone: "ok" | "warn" | "mute" | "info"; text: string }> = {
  missing: { tone: "mute", text: "Not uploaded" }, checking: { tone: "info", text: "Virus check" }, to_review: { tone: "warn", text: "To review" }, verified: { tone: "ok", text: "Verified" }, resubmission_required: { tone: "mute", text: "New copy asked" },
};
const REASON = { stale: "A newer copy was uploaded. Open that one.", open_first: "Open the file first, then decide.", not_found: "This file is no longer available. Reload the page.", invalid_transition: "This application is closed, so its documents can't be changed." };

export async function call(action: string, body: Rec): Promise<Rec> {
  const res = await fetch(`/api/admin/applicant-documents/${action}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {
    throw networkError();
  });
  const j = rec(await res.json().catch(() => null));
  if (j.ok === true) return j;
  throw errorFromReply(j, undefined, REASON);
}
export const toDocs = (v: unknown): Doc[] => (Array.isArray(v) ? v : []).map(rec).map((d) => ({
  slot: str(d.slot), state: (Object.keys(CHIP) as State[]).find((s) => s === d.state) ?? "missing", versionId: str(d.versionId), mediaType: str(d.mediaType), checkedAt: str(d.checkedAt), message: str(d.message), reviewedBy: str(d.reviewedBy), reviewedAt: str(d.reviewedAt),
}));
export const message = (e: unknown) => (e instanceof Error ? e.message : "Please try again.");
/** The line under a document's name. A verified CV with no reviewer was checked by the system against the CV standard. */
export const subText = (d: Doc) =>
  d.state === "missing" ? "Not uploaded"
  : d.reviewedBy ? `${d.state === "verified" ? "Verified" : "Asked"} by ${d.reviewedBy}${d.reviewedAt ? `, ${formatDate(d.reviewedAt)}` : ""}`
  : d.state === "verified" ? `Checked automatically${d.reviewedAt ? `, ${formatDate(d.reviewedAt)}` : ""}`
  : d.checkedAt ? `Received ${formatDate(d.checkedAt)}` : "";

/** The document page for one slot of this application. */
export const docHref = (applicationId: string, slot: string) => `/admin/recruitment/applicants/${applicationId}/documents/${slot}`;

/** `phone` (Stage 3, phone page only): the same rows drawn as phone rows; desktop never passes it. */
export function LiveDocuments({ applicationId, phone = false }: { applicationId: string; phone?: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    call("list", { applicationId }).then((j) => {
      const d = rec(j.documentation);
      setFailed(false);
      setData({ docs: toDocs(j.documents), canReview: j.canReview === true, signed: str(d.submittedAt) ? { signature: str(d.signature), at: str(d.submittedAt) } : null });
    }, () => setFailed(true));
  }, [applicationId]);
  useEffect(() => load(), [load]);
  const can = (d: Doc) => !!data?.canReview && !!d.versionId && d.state !== "checking";

  if (phone) {
    const PTONE: Record<State, string> = { missing: "mu", checking: "in", to_review: "wn", verified: "ok", resubmission_required: "ro" };
    return (
      <>
        <div className="flex items-baseline justify-between gap-3 px-1 pt-2"><h2 className="pa-sec">Documents</h2>{data ? <span className="pa-sub flex-none">{data.docs.filter((d) => d.state !== "missing").length} of {data.docs.length}</span> : null}</div>
        <div className="pa-card overflow-hidden">
          {failed && !data ? (
            <div className="p-3.5"><p className="pa-empty p-0!">The documents couldn&apos;t be loaded.</p><button type="button" className="pa-gbtn mt-2" onClick={load}>Try again</button></div>
          ) : !data ? (
            <div className="ap-shimmer m-3.5 h-24 rounded-xl" role="status" aria-label="Loading the documents" />
          ) : data.docs.map((d) => {
            const row = (
              <>
                <span className="pa-tile-ic soft" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20z" /><path d="M14 3.5V8h4" /></svg></span>
                <span className="min-w-0 flex-1">
                  <span className="pa-nm block whitespace-normal!">{LABEL[d.slot] ?? d.slot}</span>
                  {subText(d) ? <span className="pa-sub block whitespace-normal!">{subText(d)}</span> : null}
                  {d.state === "resubmission_required" && d.message ? <span className="pa-sub block whitespace-normal!">{d.message}</span> : null}
                </span>
                <span className={`pa-chip ${PTONE[d.state]} flex-none`}><span className="pa-dot" aria-hidden="true" />{CHIP[d.state].text}</span>
              </>
            );
            return can(d) ? <Link key={d.slot} href={docHref(applicationId, d.slot)} className="pa-row items-start!">{row}</Link> : <div key={d.slot} className="pa-row items-start!">{row}</div>;
          })}
        </div>
        {data ? (
          <>
            <div className="flex items-baseline justify-between gap-3 px-1 pt-2"><h2 className="pa-sec">Onboarding terms</h2></div>
            <div className="pa-card">
              <div className="pa-kv"><span>{data.signed ? "Signed" : "Status"}</span><b>{data.signed ? `${data.signed.signature}, ${formatDate(data.signed.at)} ${formatTime(data.signed.at)}` : "Not signed yet"}</b></div>
            </div>
          </>
        ) : null}
        <p className="pa-sub m-0 px-1 whitespace-normal!">Opening a document is recorded. Open a file before you verify it.</p>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <FoldCard title="Documents">
        {failed && !data ? (
          <div className="flex flex-wrap items-center gap-3 text-[15px]">
            The documents couldn&apos;t be loaded.
            <button type="button" onClick={load} className="ap-btn ap-btn-s ap-btn-sm">Try again</button>
          </div>
        ) : !data ? (
          <div className="ap-shimmer h-32 rounded-xl" role="status" aria-label="Loading the documents" />
        ) : (
          <ul className="m-0 flex list-none flex-col p-0">
            {data.docs.map((d) => (
              <li key={d.slot} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-(--ap-line-2) py-3 first:pt-0 last:border-b-0 last:pb-0">
                <div className="flex min-w-0 items-start gap-3">
                  <FileText className="mt-0.5 size-5 shrink-0 text-(--ap-violet)" aria-hidden="true" />
                  <div className="min-w-0">
                    <b className="block text-[15px] break-words">{LABEL[d.slot] ?? d.slot}</b>
                    <span className="block text-[14px] text-(--ap-muted)">{subText(d)}</span>
                    {d.state === "resubmission_required" && d.message ? <span className="block text-[14px] text-(--ap-ink-2)">{d.message}</span> : null}
                  </div>
                </div>
                <span className="flex flex-wrap items-center gap-2">
                  <Chip tone={CHIP[d.state].tone}>{CHIP[d.state].text}</Chip>
                  {can(d) ? <Link href={docHref(applicationId, d.slot)} className={`ap-btn ap-btn-sm ${d.state === "to_review" ? "ap-btn-p text-white!" : "ap-btn-s"}`}>{d.state === "to_review" ? "Review" : "View"}</Link> : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </FoldCard>
      {data ? (
        <FoldCard title="Onboarding terms">
          {data.signed ? (
            <p className="m-0 flex flex-wrap items-center gap-2 text-[15px]">
              <Chip tone="ok">Signed</Chip> {data.signed.signature}, {formatDate(data.signed.at)} {formatTime(data.signed.at)}
            </p>
          ) : (
            <p className="m-0 text-[15px] text-(--ap-muted)">Not signed yet. The applicant can sign after passing the interview.</p>
          )}
        </FoldCard>
      ) : null}
    </div>
  );
}
