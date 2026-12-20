"use client";

/**
 * Phone-only Admin detail design (approved mid-ground, docs/design-references/admin-midground-2026-10-26.html,
 * third phone). Every piece renders below 768px only (or folds only there), so desktop is untouched.
 * Colours and shapes live in app/admin/admin.css (.pd-*), so light mode matches the spec exactly and dark mode uses tokens.
 *
 *   <PhoneDetailHead>   design sheet record head (PA_Interview): one card with the photo (or silhouette) / icon tile,
 *                       name, ONE status pill and one muted line, then up to TWO outline actions. The phone top bar
 *                       carries the single back button and the "..." menu.
 *   <PhoneFacts>        a short counted section: label on the left, value on the right.
 *   <PhoneMore>         wraps the rest of the page behind ONE tappable row (closed on phones, always open on desktop).
 *   <PhoneStickyAction> the single most important next action, a floating plum pill at the bottom.
 *
 */
import Link from "next/link";
import { useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "@/components/applicant/icons";
import { AdminAvatar } from "@/components/admin/AdminAvatar";

/** The record's picture: a person (photo, or the silhouette when none) or an icon tile for things (jobs, clients, payroll). */
export type DetailVisual =
  | { kind: "person"; name: string; photoUrl?: string | null; personId?: string | null; staffReference?: string | null; placementId?: string | null }
  | { kind: "icon"; icon: ReactNode };

export function initialsOf(name: string): string {
  const parts = name.replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : parts[0]?.[1] ?? "")).toUpperCase();
}

/** Round white 40px control for the top bar "..." menu (same as the sheet's round button, components/admin/phone/Frame.tsx). */
export const COVER_ROUND = "flex size-10 flex-none items-center justify-center rounded-full bg-white text-[#1f1a20] shadow-[0_1px_2px_rgba(28,18,40,.06),0_6px_14px_-6px_rgba(28,18,40,.18)] active:scale-95 [html[data-admin-theme=dark]_&]:bg-(--ap-surface) [html[data-admin-theme=dark]_&]:text-(--ap-ink)";

/** Class for the one sticky primary button / link. */
export const PD_CTA = "pd-cta";

/** The ONE status pill: mint (ok), sand (waiting) or rose (bad). */
export function PhonePill({ tone, children }: { tone: "ok" | "wt" | "bad"; children: ReactNode }) {
  return (
    <span className="pd-pill" data-tone={tone}>
      {children}
    </span>
  );
}

/** Maps the Admin chip tones (ok / warn / info / mute / bad) onto the three spec pill colours. */
export const pillTone = (t: string): "ok" | "wt" | "bad" => (t === "ok" ? "ok" : t === "bad" ? "bad" : "wt");

/** Where the record's "..." menu goes: the right-hand slot of the phone top bar (components/admin/phone/Frame.tsx). */
export const TOPBAR_MENU_SLOT = "pa-topbar-menu";

export function PhoneDetailHead({
  visual,
  title,
  status,
  line,
  actions,
  menu,
}: {
  /** Kept for callers; the phone top bar now carries the one back button. */
  backHref?: string;
  backLabel?: string;
  visual: DetailVisual;
  title: string;
  /** ONE status pill (<PhonePill>). */
  status?: ReactNode;
  /** ONE muted line. */
  line?: ReactNode;
  /** The page's two most important actions (outline buttons). Use <PhoneAction>. */
  actions?: ReactNode;
  /** Optional "..." control, shown at the right of the phone top bar (design sheet PA_Interview). */
  menu?: ReactNode;
}) {
  const slot = useSyncExternalStore(noop, () => document.getElementById(TOPBAR_MENU_SLOT), () => null);
  return (
    <div className="pd-head mb-3 min-[768px]:hidden">
      {menu && slot ? createPortal(menu, slot) : null}
      <div className="flex items-center gap-3 rounded-[20px] bg-(--ap-surface) p-3.5 shadow-[0_1px_2px_rgba(28,18,40,.05)]">
        {visual.kind === "person" ? (
          <AdminAvatar name={visual.name} photoUrl={visual.photoUrl} personId={visual.personId} staffReference={visual.staffReference} placementId={visual.placementId} size={52} viewable />
        ) : (
          <span aria-hidden="true" className="flex size-[52px] flex-none items-center justify-center rounded-2xl bg-(--admin-tint) text-(--admin-deep) [&_svg]:size-6">
            {visual.icon}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <h1 className="text-[17px] leading-tight font-bold break-words text-(--ap-ink)" style={{ fontFamily: "var(--font-phone-sans), system-ui, sans-serif" }}>{title}</h1>
          {line ? <p className="mt-0.5 text-[13px] leading-snug break-words text-(--ap-muted)">{line}</p> : null}
          {/* Under the name, so a long status never squeezes the name on a narrow phone. */}
          {status ? <div className="mt-2 flex">{status}</div> : null}
        </span>
      </div>
      {actions ? <div className="mt-3 grid grid-cols-2 gap-2.5 [&>*:only-child]:col-span-2">{actions}</div> : null}
    </div>
  );
}

const noop = () => () => {};

/** One outline action for the panel: a link (tel:, mailto:, route) or a button. */
export function PhoneAction({ icon, label, href, onClick, disabled }: { icon?: ReactNode; label: string; href?: string; onClick?: () => void; disabled?: boolean }) {
  const cls = "pd-act";
  const inner = (
    <>
      {icon}
      {label}
    </>
  );
  if (href) {
    return href.startsWith("/") ? (
      <Link href={href} className={cls}>
        {inner}
      </Link>
    ) : (
      <a href={href} className={cls}>
        {inner}
      </a>
    );
  }
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={cls}>
      {inner}
    </button>
  );
}

/** Counted label / value section: "Application (4)". Rows with no value are skipped. Phones only. Continues the white panel. */
export function PhoneFacts({ title, rows }: { title: string; rows: { label: string; value: ReactNode }[] }) {
  const shown = rows.filter((r) => r.value !== null && r.value !== undefined && r.value !== "");
  if (shown.length === 0) return null;
  return (
    <section aria-label={title} className="-mx-[18px] mb-3 bg-(--ap-surface) px-[18px] pt-3 pb-3 min-[768px]:hidden max-[380px]:-mx-3.5 max-[380px]:px-3.5">
      <h2 className="mb-1 flex items-baseline gap-1.5 text-[17px] leading-tight font-extrabold text-(--ap-ink)">
        {title} <small className="text-[13px] font-bold text-(--ap-muted)">({shown.length})</small>
      </h2>
      <dl className="m-0">
        {shown.map((r) => (
          <div key={r.label} className="flex items-start justify-between gap-4 border-t border-(--ap-line-2) py-[13px] text-[14.5px] first:border-t-0">
            <dt className="shrink-0 text-(--ap-muted)">{r.label}</dt>
            <dd className="m-0 min-w-0 text-right font-bold break-words text-(--ap-ink)">{r.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * The rest of a record behind ONE tappable row. Closed on phones, always open from 768px up (the
 * desktop layout is unchanged). Tapping the row opens everything below it.
 */
export function PhoneMore({ title = "More details", children }: { title?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="mb-3 flex min-h-14 w-full items-center gap-2 rounded-3xl bg-(--ap-surface) px-4 text-left text-[15px] font-extrabold text-(--ap-ink) shadow-[0_8px_24px_rgba(60,30,80,0.07)] min-[768px]:hidden"
      >
        <span className="min-w-0 flex-1">{title}</span>
        <ChevronDown className={`size-[18px] shrink-0 text-(--ap-muted) transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      <div id={id} className={open ? "" : "max-[767px]:hidden"}>
        {children}
      </div>
    </div>
  );
}

/** The ONE primary action: a floating plum pill at the bottom on phones. Put a <button className={PD_CTA}> or <Link className={PD_CTA}> inside. */
export function PhoneStickyAction({ children }: { children: ReactNode }) {
  return <div className="fixed inset-x-4 bottom-[calc(14px+env(safe-area-inset-bottom,0px))] z-40 flex min-[768px]:hidden">{children}</div>;
}

/** Puts a page's "..." control in the right-hand slot of the phone top bar (design sheet record pages). */
export function TopbarMenu({ children }: { children: ReactNode }) {
  const slot = useSyncExternalStore(noop, () => document.getElementById(TOPBAR_MENU_SLOT), () => null);
  return slot ? createPortal(children, slot) : null;
}
