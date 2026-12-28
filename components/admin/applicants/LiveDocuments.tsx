"use client";

/**
 * Applicant documents on live (docs/contracts/applicant-documentation.sql): open, verify, or ask for a new copy, plus the signed
 * onboarding terms. The database decides who may do what, records every opening, and refuses a decision on a file that person
 * has not opened.
 */
import { useCallback, useEffect, useState } from "react";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import { ReasonSheet } from "@/components/admin/offers/Sheet";
import { FoldCard } from "@/components/admin/Fold";
import { Check, Eye, FileText } from "@/components/applicant/icons";
import { Chip } from "@/components/applicant/primitives";
import { toast } from "@/components/ui/toast";
import { formatDate, formatTime } from "@/lib/applicant/time";
import { errorFromReply, networkError } from "@/lib/shared/error-messages";
import { applicantsChanged } from "@/lib/admin/applicants/live";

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
/** The line under a document's name. A verified CV with no reviewer was checked by the system against the CV standard. */
const subText = (d: Doc) =>
  d.state === "missing" ? "Not uploaded"
  : d.reviewedBy ? `${d.state === "verified" ? "Verified" : "Asked"} by ${d.reviewedBy}${d.reviewedAt ? `, ${formatDate(d.reviewedAt)}` : ""}`
  : d.state === "verified" ? `Checked automatically${d.reviewedAt ? `, ${formatDate(d.reviewedAt)}` : ""}`
  : d.checkedAt ? `Received ${formatDate(d.checkedAt)}` : "";

/** `phone` (Stage 3, phone page only): same data and actions drawn as phone rows; desktop never passes it. */
export function LiveDocuments({ applicationId, phone = false }: { applicationId: string; phone?: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<Doc | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Doc | null>(null);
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
      if (j.advanced === true) {
        // The last document: the application moved to "Send offer" by itself.
        toast.add({ title: "All documents verified", description: "Ready to send the offer.", type: "success" });
        applicantsChanged();
      } else toast.add({ title: decision === "verified" ? `${LABEL[d.slot]} verified` : "The applicant was asked for a new copy", type: "success" });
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

  const askSheet = asking ? (
    <ReasonSheet title={`Ask for a new ${LABEL[asking.slot]}?`} description="The applicant sees your message and can upload a new copy." label="What is wrong with it" confirmLabel="Ask for a new copy" busy={busy} error={sheetError}
      onCancel={() => setAsking(null)} onSubmit={(t) => void decide(asking, "resubmission_required", t.trim().slice(0, 300)).then((ok) => ok && setAsking(null))} />
  ) : null;

  if (phone) {
    const PTONE: Record<State, string> = { missing: "mu", checking: "in", to_review: "wn", verified: "ok", resubmission_required: "ro" };
    const sub = subText;
    const can = (d: Doc) => !!data?.canReview && !!d.versionId && d.state !== "checking";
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
                  {sub(d) ? <span className="pa-sub block whitespace-normal!">{sub(d)}</span> : null}
                  {d.state === "resubmission_required" && d.message ? <span className="pa-sub block whitespace-normal!">{d.message}</span> : null}
                </span>
                <span className={`pa-chip ${PTONE[d.state]} flex-none`}><span className="pa-dot" aria-hidden="true" />{CHIP[d.state].text}</span>
              </>
            );
            return can(d) ? <button key={d.slot} type="button" aria-haspopup="dialog" className="pa-row w-full items-start! text-left" onClick={() => setPicked(d)}>{row}</button> : <div key={d.slot} className="pa-row items-start!">{row}</div>;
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
        <PaSheet title={picked ? LABEL[picked.slot] ?? picked.slot : ""} open={!!picked} onClose={() => setPicked(null)}>
          {picked ? (
            <>
              <PaSheetRow title="View the file" onClick={() => { const d = picked; setPicked(null); void open(d); }} />
              {picked.state !== "verified" ? <PaSheetRow title="Verify" onClick={() => { const d = picked; setPicked(null); void decide(d, "verified"); }} /> : null}
              {picked.state !== "resubmission_required" ? <PaSheetRow title="Ask for a new copy" onClick={() => { const d = picked; setPicked(null); setSheetError(null); setAsking(d); }} /> : null}
            </>
          ) : null}
        </PaSheet>
        {askSheet}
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
                    <span className="block text-[14px] text-(--ap-muted)">
                      {subText(d)}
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
      {askSheet}
    </div>
  );
}
