/**
 * DEMO ONLY: remove with the other demo fixtures at go-live (lib/demo-files/*).
 *
 * Bundled sample files for the demo file store. When a document has NO file the user
 * uploaded, the store falls back to one of these so the project lead can judge the real
 * preview on every document page. The fallback never overrides a stored file, only exists
 * while the server-decided demo mode is on (the store checks that), and is clearly
 * labelled "Sample preview" in the UI.
 *
 *  - PDF-type documents: a one-page "Sample preview" PDF built here in the browser.
 *  - image-type documents (photo, ID): a neutral "Sample preview" PNG drawn on a canvas.
 * Nothing is fetched: the old dev-only file route was removed when each app moved to its own domain,
 * which left every sample document saying "This document isn't available" (QA 2026-12-14).
 */

export const SAMPLE_NAME = "Sample preview";

/** Image-type documents (photo / ID) get the sample image; everything else gets the sample PDF. */
export function sampleKindFor(key: string): "pdf" | "png" {
  return /photo|passport|valid-id|identity|nin|selfie|doc-id/i.test(key) ? "png" : "pdf";
}

/** Label for the "Sample preview, <document>" download name, when the key carries one. */
export function sampleLabelFor(key: string): string {
  return key.startsWith("demo-sample:") ? key.split(":").slice(2).join(":") : "";
}

const cache: Partial<Record<"pdf" | "png", Promise<Blob | null>>> = {};

/** A minimal valid one-page PDF that says "Sample preview" (byte offsets computed for the xref table). */
function samplePdf(): Blob {
  const text = "BT /F1 28 Tf 72 700 Td (Sample preview) Tj /F1 13 Tf 0 -34 Td (Demo file for localhost only. Real documents open here on live.) Tj ET";
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, n) => { offsets.push(out.length); out += `${n + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([out], { type: "application/pdf" });
}

/** A neutral 600x400 "Sample preview" image. */
function samplePng(): Promise<Blob | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  const c = document.createElement("canvas");
  c.width = 600; c.height = 400;
  const g = c.getContext("2d");
  if (!g) return Promise.resolve(null);
  g.fillStyle = "#efe9f2"; g.fillRect(0, 0, 600, 400);
  g.fillStyle = "#5b087b"; g.font = "600 30px sans-serif"; g.textAlign = "center"; g.fillText("Sample preview", 300, 200);
  g.fillStyle = "#6b6370"; g.font = "16px sans-serif"; g.fillText("Demo image for localhost only", 300, 236);
  return new Promise((resolve) => c.toBlob((b) => resolve(b), "image/png"));
}

export function loadSampleBlob(kind: "pdf" | "png"): Promise<Blob | null> {
  cache[kind] ??= (kind === "png" ? samplePng() : Promise.resolve(samplePdf())).catch(() => null);
  return cache[kind]!;
}
