"use client";

/**
 * Reports unexpected script errors and unhandled promise failures on every page (see ./crash-report.ts). Errors from
 * browser extensions or other sites' scripts are ignored, and so is the harmless "ResizeObserver loop" warning.
 * Mounted once in app/layout.tsx, next to ErrorWatch. Page crashes caught by an error screen are reported there.
 */
import { useEffect } from "react";
import { reportCrash } from "./crash-report";

const NOISE = /ResizeObserver loop|Script error\.?$|AbortError|The user aborted a request/i;

export function CrashWatch() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => {
      if (e.filename && !e.filename.startsWith(window.location.origin)) return;
      if (NOISE.test(e.message || "")) return;
      reportCrash("error", e.error ?? e.message);
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      const r: unknown = e.reason;
      const text = r instanceof Error ? `${r.name} ${r.message}` : String(r ?? "");
      if (NOISE.test(text)) return;
      reportCrash("promise", r);
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
