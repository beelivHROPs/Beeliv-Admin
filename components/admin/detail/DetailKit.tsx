"use client";

/**
 * Shared pieces of the Admin DETAIL pattern (approved desktop boards, lead 2026-12-08):
 *   back link -> summary card (photo or tile, name, status, one line, actions) -> tabs -> step bar
 *   -> details on the left, "Needs you" / "Next step" and history on the right.
 * Desktop and tablet only (>= 768px). Phones keep their own PhoneDetail screens, so every piece
 * here is hidden below 768px. Presentation only: no data, no permission rules.
 * Styles: the "DETAIL PATTERN" block at the end of app/admin/admin.css (.dk-*).
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, Check, ChevronLeft, ChevronRight, type IconComponent } from "@/components/applicant/icons";

/* ---------- buttons ---------- */

/** The ONE primary action: plum pill with a round arrow (or other icon) at the end. */
export const DK_PRIMARY = "dk-btn";
/** Quiet outline pill (Message, Decline, Withdraw...). */
export const DK_GHOST = "dk-gb";

export function PrimaryInner({ label, icon: Icon = ArrowRight }: { label: ReactNode; icon?: IconComponent }) {
  return (
    <>
      <span>{label}</span>
      <span className="dk-btn-ar" aria-hidden="true">
        <Icon className="size-[17px]" />
      </span>
    </>
  );
}

/* ---------- top of the page ---------- */

export function DetailBack({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="dk-back max-[767px]:hidden">
      <ChevronLeft className="size-4" aria-hidden="true" /> {label}
    </Link>
  );
}

/** Square tinted tile for records that are not a person (client, request). */
export function DetailTile({ icon: Icon, tone = "wine" }: { icon: IconComponent; tone?: "wine" | "sand" }) {
  return (
    <span className="dk-tile" data-tone={tone} aria-hidden="true">
      <Icon className="size-7" />
    </span>
  );
}

/**
 * Summary card. `visual` is an AdminAvatar (people) or a DetailTile. `line` is the one grey line under
 * the name; `meta` an optional second row (email, phone, reference). `below` sits under the whole row.
 */
export function DetailHeader({ visual, title, status, line, meta, actions, below }: { visual: ReactNode; title: ReactNode; status?: ReactNode; line?: ReactNode; meta?: ReactNode; actions?: ReactNode; below?: ReactNode }) {
  return (
    <header className="dk-card dk-head max-[767px]:hidden">
      <div className="dk-head-row">
        <span className="shrink-0">{visual}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h1 className="ap-serif dk-title">{title}</h1>
            {status}
          </div>
          {line ? <p className="dk-line">{line}</p> : null}
          {meta ? <div className="dk-meta">{meta}</div> : null}
        </div>
        {actions ? <div className="dk-actions">{actions}</div> : null}
      </div>
      {below}
    </header>
  );
}

/** One item of the header's meta row: a small icon and text. */
export function MetaItem({ icon: Icon, children }: { icon?: IconComponent; children: ReactNode }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 break-all">
      {Icon ? <Icon className="size-[15px] shrink-0" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

/* ---------- tabs and steps ---------- */

/** Underlined tab row. Ids match the panels: `${idBase}-${key}` for a tab, `${idBase}-panel` for the panel. */
export function DetailTabs<K extends string>({ label, tabs, value, onChange, idBase, className = "" }: { label: string; tabs: readonly { key: K; label: string; count?: number | null }[]; value: K; onChange: (k: K) => void; idBase: string; className?: string }) {
  return (
    <div role="tablist" aria-label={label} className={`dk-tabs ${className}`}>
      {tabs.map((t) => {
        const on = t.key === value;
        return (
          <button key={t.key} type="button" role="tab" id={`${idBase}-${t.key}`} aria-selected={on} aria-controls={`${idBase}-panel`} onClick={() => onChange(t.key)} className="dk-tab">
            {t.label}
            {t.count ? <span className="dk-tab-n">{t.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/** Numbered step bar. `current` is the 0-based step reached; earlier steps are done. */
export function StepBar({ steps, current, label, note }: { steps: readonly string[]; current: number; label: string; note?: ReactNode }) {
  return (
    <section aria-label={label} className="dk-card dk-steps max-[767px]:hidden">
      <ol className="dk-steps-list" data-many={steps.length > 6 ? "" : undefined}>
        {steps.map((s, i) => {
          const state = i < current ? "done" : i === current ? "now" : "todo";
          return (
            <li key={s} className="dk-step" data-state={state} aria-current={state === "now" ? "step" : undefined}>
              <span className="dk-step-n" aria-hidden="true">
                {state === "done" ? <Check className="size-3.5" /> : i + 1}
              </span>
              <span className="dk-step-l">{s}</span>
              <span className="sr-only">{state === "done" ? " (done)" : state === "now" ? " (current step)" : ""}</span>
            </li>
          );
        })}
      </ol>
      {note ? <p className="dk-steps-note">{note}</p> : null}
    </section>
  );
}

/* ---------- left column ---------- */

export type DotTone = "ok" | "warn" | "bad" | "plum";

/** Small stat card: caps label, big value, then a dot line or a quiet caption. Clickable when given onClick or href. */
export function StatCard({ label, value, unit, note, tone, caption, onClick, href, aria }: { label: string; value: ReactNode; unit?: ReactNode; note?: ReactNode; tone?: DotTone; caption?: ReactNode; onClick?: () => void; href?: string; aria?: string }) {
  const inner = (
    <>
      <span className="dk-cap">{label}</span>
      <span className="dk-stat-v">
        <b>{value}</b>
        {unit ? <span className="dk-stat-u">{unit}</span> : null}
      </span>
      {caption ? <span className="dk-sub">{caption}</span> : null}
      {note ? (
        <span className="dk-dotline">
          <span className="dk-dot" data-tone={tone ?? "plum"} aria-hidden="true" />
          {note}
        </span>
      ) : null}
    </>
  );
  if (href) return <Link href={href} aria-label={aria} className="dk-card dk-stat dk-hover">{inner}</Link>;
  if (onClick) return <button type="button" onClick={onClick} aria-label={aria} className="dk-card dk-stat dk-hover text-left">{inner}</button>;
  return <section className="dk-card dk-stat">{inner}</section>;
}

/** White card with an h2 title and label / value rows. Empty values are left out. */
export function KvCard({ title, rows, children, right }: { title: ReactNode; rows: { label: string; value: ReactNode }[]; children?: ReactNode; right?: ReactNode }) {
  const shown = rows.filter((r) => r.value !== null && r.value !== undefined && r.value !== "");
  return (
    <section className="dk-card dk-pad">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <h2 className="dk-h2">{title}</h2>
        {right}
      </div>
      <dl className="m-0">
        {shown.map((r) => (
          <div key={r.label} className="dk-kv">
            <dt>{r.label}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </dl>
      {children}
    </section>
  );
}

/* ---------- right column ---------- */

/** Card with a title row and full-width rows (Needs you, History, Outlets...). */
export function RailCard({ title, action, children, label }: { title: ReactNode; action?: ReactNode; children: ReactNode; label?: string }) {
  return (
    <section className="dk-card dk-rail" aria-label={label}>
      <div className="dk-rail-hd">
        <h2 className="dk-h2">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** "All >" style link or button in a card title row. */
export function CardLink({ children, onClick, href }: { children: ReactNode; onClick?: () => void; href?: string }) {
  const inner = (
    <>
      {children} <ChevronRight className="size-4" aria-hidden="true" />
    </>
  );
  return href ? <Link href={href} className="dk-lk">{inner}</Link> : <button type="button" onClick={onClick} className="dk-lk">{inner}</button>;
}

/** One row of a rail card: optional icon tile, title, sub line, chevron when it opens something. */
export function RailRow({ icon: Icon, tone = "wine", visual, title, sub, end, onClick, href }: { icon?: IconComponent; tone?: "wine" | "sand" | "rose"; visual?: ReactNode; title: ReactNode; sub?: ReactNode; end?: ReactNode; onClick?: () => void; href?: string }) {
  const inner = (
    <>
      {visual ?? (Icon ? (
        <span className="dk-ic" data-tone={tone} aria-hidden="true">
          <Icon className="size-[17px]" />
        </span>
      ) : null)}
      <span className="min-w-0 flex-1">
        <span className="dk-nm">{title}</span>
        {sub ? <span className="dk-sub block">{sub}</span> : null}
      </span>
      {end}
      {onClick || href ? <ChevronRight className="size-[18px] shrink-0 text-(--ap-faint)" aria-hidden="true" /> : null}
    </>
  );
  if (href) return <Link href={href} className="dk-row dk-row-hover">{inner}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className="dk-row dk-row-hover w-full text-left">{inner}</button>;
  return <div className="dk-row">{inner}</div>;
}

/** Dotted history rows (newest first is the caller's job). */
export function Timeline({ items, empty }: { items: { id: string; title: ReactNode; sub?: ReactNode }[]; empty: string }) {
  if (items.length === 0) return <p className="dk-row dk-sub">{empty}</p>;
  return (
    <ol className="m-0 list-none p-0">
      {items.map((i) => (
        <li key={i.id} className="dk-row dk-row-tl">
          <span className="dk-dot mt-[7px]" data-tone="plum" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="dk-nm">{i.title}</span>
            {i.sub ? <span className="dk-sub block">{i.sub}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Pink "Next step" / "Your decision" card. Put the action button(s) in children. */
export function NextStep({ eyebrow = "Next step", title, body, children }: { eyebrow?: string; title: ReactNode; body?: ReactNode; children?: ReactNode }) {
  return (
    <section className="dk-next" aria-label={eyebrow}>
      <p className="dk-next-eb">{eyebrow}</p>
      <h2 className="dk-next-t">{title}</h2>
      {body ? <div className="dk-next-b">{body}</div> : null}
      {children ? <div className="dk-next-a">{children}</div> : null}
    </section>
  );
}

/** Two columns from 1100px: details left, rail (380px) right. Below that the rail stacks under the details. */
export function DetailGrid({ main, rail }: { main: ReactNode; rail: ReactNode }) {
  return (
    <div className="dk-grid">
      <div className="flex min-w-0 flex-col gap-[22px]">{main}</div>
      <div className="flex min-w-0 flex-col gap-[22px]">{rail}</div>
    </div>
  );
}
