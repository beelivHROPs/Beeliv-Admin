"use client";

/**
 * Stage 3 phone More page, translated from the design sheet (project/PA_More.dc.html):
 *   plum profile card (photo, name, role · Beeliv, chevron -> account), then one card per group under a small uppercase
 *   heading; each row = 34px coloured icon tile, label, chevron. Tile colours are the sheet's, per group. Sign out = a
 *   red centred card at the end. The groups/rows are the shell's role-filtered menu (never more than the role may open).
 * Sheet-silent additions (desktop parity): count badges, Dark mode switch in Setup, the localhost prototype switch.
 */
import Link from "next/link";
import { createContext, createElement, useContext, type ComponentType, type ReactNode } from "react";
import { BarChart3, BookOpen, Building2, Wallet, Briefcase, CalendarDays, Check, ChevronRight, ClipboardList, FileText, LogOut, Mail, Megaphone, Settings, ShieldCheck, User, Users } from "lucide-react";
import "./pa.css";

type RowIcon = ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
export type MoreRow = { href: string; label: string; icon?: RowIcon; count?: number };
export type MoreGroup = { heading: string; rows: MoreRow[] };
export type MoreData = { name: string; role: string; avatar: ReactNode; groups: MoreGroup[]; onSignOut: () => void; extraSetup?: ReactNode; footer?: ReactNode; canOpen?: (href: string) => boolean };

/** The shell fills this; app/admin/(business)/more renders it. */
export const PhoneMoreContext = createContext<MoreData | null>(null);

const TILE: Record<string, [string, string]> = {
  People: ["#fcf1f5", "#8b2252"],
  Recruitment: ["#ebe6f7", "#4f3aa8"],
  Clients: ["#f5ecd8", "#7a5d1e"],
  Operations: ["#dcf1e4", "#1d6b3f"],
  Workforce: ["#dcf1e4", "#1d6b3f"],
  Content: ["#e0edf7", "#1f5f8b"],
  Insights: ["#e0edf7", "#1f5f8b"],
  "Content & insights": ["#e0edf7", "#1f5f8b"],
  Setup: ["#efecf1", "#4a434c"],
};
const tileOf = (h: string) => TILE[h] ?? TILE.Setup;

/** Icon for rows that come without one (menu children), by label. */
function iconFor(label: string): RowIcon {
  const l = label.toLowerCase();
  if (/payroll/.test(l)) return Wallet;
  if (/client request/.test(l)) return ClipboardList;
  if (/outlet/.test(l)) return Building2;
  if (/interview|calendar|schedul/.test(l)) return CalendarDays;
  if (/offer|inbox|message/.test(l)) return Mail;
  if (/review/.test(l)) return Check;
  if (/document|test|form|sop/.test(l)) return FileText;
  if (/directory|staff$/.test(l)) return User;
  if (/report/.test(l)) return BarChart3;
  if (/announce/.test(l)) return Megaphone;
  if (/team|access|documentation/.test(l)) return ShieldCheck;
  if (/setting/.test(l)) return Settings;
  if (/list|rule/.test(l)) return ClipboardList;
  if (/job|assign/.test(l)) return Briefcase;
  if (/training/.test(l)) return BookOpen;
  return Users;
}

function Row({ row, tile }: { row: MoreRow; tile: [string, string] }) {
  // createElement (not <Icon/>) so no component is "created during render" (react-hooks lint).
  const icon = createElement(row.icon ?? iconFor(row.label), { className: "size-[18px]", "aria-hidden": "true" });
  return (
    <Link href={row.href} className="pa-more-row">
      <span className="pa-more-tile" style={{ background: tile[0], color: tile[1] }}>{icon}</span>
      <span className="flex-1">{row.label}</span>
      {row.count ? <span className="pa-more-count">{row.count}</span> : null}
      <ChevronRight className="size-4 text-[#a39ba6]" aria-hidden="true" />
    </Link>
  );
}

export function PhoneMorePage() {
  const d = useContext(PhoneMoreContext);
  if (!d) return null;
  return (
    <div className="pa pa-body" style={{ gap: 18, overflowX: "clip", maxWidth: "100%" }}>
      <Link href="/admin/settings" className="pa-more-me">
        <span aria-hidden="true" className="pa-more-ring" />
        <span className="relative flex-none">{d.avatar}</span>
        <span className="relative min-w-0 flex-1"><b className="block truncate text-[17px]">{d.name}</b><span className="text-[13.5px] opacity-85">{d.role} · Beeliv</span></span>
        <ChevronRight className="relative size-5" aria-hidden="true" />
      </Link>
      {d.groups.filter((g) => g.rows.length).map((g, gi, all) => (
        <section key={g.heading}>
          <h2 className="pa-more-h">{g.heading}</h2>
          <div className="pa-card overflow-hidden">
            {g.rows.map((r) => <Row key={r.href} row={r} tile={tileOf(g.heading)} />)}
            {gi === all.length - 1 ? d.extraSetup : null}
          </div>
        </section>
      ))}
      <button type="button" onClick={d.onSignOut} className="pa-card pa-more-out"><LogOut className="size-[18px]" aria-hidden="true" />Sign out</button>
      {d.footer ? <div className="flex min-w-0 max-w-full flex-wrap gap-2 [&_*]:max-w-full [&>*]:min-w-0 [&>*]:flex-wrap">{d.footer}</div> : null}
    </div>
  );
}
