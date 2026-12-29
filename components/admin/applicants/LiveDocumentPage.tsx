"use client";

/**
 * One applicant document on live: the file is shown in the page, and HR verifies it or says something is wrong with it
 * (lead 2026-12-28: "Ask for a new copy" belongs on the view page, not in the list). Desktop follows the approved Document
 * page (header, Preview, Actions, Details); phone follows sheet PA_DocView (head card, preview, facts, Verify and
 * "Something is wrong with it" at the end). Opening the page records the opening, which the database needs before a decision.
 */
import { PdfFrame } from "@/components/shared/documents/PdfPages";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { ReasonSheet } from "@/components/admin/offers/Sheet";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import "@/components/admin/phone/pa.css";
import { ChevronLeft, ExternalLink, FileText } from "@/components/applicant/icons";
import { Chip, DETAIL_TITLE } from "@/components/applicant/primitives";
import { toast } from "@/components/ui/toast";
import { useApplicant } from "@/lib/admin/applicants/hooks";
import { applicantsChanged } from "@/lib/admin/applicants/live";
import { applicantHref } from "@/lib/admin/links";
import { CHIP, LABEL, call, message, str, subText, toDocs, type Doc, type State } from "./LiveDocuments";

const CARD = "ap-card rounded-[20px] p-5 min-[768px]:p-6";
const H2 = "text-[17px] font-bold text-(--ap-ink)";
const DT = "text-[12px] font-bold tracking-wide text-(--ap-muted) uppercase";
const PTONE: Record<State, string> = { missing: "mu", checking: "in", to_review: "wn", verified: "ok", resubmission_required: "ro" };
const isPdf = (t: string) => t === "application/pdf";
const isImage = (t: string) => /^image\//.test(t);

export function LiveDocumentPage({ applicationId, slot }: { applicationId: string; slot: string }) {
  const router = useRouter();
  const phone = useIsPhone() === true;
  const applicant = useApplicant(applicationId);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [canReview, setCanReview] = useState(false);
  const [failed, setFailed] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [fileState, setFileState] = useState<"loading" | "ready" | "error" | "none">("loading");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const openFile = useCallback(async (d: Doc) => {
    setFileState("loading");
    try {
      const j = await call("open", { applicationId, versionId: d.versionId });
      if (alive.current) { setUrl(str(j.url)); setFileState(str(j.url) ? "ready" : "error"); }
    } catch {
      if (alive.current) setFileState("error");
    }
  }, [applicationId]);

  const load = useCallback(() => {
    call("list", { applicationId }).then((j) => {
      const d = toDocs(j.documents).find((x) => x.slot === slot) ?? null;
      const may = j.canReview === true;
      setFailed(false);
      setDoc(d);
      setCanReview(may);
      if (d && may && d.versionId && d.state !== "checking") void openFile(d);
      else setFileState("none");
    }, () => setFailed(true));
  }, [applicationId, slot, openFile]);
  useEffect(() => load(), [load]);

  const back = applicantHref(applicationId);
  const label = LABEL[slot] ?? slot;
  const name = applicant.data?.name ?? "";
  const place = applicant.data ? [applicant.data.vacancy, applicant.data.outlet].filter(Boolean).join(" · ") : "";

  async function decide(decision: "verified" | "resubmission_required", text?: string) {
    if (!doc) return;
    setBusy(true);
    setSheetError(null);
    try {
      const j = await call("decide", { applicationId, versionId: doc.versionId, decision, ...(text ? { message: text } : {}) });
      if (j.advanced === true) {
        // The last document: the application moved to "Send offer" by itself.
        toast.add({ title: "All documents verified", description: "Ready to send the offer.", type: "success" });
        applicantsChanged();
      } else toast.add({ title: decision === "verified" ? `${label} verified` : "The applicant was asked for a new copy", type: "success" });
      setAsking(false);
      router.push(back);
    } catch (e) {
      if (decision === "verified") toast.add({ title: "That wasn't saved", description: message(e), type: "error" });
      else setSheetError(message(e));
      setBusy(false);
    }
  }

  const canVerify = canReview && !!doc?.versionId && doc.state !== "verified" && doc.state !== "checking";
  const canAsk = canReview && !!doc?.versionId && doc.state !== "resubmission_required" && doc.state !== "checking";
  const askSheet = asking ? (
    <ReasonSheet title={`What is wrong with the ${label}?`} description={`${name.split(" ")[0] || "The applicant"} sees your message and can upload a new copy.`} label="What is wrong with it" confirmLabel="Ask for a new copy" busy={busy} error={sheetError}
      onCancel={() => setAsking(false)} onSubmit={(t) => void decide("resubmission_required", t.trim().slice(0, 300))} />
  ) : null;

  const preview = (tall: string) =>
    fileState === "loading" ? <div className={`ap-shimmer ${tall} rounded-2xl`} role="status" aria-busy="true" aria-label="Loading the file" />
    : fileState === "none" ? <Empty text={doc?.state === "checking" ? "The file is still being checked for viruses." : doc?.state === "missing" ? "No file has been uploaded yet." : "You can't open this file."} />
    : fileState === "error" || !url || !doc ? <Empty text="We couldn't show this file." action={doc ? <button type="button" className="ap-btn ap-btn-s ap-btn-sm" onClick={() => void openFile(doc)}>Try again</button> : null} />
    : isPdf(doc.mediaType) ? <PdfFrame url={url} title={`${label} for ${name}`} className={`${tall} rounded-2xl`} />
    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL; next/image would proxy and cache it
    : isImage(doc.mediaType) ? <img src={url} alt={`${label} for ${name}`} referrerPolicy="no-referrer" className="mx-auto block max-h-[68vh] w-auto max-w-full rounded-2xl object-contain" onError={() => setFileState("error")} />
    : <Empty text="This file type can't be shown here." action={<button type="button" className="ap-btn ap-btn-s ap-btn-sm" onClick={() => void reopenInTab()}>Open the file</button>} />;

  // Lead 2026-12-29: every document can open in a new tab, on every device (icon only).
  const openTab = (cls: string) => (doc && fileState === "ready" ? (
    <button type="button" onClick={() => void reopenInTab()} aria-label="Open in a new tab" title="Open in a new tab" className={`inline-flex size-10 items-center justify-center rounded-full bg-white/95 text-(--ap-ink) shadow-[0_1px_2px_rgba(28,18,40,.08),0_6px_14px_-6px_rgba(28,18,40,.25)] hover:text-(--ap-violet) ${cls}`}>
      <ExternalLink className="size-[18px]" aria-hidden="true" />
    </button>
  ) : null);

  async function reopenInTab() {
    if (!doc) return;
    // Opened first so the browser does not block it, then pointed at a fresh 60-second link.
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    try {
      const j = await call("open", { applicationId, versionId: doc.versionId });
      if (tab) tab.location.href = str(j.url);
    } catch (e) {
      tab?.close();
      toast.add({ title: "The file couldn't be opened", description: message(e), type: "error" });
    }
  }

  if (failed) {
    return (
      <div className={phone ? "pa pa-body" : ""} style={phone ? { gap: 12 } : undefined}>
        {phone ? null : <Back href={back} />}
        <div className={phone ? "pa-card p-3.5" : CARD}>
          <p className="m-0 text-[15px]">This document couldn&apos;t be loaded.</p>
          <button type="button" className="ap-btn ap-btn-s ap-btn-sm mt-3" onClick={() => { setFailed(false); load(); }}>Try again</button>
        </div>
      </div>
    );
  }

  if (phone) {
    return (
      <div className="pa pa-body" style={{ gap: 12 }}>
        <div className="pa-card flex items-center gap-3 p-3.5">
          <AdminAvatar name={name || label} placementId={applicationId} size={52} />
          <span className="min-w-0 flex-1">
            <span className="pa-nm block truncate text-[17px]! leading-tight">{name || " "}</span>
            <span className="pa-sub mt-0.5 block whitespace-normal!">{label}{doc?.checkedAt ? ` · ${subText(doc)}` : ""}</span>
          </span>
          {doc ? <span className={`pa-chip ${PTONE[doc.state]} flex-none`}><span className="pa-dot" aria-hidden="true" />{CHIP[doc.state].text}</span> : null}
        </div>
        <div className="pa-card relative overflow-hidden p-3">{preview("h-[60vh] min-h-[320px]")}{openTab("absolute top-5 right-5 z-10")}</div>
        {doc ? (
          <div className="pa-card">
            <div className="pa-kv"><span>Document</span><b>{label}</b></div>
            {place ? <div className="pa-kv"><span>Job</span><b>{place}</b></div> : null}
            <div className="pa-kv"><span>Status</span><b>{subText(doc) || CHIP[doc.state].text}</b></div>
            {doc.state === "resubmission_required" && doc.message ? <div className="pa-kv"><span>What was wrong</span><b>{doc.message}</b></div> : null}
          </div>
        ) : null}
        {canVerify || canAsk ? (
          <div className="pa-foot pa-foot-bare">
            {canVerify ? <button type="button" className="pa-pbtn" disabled={busy} onClick={() => void decide("verified")}>Verify</button> : null}
            {canAsk ? <button type="button" className="pa-gbtn w-full justify-center" disabled={busy} onClick={() => { setSheetError(null); setAsking(true); }}>Something is wrong with it</button> : null}
          </div>
        ) : null}
        {askSheet}
      </div>
    );
  }

  return (
    <div>
      <Back href={back} />
      <header className={`${CARD} mb-4 flex flex-wrap items-center gap-4`}>
        <AdminAvatar name={name || label} placementId={applicationId} size={48} />
        <div className="min-w-0 flex-1">
          <h1 className={`${DETAIL_TITLE} leading-tight break-words`}>{label}</h1>
          <p className="mt-1 text-[14px] text-(--ap-muted)">{[name, place].filter(Boolean).join(" · ") || "Application document"}</p>
        </div>
        {doc ? <Chip tone={CHIP[doc.state].tone}>{CHIP[doc.state].text}</Chip> : null}
      </header>

      <div className="grid gap-4 min-[1100px]:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]">
        <section className={`${CARD} min-w-0`} aria-labelledby="preview-h">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="preview-h" className={H2}>Preview</h2>
            {openTab("")}
          </div>
          {preview("h-[70vh] min-h-[420px]")}
        </section>

        <aside className="flex min-w-0 flex-col gap-4">
          <section className={CARD} aria-labelledby="actions-h">
            <h2 id="actions-h" className={`${H2} mb-3`}>Actions</h2>
            <div className="flex flex-col gap-2.5">
              {canVerify ? <button type="button" disabled={busy} onClick={() => void decide("verified")} className="ap-btn ap-btn-p h-11 text-white!">Verify</button> : null}
              {canAsk ? <button type="button" disabled={busy} onClick={() => { setSheetError(null); setAsking(true); }} className="ap-btn ap-btn-s h-11">Something is wrong with it</button> : null}
              {!canVerify && !canAsk ? <p className="m-0 text-[14px] text-(--ap-muted)">{doc?.state === "verified" ? "This document is verified." : "No actions are available for this document right now."}</p> : null}
              <p className="m-0 text-[13px] text-(--ap-muted)">Opening a document is recorded. Check that it is the right document and that the details are correct.</p>
            </div>
          </section>

          <section className={CARD} aria-labelledby="details-h">
            <h2 id="details-h" className={`${H2} mb-3`}>Details</h2>
            <dl className="m-0 grid grid-cols-1 gap-3 text-[14px]">
              <Field label="Document" value={label} />
              {name ? <Field label="Applicant" value={<Link href={back} className="font-semibold text-(--ap-ink) hover:text-(--ap-violet)">{name}</Link>} /> : null}
              {place ? <Field label="Job" value={place} /> : null}
              {doc ? <Field label="Status" value={subText(doc) || CHIP[doc.state].text} /> : null}
              {doc?.state === "resubmission_required" && doc.message ? <Field label="What was wrong" value={doc.message} /> : null}
            </dl>
          </section>
        </aside>
      </div>
      {askSheet}
    </div>
  );
}

function Empty({ text, action }: { text: string; action?: React.ReactNode }) {
  return (
    <div className="flex min-h-[280px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-(--ap-line) bg-(--ap-tint-soft) p-6 text-center">
      <FileText className="size-7 text-(--ap-violet)" aria-hidden="true" />
      <p className="m-0 text-[15px] font-semibold text-(--ap-ink)">{text}</p>
      {action}
    </div>
  );
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className={DT}>{label}</dt>
      <dd className="mt-0.5 break-words text-(--ap-ink-2)">{value}</dd>
    </div>
  );
}

function Back({ href }: { href: string }) {
  return (
    <Link href={href} className="mb-3 inline-flex h-10 items-center gap-1.5 text-[14px] font-semibold text-(--ap-muted) hover:text-(--ap-ink)">
      <ChevronLeft className="size-4" aria-hidden="true" /> Applicant
    </Link>
  );
}
