"use client";

/**
 * The frame every invite form sits in (approved boards DK_XInvite / DK_XClientInvite / DK_XAdminInvite).
 *
 *  - Phones (< 768px): exactly the old bottom sheet (SheetFrame), nothing changes.
 *  - Desktop and tablet: a full page laid over the current page's content area (the sidebar and top bar stay),
 *    with a back link, the page title, the step bar, the form card on the left and a "What happens next" panel
 *    on the right. Esc, the back link and Cancel close it, the same as the sheet.
 *
 * Presentation only: the forms inside keep their own state, checks and server calls.
 */
import { useEffect, useId, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { SheetFrame } from "@/components/admin/offers/Sheet";
import { useIsClient, useIsPhone } from "@/components/applicant/motion";
import { Check, ChevronLeft, LockKeyhole } from "@/components/applicant/icons";
import { Store } from "@/components/client/icons";
import { useDialogFocus } from "@/lib/a11y/useDialogFocus";
import type { InvitationKind } from "@/lib/admin/team-access/types";

const PAGE: Record<InvitationKind, { title: string; lead: string }> = {
  staff: { title: "Invite staff", lead: "Add the basics. They get an invitation, set a password and fill in the rest themselves." },
  client: { title: "Invite client", lead: "You set the business details. The client's contact gets an invitation and finishes only their own account." },
  internal: { title: "Invite team member", lead: "For people who work at Beeliv. They only see the clients you give them." },
};

/** True to what the code does: nothing is sent until "Send invitation" (email from hello@) or an access link; links last 7 days. */
const NEXT: Record<InvitationKind, string[]> = {
  staff: [
    "You create the invitation. Nothing is sent yet.",
    "You send it by email from hello@, or create an access link (valid 7 days).",
    "They set a password and confirm a code.",
    "They add their own photo, ID, bank and next of kin.",
  ],
  client: [
    "You create the client, its outlets and the invitation. Nothing is sent yet.",
    "You send it by email from hello@, or create an access link (valid 7 days).",
    "The contact sets a password and confirms a code.",
    "They add their name and photo and accept the agreement.",
  ],
  internal: [
    "You create the invitation. Nothing is sent yet.",
    "You send it by email from hello@, or create an access link (valid 7 days).",
    "They set a password and add an authenticator app.",
    "They show in Team & Access once they finish.",
  ],
};

/**
 * The real steps of a one-form invite (live staff, existing staff, team member, existing client): fill in the details
 * and create the invitation, then send it by email or create an access link (InviteLinkResult).
 */
export const SEND_STEPS = ["Details", "Send invitation"];

/** Desktop card heading for a step, e.g. "Invite staff: Details". Never repeats the page title on its own. */
export function stepTitle(kind: InvitationKind, step: number): string {
  return `${PAGE[kind].title}: ${SEND_STEPS[step]}`;
}

/** Where the person came from, for the back link. */
function backLabel(kind: InvitationKind): string {
  const path = typeof window === "undefined" ? "" : window.location.pathname;
  if (path.startsWith("/admin/team-access")) return "Team & Access";
  if (path.startsWith("/admin/clients")) return "Clients & outlets";
  if (path.startsWith("/admin/staff")) return "Staff directory";
  return kind === "client" ? "Clients & outlets" : kind === "staff" ? "Staff directory" : "Team & Access";
}

export type InviteSummary = { name: string; detail: string; kind: "person" | "business" };

export function InviteFrame({
  kind,
  title,
  cardTitle,
  description,
  steps,
  step = 0,
  summary,
  onClose,
  busy = false,
  width,
  footer,
  onSubmit,
  children,
}: {
  kind: InvitationKind;
  /** The card's heading (the step's name). Phones show it as the sheet title. */
  title: string;
  /** Desktop only: the card heading when it should differ from the phone sheet title (e.g. "Invite staff: Details"). */
  cardTitle?: string;
  description?: ReactNode;
  /** Step names, when the form has steps. */
  steps?: string[];
  step?: number;
  /** Who / which business is being invited, once known (desktop side panel). */
  summary?: InviteSummary | null;
  onClose: () => void;
  busy?: boolean;
  /** Phone sheet width (kept from the old sheet). */
  width?: number;
  footer: ReactNode;
  /** When set, the form is a real <form>: Enter submits (used by the live staff form). */
  onSubmit?: () => void;
  children: ReactNode;
}) {
  const phone = useIsPhone();
  if (phone) {
    return (
      <SheetFrame title={title} description={description} onClose={onClose} busy={busy} width={width} footer={footer}>
        {children}
      </SheetFrame>
    );
  }
  return (
    <InvitePage kind={kind} title={cardTitle ?? title} description={description} steps={steps} step={step} summary={summary} onClose={onClose} busy={busy} footer={footer} onSubmit={onSubmit}>
      {children}
    </InvitePage>
  );
}

function InvitePage({ kind, title, description, steps, step = 0, summary, onClose, busy, footer, onSubmit, children }: {
  kind: InvitationKind; title: string; description?: ReactNode; steps?: string[]; step?: number; summary?: InviteSummary | null;
  onClose: () => void; busy: boolean; footer: ReactNode; onSubmit?: () => void; children: ReactNode;
}) {
  const isClient = useIsClient();
  const titleId = useId();
  const dialogRef = useDialogFocus<HTMLDivElement>(busy ? undefined : onClose);
  // The page starts at the top, like any page.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);
  // Hide the page underneath while the invite is open, so the invite sits in the normal flow and the layout
  // (and the sidebar) grows with it instead of the form spilling past the end of the page.
  useEffect(() => {
    const h = document.getElementById("applicant-view");
    if (!h) return;
    h.classList.add("ad-inv-open");
    return () => h.classList.remove("ad-inv-open");
  }, []);
  if (!isClient) return null;
  const host = document.getElementById("applicant-view") ?? document.body;
  const page = PAGE[kind];
  const card = (
    <>
      <h2 id={titleId} className="ap-serif ad-inv-h2">{title}</h2>
      {description ? <div className="ad-inv-desc">{description}</div> : null}
      <div className="ad-inv-fields">{children}</div>
      {footer ? <div className="ad-inv-foot">{footer}</div> : null}
    </>
  );
  return createPortal(
    <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} className="ad-inv-page outline-none">
      <button type="button" onClick={onClose} disabled={busy} className="ad-inv-back">
        <ChevronLeft className="size-4" aria-hidden="true" /> {backLabel(kind)}
      </button>
      <h1 className="ap-serif ad-inv-title">{page.title}</h1>
      <p className="ad-inv-lead">{page.lead}</p>

      {steps && steps.length > 1 ? (
        <ol className="ad-inv-steps" aria-label={`Step ${step + 1} of ${steps.length}`}>
          {steps.map((s, i) => (
            <li key={s} data-state={i < step ? "done" : i === step ? "on" : undefined} aria-current={i === step ? "step" : undefined}>
              <span className="ad-inv-num">{i < step ? <Check className="size-3.5" aria-hidden="true" /> : i + 1}</span>
              <span className="ad-inv-step">{s}</span>
            </li>
          ))}
        </ol>
      ) : null}

      <div className="ad-inv-grid">
        {onSubmit ? (
          <form className="ad-inv-card" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>{card}</form>
        ) : (
          <section className="ad-inv-card">{card}</section>
        )}
        <aside className="ad-inv-side" aria-label="About this invitation">
          {summary ? (
            <div className="ad-inv-who">
              {summary.kind === "person" ? (
                <AdminAvatar name={summary.name} size={56} />
              ) : (
                <span className="ad-inv-biz" aria-hidden="true"><Store className="size-6" /></span>
              )}
              <div className="min-w-0">
                <b className="block truncate">{summary.name}</b>
                <span className="block truncate">{summary.detail}</span>
              </div>
            </div>
          ) : null}
          {kind === "client" ? (
            <div className="ad-inv-box">
              <h3>Set by Beeliv · client can&apos;t change</h3>
              <ul className="ad-inv-list" data-tone="lock">
                {["Business name and type", "Outlets and addresses", "Which outlets the contact can see"].map((t) => (
                  <li key={t}><LockKeyhole className="size-3.5" aria-hidden="true" />{t}</li>
                ))}
              </ul>
              <h3 className="mt-4">The client sets</h3>
              <ul className="ad-inv-list" data-tone="ok">
                {["Their name, photo and phone", "Password and sign-in code", "Accepting the agreement"].map((t) => (
                  <li key={t}><Check className="size-3.5" aria-hidden="true" />{t}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="ad-inv-next">
            <h3>What happens next</h3>
            <ol>
              {NEXT[kind].map((t, i) => (
                <li key={t}><b>{i + 1}</b><span>{t}</span></li>
              ))}
            </ol>
          </div>
        </aside>
      </div>
    </div>,
    host,
  );
}
