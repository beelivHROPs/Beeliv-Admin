"use client";

/** Upload a PDF for an SOP (live only). The file goes straight to private storage and is checked before it can be used. */
import { useRef, useState } from "react";
import { FileText, Upload } from "@/components/applicant/icons";
import { uploadSopPdf } from "@/lib/admin/sops-training/live";
import { ContentValidationError } from "@/lib/admin/sops-training/types";

export function SopPdfPicker({ name, onDone }: { name: string; onDone: (url: string, name: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    if (!file || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await uploadSopPdf(file);
      onDone(r.url, r.fileName);
    } catch (e) {
      setError(e instanceof ContentValidationError ? (e.fields.pdf ?? "Please try again.") : e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-2">
      {name ? (
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-(--ap-line) px-3 py-2">
          <FileText className="size-5 shrink-0 text-(--ap-violet)" aria-hidden="true" />
          <b className="min-w-0 flex-1 truncate text-[14px]">{name}</b>
          <button type="button" disabled={busy} onClick={() => input.current?.click()} className="ap-btn ap-btn-s ap-btn-sm">{busy ? "Uploading..." : "Replace"}</button>
          <button type="button" disabled={busy} onClick={() => onDone("", "")} className="ap-btn ap-btn-s ap-btn-sm">Remove</button>
        </div>
      ) : (
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className="ap-btn ap-btn-s h-11 w-full justify-center">
          <Upload className="size-4" aria-hidden="true" /> {busy ? "Uploading..." : "Upload a PDF (up to 10 MB)"}
        </button>
      )}
      <input ref={input} type="file" accept="application/pdf,.pdf" className="hidden" tabIndex={-1} aria-label="Choose a PDF" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      {error ? <p role="alert" className="mt-1.5 text-[13px] font-semibold text-(--ap-rose)">{error}</p> : null}
    </div>
  );
}
