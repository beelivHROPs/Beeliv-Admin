"use client";

/**
 * Stage 3 phone document page (sheet PA_DocView): head card (photo, name, "document · uploaded when", chip), the
 * preview, a facts card, rows that open Version history / Activity history, and the person's profile. Verify and
 * "Something is wrong with it" sit at the end of the page; replacing the file is in the top-bar "…" menu.
 * Rendered by DocumentViewer on phones only; every action is the desktop handler, nothing is duplicated.
 */
import Link from "next/link";
import { useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { TopbarMenu } from "@/components/admin/PhoneDetail";
import { SensitiveValue } from "@/components/admin/SensitiveValue";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import "@/components/admin/phone/pa.css";
import type { DocumentRecord } from "@/lib/admin/documentation/types";
import { formatDate, formatTime } from "@/lib/applicant/time";
import { AdminFilePreview } from "./DemoFile";
import { formatSize } from "./parts";
import { docChip, uploadedWhen } from "./PhoneDocumentation";
import { X } from "@/components/applicant/icons";

const when = (iso: string) => `${formatDate(iso)}, ${formatTime(iso)}`;
type Panel = "menu" | "versions" | "history" | null;

export function PhoneDocumentView({
  doc, demoKey, personHref, busy, notice, onDismiss, onVerify, onReupload, onReplace,
}: {
  doc: DocumentRecord;
  demoKey: string | null;
  personHref: string;
  busy: boolean;
  notice: { kind: "ok" | "error"; text: string } | null;
  onDismiss: () => void;
  onVerify: () => void;
  onReupload: () => void;
  onReplace: () => void;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const c = doc.capabilities;
  const [label, tone] = docChip(doc.status);
  const up = uploadedWhen(doc.uploadedAt);
  const CH = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none text-[#8a828c]"><path d="M9 6l6 6-6 6" /></svg>;
  const tile = (path: React.ReactNode) => <span className="pa-tile-ic soft" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{path}</svg></span>;
  const lastVersion = doc.versions[doc.versions.length - 1];

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      {c.canReplace ? (
        <TopbarMenu>
          <button type="button" className="pa-dk-rb flex size-10 flex-none items-center justify-center rounded-full bg-white text-[#1f1a20] shadow-[0_1px_2px_rgba(28,18,40,.06),0_6px_14px_-6px_rgba(28,18,40,.18)]" aria-label="More actions" disabled={busy} onClick={() => setPanel("menu")}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="18" cy="12" r="1.6" /></svg>
          </button>
        </TopbarMenu>
      ) : null}

      {notice ? (
        <div role={notice.kind === "error" ? "alert" : "status"} className="pa-card flex items-center gap-3 p-3.5">
          <p className="m-0 min-w-0 flex-1 text-[14px] font-semibold">{notice.text}</p>
          <button type="button" aria-label="Close" className="ap-hit -my-2 -mr-2 flex size-10 shrink-0 items-center justify-center rounded-full text-(--ap-muted)" onClick={onDismiss}><X className="size-4" aria-hidden="true" /></button>
        </div>
      ) : null}

      <div className="pa-card flex items-center gap-3 p-3.5">
        <AdminAvatar name={doc.owner.name} personId={doc.owner.kind === "staff" ? doc.owner.id : null} placementId={doc.owner.kind === "applicant" ? doc.owner.id : null} size={52} />
        <span className="min-w-0 flex-1">
          <span className="pa-nm block text-[17px]! whitespace-normal!">{doc.owner.name}</span>
          <span className="pa-sub mt-0.5 block whitespace-normal!">{doc.docType}{up ? ` · ${up}` : " · not uploaded"}</span>
        </span>
        <span className={`pa-chip ${tone} flex-none`}><span className="pa-dot" aria-hidden="true" />{label}</span>
      </div>

      <div className="pa-card pa-docprev overflow-hidden p-3">
        <AdminFilePreview
          fileKey={demoKey}
          ownerName={doc.owner.name}
          sensitiveLabel={doc.sensitive?.label}
          subject={{ kind: doc.owner.kind, inScope: true }}
          href={`/admin/recruitment/documentation/${doc.id}`}
          fallback={
            <div className="flex min-h-[240px] flex-col items-center justify-center gap-2 p-4 text-center">
              <p className="m-0 text-[15px] font-semibold">{doc.filename ? "Secure preview opens here once storage is connected" : "No file has been uploaded yet"}</p>
              <p className="pa-sub m-0 [overflow-wrap:anywhere] whitespace-normal!">{doc.filename ? `${doc.filename}${doc.sizeBytes ? ` (${formatSize(doc.sizeBytes)})` : ""}` : "When the person uploads it, the file shows here for review."}</p>
            </div>
          }
        />
      </div>

      <div className="pa-card">
        <div className="pa-kv"><span>Reference</span><b>{doc.reference}</b></div>
        <div className="pa-kv"><span>Uploaded by</span><b>{doc.uploader ? doc.uploader.name : "Not uploaded"}</b></div>
        <div className="pa-kv"><span>{doc.owner.kind === "staff" ? "Staff context" : "Vacancy"}</span><b>{doc.context}</b></div>
        <div className="pa-kv"><span>Reviewer</span><b>{doc.reviewer ?? "Unassigned"}</b></div>
        <div className="pa-kv"><span>Verified</span><b>{doc.verifiedAt ? `${doc.verifiedBy}, ${formatDate(doc.verifiedAt)}` : "Not yet"}</b></div>
        {doc.sensitive ? <div className="pa-kv"><span>{doc.sensitive.label}</span><b><SensitiveValue label={doc.sensitive.label} masked={doc.sensitive.masked} record={`${doc.sensitive.label}, ${doc.owner.name}`} subject={{ kind: doc.owner.kind, inScope: true }} /></b></div> : null}
      </div>

      <div className="pa-card overflow-hidden">
        <button type="button" aria-haspopup="dialog" onClick={() => setPanel("versions")} className="pa-row w-full text-left">
          {tile(<><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20z" /><path d="M14 3.5V8h4" /></>)}
          <span className="min-w-0 flex-1"><span className="pa-nm block text-[15px]!">Version history</span><span className="pa-sub block">{doc.versions.length ? `${doc.versions.length} ${doc.versions.length === 1 ? "version" : "versions"}${lastVersion ? `, latest by ${lastVersion.uploadedBy}` : ""}` : "No versions yet"}</span></span>
          {CH}
        </button>
        <button type="button" aria-haspopup="dialog" onClick={() => setPanel("history")} className="pa-row w-full text-left">
          {tile(<><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" /><path d="M3.5 4v4h4" /><path d="M12 8v4l3 2" /></>)}
          <span className="min-w-0 flex-1"><span className="pa-nm block text-[15px]!">Activity history</span>{doc.note ? <span className="pa-sub block">{doc.note}</span> : null}</span>
          {CH}
        </button>
        <Link href={personHref} className="pa-row">
          {tile(<><circle cx="12" cy="8" r="3.5" /><path d="M5 20c1.2-3.6 4-5.5 7-5.5s5.8 1.9 7 5.5" /></>)}
          <span className="min-w-0 flex-1"><span className="pa-nm block text-[15px]!">{doc.owner.kind === "staff" ? "Staff profile" : "Applicant profile"}</span><span className="pa-sub block">{doc.owner.reference}</span></span>
          {CH}
        </Link>
      </div>

      {c.canVerify || c.canRequestResubmission ? (
        <div className="pa-foot pa-foot-bare">
          {c.canVerify ? <button type="button" className="pa-pbtn" disabled={busy} onClick={onVerify}>Verify</button> : null}
          {c.canRequestResubmission ? <button type="button" className="pa-gbtn w-full justify-center" disabled={busy} onClick={onReupload}>Something is wrong with it</button> : null}
        </div>
      ) : (
        <p className="pa-sub m-0 whitespace-normal!">{doc.requiredAction}</p>
      )}

      <PaSheet title="More" open={panel === "menu"} onClose={() => setPanel(null)}>
        <PaSheetRow title={doc.versions.length ? "Replace with a new version" : "Upload on their behalf"} onClick={() => { setPanel(null); onReplace(); }} />
      </PaSheet>
      <PaSheet title="Version history" open={panel === "versions"} onClose={() => setPanel(null)}>
        {doc.versions.length === 0 ? <p className="pa-empty">No versions yet.</p> : [...doc.versions].reverse().map((v) => (
          <div key={v.version} className="pa-row">
            <span className="min-w-0 flex-1"><span className="pa-nm block whitespace-normal! break-all">Version {v.version}: {v.filename}</span><span className="pa-sub block whitespace-normal!">{formatSize(v.sizeBytes)}, {v.uploadedBy}, {when(v.uploadedAt)}</span></span>
            <span className={`pa-chip ${v.current ? "in" : "mu"} flex-none`}>{v.current ? "Current" : "Earlier"}</span>
          </div>
        ))}
      </PaSheet>
      <PaSheet title="Activity history" open={panel === "history"} onClose={() => setPanel(null)}>
        {doc.history.length === 0 ? <p className="pa-empty">Nothing has happened to this document yet.</p> : [...doc.history].reverse().map((h) => (
          <div key={h.id} className="pa-row items-start!">
            <span className="min-w-0 flex-1">
              <span className="pa-nm block whitespace-normal!">{h.action}</span>
              <span className="pa-sub block whitespace-normal!">{h.actor} · {when(h.at)}</span>
              {h.previous || h.next ? <span className="pa-sub block whitespace-normal!">{h.previous ?? "None"} to {h.next ?? "None"}</span> : null}
              {h.note ? <span className="pa-sub block whitespace-normal!">Reason: {h.note}</span> : null}
            </span>
          </div>
        ))}
      </PaSheet>
    </div>
  );
}
