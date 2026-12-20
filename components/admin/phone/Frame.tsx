"use client";

/**
 * Stage 3 phone frame (lead 2026-12-20): top bar and bottom bar copied 1:1 from the approved prototype (design sheet,
 * PA_* screens). No piece of the older phone frame is used. Three top bars:
 *   Home  - photo, "Good morning," + serif first name, bell
 *   tab   - big serif page title, search, bell (Inbox, Jobs, Applicants...)
 *   other - back, centred 17px title, empty 40px slot (keeps the title centred)
 * Bottom bar: plain white bar, five items, tinted pill behind the active icon, raised round Add button in the middle.
 */
import Link from "next/link";
import type { ReactNode } from "react";

const RB = "flex size-10 flex-none items-center justify-center rounded-full bg-white text-[#1f1a20] shadow-[0_1px_2px_rgba(28,18,40,.06),0_6px_14px_-6px_rgba(28,18,40,.18)]";
const SERIF = { fontFamily: "var(--font-phone-serif), Georgia, serif" } as const;
const svg = (d: ReactNode, size = 18, sw = 2) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
export const PhoneIcons = {
  bell: svg(<><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20a2 2 0 0 0 4 0" /></>),
  back: svg(<path d="M15 6l-6 6 6 6" />, 20),
  home: svg(<path d="M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />, 22),
  inbox: svg(<><path d="M4 6h16v12H4z" /><path d="M4 7l8 6 8-6" /></>, 22),
  plus: svg(<path d="M12 5v14M5 12h14" />, 22, 2.2),
  jobs: svg(<><rect x="4" y="7" width="16" height="12" rx="2" /><path d="M9 7V5h6v2" /></>, 22),
  more: svg(<path d="M5 7h14M5 12h14M5 17h14" />, 22),
};

function Bell({ href, unread }: { href: string; unread: number }) {
  return (
    <Link href={href} className={`${RB} relative`} aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
      {PhoneIcons.bell}
      {unread > 0 ? <span className="absolute top-[9px] right-[10px] size-2 rounded-full ring-2 ring-white" style={{ background: "var(--admin-primary)" }} aria-hidden="true" /> : null}
    </Link>
  );
}

export function PhoneTopbar({ kind, title, firstName, avatar, accountHref, notificationsHref, unread, search, onBack }: {
  kind: "home" | "tab" | "detail";
  title: string;
  firstName: string;
  avatar: ReactNode;
  accountHref: string;
  notificationsHref: string;
  unread: number;
  search: ReactNode;
  onBack: () => void;
}) {
  const greet = (() => { const h = new Date().getHours(); return h < 12 ? "Good morning," : h < 17 ? "Good afternoon," : "Good evening,"; })();
  return (
    <header className="sticky top-0 z-40 flex items-center gap-2.5 bg-[#f8f7fa] px-4 pt-[calc(12px+env(safe-area-inset-top,0px))] pb-2.5 text-[#1f1a20] min-[768px]:hidden" style={{ fontFamily: "var(--font-phone-sans), system-ui, sans-serif" }}>
      {kind === "home" ? (
        <>
          <Link href={accountHref} aria-label="Your account" className="flex-none">{avatar}</Link>
          <div className="min-w-0 flex-1 pl-0.5">
            <span className="block text-[13.5px] text-[#625a64]">{greet}</span>
            <span className="block truncate text-[25px] leading-[1.15] font-semibold" style={SERIF}>{firstName || "Welcome"}</span>
          </div>
          <Bell href={notificationsHref} unread={unread} />
        </>
      ) : kind === "tab" ? (
        <>
          <span className="min-w-0 flex-1 truncate text-[26px] leading-[1.15] font-semibold tracking-[-.01em]" style={SERIF}>{title}</span>
          {search}
          <Bell href={notificationsHref} unread={unread} />
        </>
      ) : (
        <>
          <button type="button" onClick={onBack} aria-label="Back" className={RB}>{PhoneIcons.back}</button>
          <span className="min-w-0 flex-1 truncate text-center text-[17px] font-bold">{title}</span>
          <span className="size-10 flex-none" aria-hidden="true" />
        </>
      )}
    </header>
  );
}
export const PHONE_ROUND_BUTTON = RB;

export function PhoneNav({ items, onAdd }: { items: { key: string; label: string; icon: ReactNode; href?: string; onClick?: () => void; active: boolean }[]; onAdd: () => void }) {
  const cell = (i: (typeof items)[number]) => {
    const inner = (
      <>
        {i.active ? <span className="absolute -top-[6px] left-1/2 h-[30px] w-11 -translate-x-1/2 rounded-[15px]" style={{ background: "var(--admin-tint)" }} aria-hidden="true" /> : null}
        <span className="relative">{i.icon}</span>
        <span className="relative">{i.label}</span>
      </>
    );
    const cls = "relative flex flex-col items-center gap-[3px] text-[11px] font-semibold";
    const style = { color: i.active ? "var(--admin-primary)" : "#625a64" };
    return i.href ? <Link key={i.key} href={i.href} className={cls} style={style} aria-current={i.active ? "page" : undefined}>{inner}</Link> : <button key={i.key} type="button" onClick={i.onClick} className={cls} style={style} aria-pressed={i.active}>{inner}</button>;
  };
  const [a, b, c, d] = items;
  return (
    <nav aria-label="Admin navigation" className="fixed inset-x-0 bottom-0 z-40 grid h-[calc(84px+env(safe-area-inset-bottom,0px))] grid-cols-5 items-end border-t border-[rgba(28,18,40,.06)] bg-white/[.86] px-1 pb-[calc(22px+env(safe-area-inset-bottom,0px))] backdrop-blur-[14px] min-[768px]:hidden" style={{ fontFamily: "var(--font-phone-sans), system-ui, sans-serif" }}>
      {cell(a)}
      {cell(b)}
      <button type="button" onClick={onAdd} aria-haspopup="dialog" aria-label="Add" className="relative flex flex-col items-center gap-[3px] text-[11px] font-semibold text-[#625a64]">
        <span className="absolute -top-[30px] left-1/2 flex size-[52px] -translate-x-1/2 items-center justify-center rounded-full text-white shadow-[0_8px_20px_rgba(30,10,20,.25)]" style={{ background: "var(--admin-primary)" }}>{PhoneIcons.plus}</span>
        <span className="h-[22px]" aria-hidden="true" />
        Add
      </button>
      {cell(c)}
      {cell(d)}
    </nav>
  );
}
