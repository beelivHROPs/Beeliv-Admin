"use client";

/**
 * Stage 3 phone kit (lead 2026-12-20): the building blocks of the approved phone prototype (design sheet, PA_* screens),
 * copied 1:1 in size, radius, type and spacing. Nothing from the older phone design is used here. Brand colour always
 * comes from the theme token --admin-primary, so HR shows wine and Ops shows deep teal.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";

export const P = {
  ink: "#1f1a20",
  ink2: "#4a434c",
  muted: "#625a64",
  line: "#f3f0f5",
  track: "#f2eff4",
  sand: "#f4efe3",
};
const SHADOW = "0 1px 2px rgba(28,18,40,.05),0 12px 26px -14px rgba(28,18,40,.20)";
const Chev = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
);

/** Page body: 16px gaps, same as the prototype .body. */
export function PhonePage({ children, label }: { children: ReactNode; label: string }) {
  return <div aria-label={label} className="flex flex-col gap-4 pb-10 min-[768px]:hidden" style={{ color: P.ink }}>{children}</div>;
}

export function ScopeChip({ children }: { children: ReactNode }) {
  return <span className="-mt-1 inline-flex self-start rounded-[14px] px-3 py-1 text-[13px] font-semibold" style={{ background: "var(--admin-tint)", color: P.ink2 }}>{children}</span>;
}

/** The one dark "needs you" card. */
export function Hero({ eyebrow, title, text, action }: { eyebrow: string; title: string; text: string; action?: { href: string; label: string } }) {
  return (
    <section aria-label={eyebrow} className="rounded-[22px] p-[18px] text-white" style={{ background: "var(--admin-primary)" }}>
      <div className="text-[12px] font-bold tracking-[.06em] uppercase opacity-85">{eyebrow}</div>
      <div className="mt-1.5 text-[20px] leading-[1.25] font-bold">{title}</div>
      <p className="mt-1 text-[14px] opacity-85">{text}</p>
      {action ? <Link href={action.href} className="mt-3.5 inline-flex h-11 items-center rounded-[22px] bg-white px-5 text-[14px] font-bold" style={{ color: "var(--admin-primary)" }}>{action.label}</Link> : null}
    </section>
  );
}

export function Card({ children, className = "", style }: { children: ReactNode; className?: string; style?: React.CSSProperties }) {
  return <div className={`rounded-[20px] bg-white ${className}`} style={{ boxShadow: SHADOW, ...style }}>{children}</div>;
}

/** Single tappable card row with an "Open" pill (prototype second-need row). */
export function ActionRow({ href, title, sub, pill = "Open" }: { href: string; title: string; sub: string; pill?: string }) {
  return (
    <Link href={href} className="flex min-h-14 items-center gap-3 rounded-[20px] bg-white px-3.5 py-2" style={{ boxShadow: SHADOW, color: P.ink }}>
      <span className="min-w-0 flex-1"><span className="block truncate text-[14.5px] font-semibold">{title}</span><span className="block truncate text-[13px]" style={{ color: P.muted }}>{sub}</span></span>
      <span className="inline-flex h-8 items-center rounded-2xl px-3 text-[13px] font-bold" style={{ background: "var(--admin-tint)", color: "var(--admin-primary)" }}>{pill}</span>
    </Link>
  );
}

/** Big-number pastel tile (two per row). */
export function Tile({ href, value, label, bg }: { href: string; value: string; label: string; bg: string }) {
  return (
    <Link href={href} className="flex min-h-[104px] flex-col justify-end rounded-[22px] p-3.5" style={{ background: bg, color: P.ink }}>
      <b className="text-[30px] leading-none tabular-nums">{value}</b>
      <span className="mt-1.5 flex justify-between text-[13.5px] font-semibold" style={{ color: P.ink2 }}>{label}<Chev /></span>
    </Link>
  );
}

/** Section title row: 16px bold title, optional link on the right. */
export function Section({ title, link, children }: { title: string; link?: { href: string; label: string }; children: ReactNode }) {
  return (
    <section>
      <div className="mb-1 flex items-center justify-between">
        <h2 className="m-0 text-[16px] font-bold">{title}</h2>
        {link ? <Link href={link.href} className="flex min-h-11 items-center text-[13.5px] font-bold" style={{ color: "var(--admin-primary)" }}>{link.label}</Link> : null}
      </div>
      {children}
    </section>
  );
}

export type Tone = "ok" | "wn" | "ro" | "in" | "mu";
const TONES: Record<Tone, [string, string, string]> = {
  ok: ["#075c2b", "#bdf2cf", "#16a34a"],
  wn: ["#5c3d00", "#ffe07a", "#d97706"],
  ro: ["#8a0f1e", "#ffc9cf", "#e11d48"],
  in: ["var(--admin-primary)", "var(--admin-tint)", "var(--admin-primary)"],
  mu: ["#3f3a48", "#e4e0ea", "#8a8494"],
};
export function Chip({ tone, children }: { tone: Tone; children: ReactNode }) {
  const [c, bg, dot] = TONES[tone];
  return <span className="inline-flex h-6 flex-none items-center gap-1.5 rounded-xl pr-[9px] pl-2 text-[12px] font-bold whitespace-nowrap" style={{ color: c, background: bg }}><span className="size-[7px] rounded" style={{ background: dot }} aria-hidden="true" />{children}</span>;
}

/** Person or item row inside a Card: 40px photo, name, one sub line, chip. */
export function Row({ href, name, sub, chip, person, first }: { href: string; name: string; sub: string; chip?: ReactNode; person?: { name: string; id?: string | null; photoUrl?: string | null }; first?: boolean }) {
  return (
    <Link href={href} className="flex min-h-14 items-center gap-3 px-3.5 py-2" style={{ borderTop: first ? 0 : `1px solid ${P.line}`, color: P.ink }}>
      {person ? <AdminAvatar name={person.name} personId={person.id ?? undefined} photoUrl={person.photoUrl ?? undefined} size={40} /> : null}
      <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-bold">{name}</span><span className="block truncate text-[13px]" style={{ color: P.muted }}>{sub}</span></span>
      {chip}
    </Link>
  );
}

/** Card with a single quiet line when a list is empty (keeps the card shape of the prototype). */
export function EmptyRow({ text }: { text: string }) {
  return <p className="m-0 flex min-h-14 items-center px-3.5 text-[14px]" style={{ color: P.muted }}>{text}</p>;
}

/** Four small number boxes in a row (Ops "in numbers", attendance today, pipeline). */
export function Strip({ items }: { items: { href: string; value: string; label: string }[] }) {
  return (
    <div className="flex gap-2">
      {items.map((i) => (
        <Link key={i.label} href={i.href} className="min-w-0 flex-1 rounded-2xl px-1.5 py-3 text-center" style={{ background: "var(--admin-tint)", color: P.ink }}>
          <b className="block text-[21px] tabular-nums" style={{ color: "var(--admin-primary)" }}>{i.value}</b>
          <span className="mt-0.5 block truncate text-[12px] font-semibold" style={{ color: P.ink2 }}>{i.label}</span>
        </Link>
      ))}
    </div>
  );
}

/** Horizontal bars (applicants by department, staff by client). */
export function HBars({ items }: { items: { label: string; value: number }[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <Card className="flex flex-col gap-3 px-4 py-3.5">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-2.5 text-[14px]">
          <span className="w-[100px] flex-none truncate font-semibold" style={{ color: P.ink2 }}>{i.label}</span>
          <span className="h-2.5 flex-1 rounded-[5px]" style={{ background: P.track }}><span className="block h-2.5 rounded-[5px]" style={{ width: `${Math.round((i.value / max) * 100)}%`, background: "var(--admin-primary)" }} /></span>
          <b className="w-6 text-right tabular-nums">{i.value}</b>
        </span>
      ))}
    </Card>
  );
}

/** Weekly stacked attendance bars with the four-colour legend. */
export const ATT = { present: "#1d6b3f", late: "#c9a24a", absent: "#b4233c", leave: "#4f3aa8" };
export function StackBars({ days }: { days: { label: string; present: number; late: number; absent: number; onLeave: number }[] }) {
  const max = Math.max(1, ...days.map((d) => d.present + d.late + d.absent + d.onLeave));
  const h = (n: number) => Math.round((n / max) * 114);
  return (
    <Card className="px-4 py-3.5">
      <div className="flex h-[130px] items-end gap-2" role="img" aria-label={days.map((d) => `${d.label}: ${d.present} present, ${d.late} late, ${d.absent} absent, ${d.onLeave} on leave`).join("; ")}>
        {days.map((d, i) => (
          <span key={`${d.label}-${i}`} className="flex flex-1 flex-col items-center justify-end gap-1.5">
            <span className="flex w-full max-w-6 flex-col-reverse overflow-hidden rounded-[7px]">
              {([["present", d.present], ["late", d.late], ["absent", d.absent], ["leave", d.onLeave]] as const).map(([k, n]) => n > 0 ? <span key={k} className="block" style={{ height: h(n), background: ATT[k] }} /> : null)}
            </span>
            <span className="text-[11.5px] font-semibold" style={{ color: "#7a727c" }}>{d.label.charAt(0)}</span>
          </span>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-3">
        {([["Present", ATT.present], ["Late", ATT.late], ["Absent", ATT.absent], ["On leave", ATT.leave]] as const).map(([l, c]) => (
          <span key={l} className="flex items-center gap-[5px] text-[12px] font-semibold" style={{ color: P.ink2 }}><span className="size-[9px] rounded-[3px]" style={{ background: c }} />{l}</span>
        ))}
      </div>
    </Card>
  );
}

/** Two white number cards side by side (Ops "Payroll and compliance"). */
export function NumberCard({ href, value, label }: { href: string; value: string; label: string }) {
  return (
    <Link href={href} className="block rounded-[20px] bg-white p-3.5" style={{ boxShadow: SHADOW, color: P.ink }}>
      <b className="block text-[24px] tabular-nums">{value}</b>
      <span className="text-[13px] font-semibold" style={{ color: P.ink2 }}>{label}</span>
    </Link>
  );
}
