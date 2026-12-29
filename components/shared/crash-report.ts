"use client";

/**
 * Crash detector (lead 2026-12-29): a page crash or an unexpected script error is sent to /api/client-errors, which
 * writes one "[client-crash]" line to the server log (Vercel logs), so we hear about breakages instead of them failing
 * silently. Sends only what helps fix it: error text (emails and long numbers masked), short stack, page path (no query
 * string), browser. Never form contents, names or tokens. At most 10 reports per page load, each distinct error once.
 */
import { useEffect } from "react";

type Kind = "boundary" | "error" | "promise";
let sent = 0;
const seen = new Set<string>();
const scrub = (s: string, n: number) => s.replace(/[^\s@<>"']+@[^\s@<>"']+/g, "[email]").replace(/\d{7,}/g, "[number]").slice(0, n);

export function reportCrash(kind: Kind, err: unknown, digest?: string) {
  if (typeof window === "undefined" || sent >= 10) return;
  const e = err instanceof Error ? err : new Error(typeof err === "string" ? err : "Unknown error");
  const message = scrub(String(e.message || "Unknown error"), 300);
  const key = `${kind}:${message}`;
  if (seen.has(key)) return;
  seen.add(key);
  sent += 1;
  const body = JSON.stringify({
    kind,
    name: String(e.name || "Error").slice(0, 60),
    message,
    stack: scrub((e.stack ?? "").split("\n").slice(0, 8).join("\n"), 1500),
    digest: digest ? String(digest).slice(0, 80) : undefined,
    path: window.location.pathname.slice(0, 200),
    ua: navigator.userAgent.slice(0, 200),
  });
  try {
    const queued = typeof navigator.sendBeacon === "function" && navigator.sendBeacon("/api/client-errors", new Blob([body], { type: "application/json" }));
    if (!queued) void fetch("/api/client-errors", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
  } catch {
    // Reporting must never break the page.
  }
}

/** For error screens (error.tsx): report the crash they are showing, once. */
export function useReportCrash(error: Error & { digest?: string }) {
  useEffect(() => {
    reportCrash("boundary", error, error.digest);
  }, [error]);
}
