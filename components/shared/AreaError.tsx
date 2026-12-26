"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { NOT_FOUND_SVG } from "./not-found-art";
import { ERROR_ART } from "./error-art";
import { useMarkNotFound } from "./not-found-flag";
import { errorReference } from "@/lib/ui/error-reference";
import { PUBLIC_CONTACT_MAILTO } from "@/lib/public-site/contact-address";

/**
 * Error and not-found screen for the Staff, Client and Admin areas. Rendered inside each area's
 * layout, so it inherits that app's tokens (violet / plum), fonts and dark mode through the
 * --ap-* variables; no colours of its own. Uses the app's primary button (ap-btn ap-btn-p) and
 * outlined button (ap-btn-o), both 44px high.
 *
 * Shows nothing taken from the error: no message, stack or URL. The only error-derived text is the
 * short Reference built from Next's opaque error.digest (see lib/ui/error-reference.ts).
 */
const CONTACT_HREF = PUBLIC_CONTACT_MAILTO; // same address as the public site footer (one source: lib/public-site/contact-address.ts)

export function AreaError({
  kind,
  homeHref,
  digest,
  onRetry,
  inShell = false,
}: {
  kind: "error" | "not-found";
  /** Rendered inside the signed-in app frame (header + bottom nav), so it only fills the content area. */
  inShell?: boolean;
  homeHref: string;
  digest?: unknown;
  onRetry?: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useMarkNotFound(inShell && kind === "not-found");
  useEffect(() => {
    headingRef.current?.focus();
  }, []);
  const reference = kind === "error" ? errorReference(digest) : "";
  const isError = kind === "error";

  return (
    <main
      className={`mx-auto flex ${inShell ? "min-h-[calc(100dvh-240px)]" : "min-h-dvh"} w-full max-w-md flex-col items-center justify-center gap-3 px-6 py-10 text-center`}
      style={{ fontFamily: "var(--font-phone-sans), system-ui, sans-serif" }}
      role={isError ? "alert" : undefined}
    >
      <div className="mb-4 w-full max-w-[260px]" dangerouslySetInnerHTML={{ __html: isError ? ERROR_ART.crash : NOT_FOUND_SVG }} />
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="text-[26px] leading-tight font-semibold outline-none"
        style={{ color: "var(--ap-ink)", fontFamily: "var(--font-phone-serif), Georgia, serif" }}
      >
        {isError ? "Something went wrong" : "This page is not here"}
      </h1>
      <p className="max-w-[320px] text-[15px] leading-relaxed" style={{ color: "var(--ap-muted)" }}>
        {isError
          ? "We could not finish that. Please try again."
          : "The link may be wrong, or the page has moved. Head back home and carry on from there."}
      </p>
      <div className="mt-3 flex w-full max-w-[320px] flex-col gap-2">
        {isError && onRetry ? (
          <button type="button" onClick={onRetry} className="ap-btn ap-btn-p min-h-12 w-full rounded-full!">
            Try again
          </button>
        ) : null}
        <Link href={homeHref} className={`ap-btn min-h-12 w-full rounded-full! ${isError && onRetry ? "ap-btn-o" : "ap-btn-p text-white!"}`}>
          Go to home
        </Link>
        <a href={CONTACT_HREF} className="inline-flex min-h-11 items-center justify-center text-[15px] font-bold" style={{ color: "var(--ap-ink)" }}>
          Contact Beeliv
        </a>
      </div>
      {reference ? (
        <p className="text-sm" style={{ color: "var(--ap-muted)" }}>
          Reference: <span className="font-semibold tabular-nums">{reference}</span>
        </p>
      ) : null}
    </main>
  );
}
