"use client";

/**
 * Applicant documents on live (docs/contracts/applicant-documentation.sql): open, verify, or ask for a new copy, plus the signed
 * onboarding terms. The database decides who may do what, records every opening, and refuses a decision on a file that person
 * has not opened.
 */
import { useCallback, useEffect, useState } from "react";
import { ReasonSheet } from "@/components/admin/offers/Sheet";
import { FoldCard } from "@/components/admin/Fold";
import { Check, Eye, FileText } from "@/components/applicant/icons";
import { Chip } from "@/components/applicant/primitives";
import { toast } from "@/components/ui/toast";
import { formatDate, formatTime } from "@/lib/applicant/time";
import { errorFromReply, networkError } from "@/lib/shared/error-messages";

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
type State = "missing" | "checking" | "to_review" | "verified" | "resubmission_required";
interface Doc { slot: string; state: State; versionId: string; mediaType: string; checkedAt: string; message: string; reviewedBy: string; reviewedAt: string }
interface Data { docs: Doc[]; canReview: boolean; signed: { signature: string; at: string } | null }
const LABEL: Record<string, string> = { cv: "CV", "passport-photo": "Passport photograph", "valid-id": "Valid ID" };
const CHIP: Record<State, { tone: "ok" | "warn" | "mute" | "info"; text: string }> = {
  missing: { tone: "mute", text: "Not uploaded" }, checking: { tone: "info", text: "Virus check" }, to_review: { tone: "warn", text: "To review" }, verified: { tone: "ok", text: "Verified" }, resubmission_required: { tone: "mute", text: "New copy asked" },
};
const REASON = { stale: "A newer copy was uploaded. Open that one.", open_first: "Open the file first, then decide.", not_found: "This file is no longer available. Reload the page.", invalid_transition: "This application is closed, so its documents can't be changed." };

async function call(action: string, body: Rec): Promise<Rec> {
  const res = await fetch(`/api/admin/applicant-documents/${action}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {
    throw networkError();
  });
  const j = rec(await res.json().catch(() => null));
  if (j.ok === true) return j;
  throw errorFromReply(j, undefined, REASON);
}
const toDocs = (v: unknown): Doc[] => (Array.isArray(v) ? v : []).map(rec).map((d) => ({
  slot: str(d.slot), state: (Object.keys(CHIP) as State[]).find((s) => s === d.state) ?? "missing", versionId: str(d.versionId), mediaType: str(d.mediaType), checkedAt: str(d.checkedAt), message: str(d.message), reviewedBy: str(d.reviewedBy), reviewedAt: str(d.reviewedAt),
}));
const message = (e: unknown) => (e instanceof Error ? e.message : "Please try again.");

export function LiveDocuments({ applicationId }: { applicationId: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<Doc | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const load = useCallback(() => {
    call("list", { applicationId }).then((j) => {
      const d = rec(j.documentation);
      setFailed(false);
      setData({ docs: toDocs(j.documents), canReview: j.canReview === true, signed: str(d.submittedAt) ? { signature: str(d.signature), at: str(d.submittedAt) } : null });
    }, () => setFailed(true));
  }, [applicationId]);
  useEffect(() => load(), [load]);

  async function open(d: Doc) {
    // Opened first so the browser does not block it, then pointed at the 60-second link.
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    setBusy(true);
    try {
      const j = await call("open", { applicationId, versionId: d.versionId });
      if (tab) tab.location.href = str(j.url);
      else toast.add({ title: "Your browser blocked the file", description: "Allow pop-ups for this site, then try again.", type: "error" });
    } catch (e) {
      tab?.close();
      toast.add({ title: "The file couldn't be opened", description: message(e), type: "error" });
    } finally {
      setBusy(false);
    }
  }
  async function decide(d: Doc, decision: "verified" | "resubmission_required", text?: string): Promise<boolean> {
    setBusy(true);
    setSheetError(null);
    try {
      const j = await call("decide", { applicationId, versionId: d.versionId, decision, ...(text ? { message: text } : {}) });
      setData((x) => (x ? { ...x, docs: toDocs(j.documents) } : x));
      toast.add({ title: decision === "verified" ? `${LABEL[d.slot]} verified` : "The applicant was asked for a new copy", type: "success" });
      return true;
    } catch (e) {
      if (decision === "verified") toast.add({ title: "That wasn't saved", description: message(e), type: "error" });
      else setSheetError(message(e));
      load();
      return false;
    } finally {
      setBusy(false);
    }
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
                    <span className="block text-[14px] text-(--ap-muted)">
                      {d.state === "missing" ? "Not uploaded" : d.reviewedBy ? `${d.state === "verified" ? "Verified" : "Asked"} by ${d.reviewedBy}${d.reviewedAt ? `, ${formatDate(d.reviewedAt)}` : ""}` : d.checkedAt ? `Received ${formatDate(d.checkedAt)}` : ""}
                    </span>
                    {d.state === "resubmission_required" && d.message ? <span className="block text-[14px] text-(--ap-ink-2)">{d.message}</span> : null}
                  </div>
                </div>
                <span className="flex flex-wrap items-center gap-2">
                  <Chip tone={CHIP[d.state].tone}>{CHIP[d.state].text}</Chip>
                  {data.canReview && d.versionId && d.state !== "checking" ? (
                    <>
                      <button type="button" disabled={busy} onClick={() => void open(d)} className="ap-btn ap-btn-s ap-btn-sm"><Eye className="size-4" aria-hidden="true" /> View</button>
                      {d.state !== "verified" ? <button type="button" disabled={busy} onClick={() => void decide(d, "verified")} className="ap-btn ap-btn-s ap-btn-sm"><Check className="size-4" aria-hidden="true" /> Verify</button> : null}
                      {d.state !== "resubmission_required" ? <button type="button" disabled={busy} onClick={() => { setSheetError(null); setAsking(d); }} className="ap-btn ap-btn-s ap-btn-sm">Ask for a new copy</button> : null}
                    </>
                  ) : null}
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
      {asking ? (
        <ReasonSheet title={`Ask for a new ${LABEL[asking.slot]}?`} description="The applicant sees your message and can upload a new copy." label="What is wrong with it" confirmLabel="Ask for a new copy" busy={busy} error={sheetError}
          onCancel={() => setAsking(null)} onSubmit={(t) => void decide(asking, "resubmission_required", t.trim().slice(0, 300)).then((ok) => ok && setAsking(null))} />
      ) : null}
    </div>
  );
}
