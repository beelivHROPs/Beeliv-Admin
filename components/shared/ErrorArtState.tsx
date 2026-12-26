"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { authPaths, safeNextPath } from "@/lib/auth/portals";
import { ERROR_ART, type ErrorCause } from "./error-art";

/**
 * Error state (lead 2026-12-27: "like the new 404", one picture per cause, each app's colour, phones and desktop).
 * The unDraw illustration for the cause, a Lora title, one muted line and ONE action that can actually help,
 * centred in the free height. Used by ErrorPanel (Staff/Admin/Client) and the Applicant error screens.
 */

type App = "talent" | "admin" | "client";
const appFor = (pathname: string): App => (pathname.startsWith("/admin") ? "admin" : pathname.startsWith("/client") ? "client" : "talent");

/** Who to ask about access, in each app's own words (staff and applicants never deal with the Head of Operations). */
const ASK: Record<App, string> = {
  talent: "If you think you should, contact Beeliv.",
  client: "If you think you should, contact Beeliv.",
  admin: "If you think you should, ask the Head of Operations.",
};

/**
 * Title, line and action for each specific cause. "load" and "crash" are not here: they keep the page's own words.
 *   retry   = Try again (it can work once the cause clears)
 *   signin  = Sign in, then come back to this page (Try again can't fix an ended session)
 *   home    = Go to home (Try again would do nothing: no access / not switched on)
 */
export function causeCopy(cause: ErrorCause, pathname: string): { title: string; text: string; action: "retry" | "signin" | "home" } | null {
  switch (cause) {
    case "network":
      return { title: "Can't reach Beeliv", text: "Check your internet connection and try again. Nothing on your account has changed.", action: "retry" };
    case "session":
      return { title: "Your session has ended", text: "Sign in again to carry on. Nothing on your account has changed.", action: "signin" };
    case "access":
      return { title: "You don't have access", text: ASK[appFor(pathname)], action: "home" };
    case "mfa":
      return { title: "Confirm it's you", text: "Confirm it's you with your authenticator code, then try again.", action: "retry" };
    case "rate":
      return { title: "Too many attempts", text: "Wait a minute, then try again. Nothing on your account has changed.", action: "retry" };
    case "off":
      return { title: "Not switched on yet", text: "This part of Beeliv isn't switched on yet. Nothing on your account has changed.", action: "home" };
    default:
      return null;
  }
}

const BTN = "ap-btn ap-btn-p mt-3 min-h-12 w-full max-w-[320px] rounded-full! text-white!";

export function ErrorArtState({ title, text, onRetry, retryLabel = "Try again", fill = true, cause = "load", action = "retry" }: {
  title: string;
  text: string;
  onRetry?: () => void;
  retryLabel?: string;
  /** Centre in the screen's free height (page-level errors). Off when it sits inside other content. */
  fill?: boolean;
  /** Which illustration: no connection, session ended, no access, too many attempts, not switched on, crash... */
  cause?: ErrorCause;
  /** The one button: Try again, Sign in (back to this page afterwards) or Go to home. */
  action?: "retry" | "signin" | "home";
}) {
  const pathname = usePathname() ?? "/";
  const app = appFor(pathname);
  const loginPath = authPaths(app).loginPath;
  // Home of the area the person is in (/staff, /applicant, /admin, /client).
  const home = "/" + (pathname.split("/")[1] || "");
  const next = safeNextPath(pathname);
  return (
    <section role="alert" className={`flex ${fill ? "min-h-[calc(100dvh-260px)] min-[768px]:min-h-[calc(100dvh-220px)]" : ""} flex-col items-center justify-center gap-2 px-2 py-6 text-center`}>
      <div className="mb-3 w-full max-w-[240px] min-[768px]:max-w-[280px]" dangerouslySetInnerHTML={{ __html: ERROR_ART[cause] }} />
      <h2 className="m-0 font-(family-name:--font-phone-serif)! text-[22px] leading-tight font-semibold text-(--ap-ink) min-[768px]:text-[26px]">{title}</h2>
      <p className="m-0 max-w-[300px] text-[14.5px] leading-relaxed text-(--ap-muted)">{text}</p>
      {action === "signin" ? (
        <Link href={next ? `${loginPath}?next=${encodeURIComponent(next)}` : loginPath} className={BTN}>Sign in</Link>
      ) : action === "home" ? (
        <Link href={home} className={BTN}>Go to home</Link>
      ) : onRetry ? (
        <button type="button" onClick={onRetry} className={BTN}>{retryLabel}</button>
      ) : null}
    </section>
  );
}
