import Link from "next/link";
import { PORTAL_NAMES, authPaths, parsePortal } from "@/lib/auth/portals";
import type { Portal } from "@/lib/auth/types";
import { STATE_ART } from "@/components/shared/state-art";

/**
 * Lead 2026-12-29: same layout as the error / not-found screens and the in-app account states (StatusGate):
 * centred line art in the app's colours, Lora title, one short line, one main button and a text link.
 */
function CenteredState({ title, body, primary, secondary }: { title: string; body: string; primary: { href: string; label: string }; secondary?: { href: string; label: string } }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-3 px-6 py-10 text-center" style={{ fontFamily: "var(--font-phone-sans), system-ui, sans-serif" }}>
      <div className="mb-3 w-full max-w-[220px]" dangerouslySetInnerHTML={{ __html: STATE_ART.access }} />
      <h1 className="text-[26px] leading-tight font-semibold" style={{ color: "var(--ap-ink)", fontFamily: "var(--font-phone-serif), Georgia, serif" }}>{title}</h1>
      <p className="max-w-[340px] text-[15px] leading-relaxed" style={{ color: "var(--ap-muted)" }}>{body}</p>
      <div className="mt-3 flex w-full max-w-[320px] flex-col gap-2">
        <Link href={primary.href} className="inline-flex min-h-12 w-full items-center justify-center rounded-full px-5 text-[15px] font-bold text-white" style={{ background: "var(--ap-violet)" }}>{primary.label}</Link>
        {secondary ? (
          <Link href={secondary.href} className="inline-flex min-h-11 items-center justify-center text-[15px] font-bold" style={{ color: "var(--ap-ink)" }}>{secondary.label}</Link>
        ) : null}
      </div>
    </main>
  );
}

/**
 * Shown after sign-in when the account is suspended or deactivated. No reason
 * is ever shown (contract: auth-and-invitations.md section 2). Used by the
 * shared /account-suspended and each app's own /<app>/account-suspended.
 */
export function AccountSuspended({ portal = "talent" }: { portal?: Portal }) {
  const paths = authPaths(portal);
  return (
    <CenteredState
      title="This account is not active"
      body="Please contact Beeliv. The team will take it from here."
      primary={{ href: "/contact", label: "Contact Beeliv" }}
      secondary={{ href: paths.loginPath, label: "Back to log in" }}
    />
  );
}

/**
 * Signed in, but not entitled to the area asked for. One neutral message,
 * never naming another organisation or person. `available` (MOCK: the server
 * will decide this) offers the portal this person CAN use.
 */
export function AccessDenied({
  portal = "talent",
  available: rawAvailable,
}: {
  portal?: Portal;
  available?: unknown;
}) {
  const paths = authPaths(portal);
  const available = parsePortal(rawAvailable);
  const hasAlt = available !== "talent";
  return (
    <CenteredState
      title="You don't have access to this area"
      body="You can still use the parts of Beeliv your account is set up for. If you think this is a mistake, contact Beeliv."
      primary={hasAlt ? { href: authPaths(available).homePath, label: `Go to ${PORTAL_NAMES[available]}` } : { href: paths.loginPath, label: "Back to log in" }}
      secondary={hasAlt ? { href: paths.loginPath, label: "Back to log in" } : { href: "/contact", label: "Contact Beeliv" }}
    />
  );
}
