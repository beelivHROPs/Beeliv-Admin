"use client";

/**
 * In-page PDF viewer for phones. Phone browsers (Android Chrome in particular) cannot show a PDF inside an iframe: they
 * download it or open a blank tab instead. So on phones, and on any browser without a built-in PDF viewer, the pages are
 * drawn here with pdf.js (pdfjs-dist, already a dependency), one canvas per page, full width, scrolling inside the page.
 * Desktop browsers with a PDF viewer keep the plain iframe (unchanged).
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const MAX_PAGES = 30;

/** True on phones (below 768px) or when the browser has no built-in PDF viewer. */
function useNeedsPdfJs(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(max-width: 767px)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(max-width: 767px)").matches || (navigator as Navigator & { pdfViewerEnabled?: boolean }).pdfViewerEnabled === false,
    () => false,
  );
}

/** The PDF drawn page by page. `className` sizes the scroll box. */
export function PdfPages({ url, title, className = "" }: { url: string; title: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<{ url: string; phase: "ready" | "failed" } | null>(null);
  const phase = state?.url === url ? state.phase : "loading";

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => void) | null = null;
    void (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
        const task = pdfjs.getDocument({ url });
        destroy = () => void task.destroy();
        const doc = await task.promise;
        const el = box.current;
        if (cancelled || !el) return;
        el.replaceChildren();
        const width = el.clientWidth || 360;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
          const page = await doc.getPage(n);
          if (cancelled) return;
          const viewport = page.getViewport({ scale: (width / page.getViewport({ scale: 1 }).width) * dpr });
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.style.width = "100%";
          canvas.style.height = "auto";
          canvas.className = "block rounded-lg bg-white shadow-[0_1px_3px_rgba(28,18,40,.12)]";
          canvas.setAttribute("aria-hidden", "true");
          el.appendChild(canvas);
          await page.render({ canvas, viewport }).promise;
        }
        if (!cancelled) setState({ url, phase: "ready" });
      } catch {
        if (!cancelled) setState({ url, phase: "failed" });
      }
    })();
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [url]);

  return (
    <div className={`relative overflow-y-auto rounded-2xl bg-[#efecf1] p-2 ${className}`} role="document" aria-label={title} aria-busy={phase === "loading" || undefined}>
      {phase === "loading" ? <div className="ap-shimmer absolute inset-2 rounded-lg" aria-hidden="true" /> : null}
      {phase === "failed" ? <p className="m-0 p-6 text-center text-[14px] text-(--ap-muted,#625a64)">We couldn&apos;t show this PDF.</p> : null}
      <div ref={box} className="flex flex-col gap-2" />
    </div>
  );
}

/** Desktop with a PDF viewer: the iframe as before. Phones and browsers without one: PdfPages. */
export function PdfFrame({ url, title, className = "" }: { url: string; title: string; className?: string }) {
  const pdfJs = useNeedsPdfJs();
  if (pdfJs) return <PdfPages url={url} title={title} className={className} />;
  return <iframe title={title} src={`${url}#toolbar=0&navpanes=0&view=FitH`} className={`block w-full border-0 bg-white ${className}`} referrerPolicy="no-referrer" />;
}
