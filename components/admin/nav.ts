/**
 * Admin navigation: flat grouped sidebar (lead 2026-12-08 board; earlier: docs/ADMIN-USER-FLOW.md). Data-driven like components/client/nav.ts.
 * Notifications live in the top utility bar, not the sidebar. "Team & Access" is
 * shown "as permitted" (spec 13.4): who sees it needs Beeliv confirmation.
 *
 * Hub items own whole route families through `also`, so the hub stays highlighted
 * while any of its older routes is open (every old route keeps working).
 */
import type { LucideIcon } from "@/components/applicant/icons";
import { Briefcase, Calendar, Clock3, FileCheck2, LayoutDashboard, Mail, ScrollText, Settings, ShieldCheck, UsersRound } from "@/components/applicant/icons";
import { Activity, BarChart3, ClipboardList, ShieldAlert, Store, Wallet } from "@/components/client/icons";
import { BookOpen } from "@/components/staff/icons";

/** Sidebar badge sources. approvals / hrCoverage only appear on the Operations menu. */
export type NavCountKey = "inbox" | "documentation" | "approvals" | "hrCoverage";
export type ShellNavCounts = Record<NavCountKey, number>;

/** One page inside a dropdown nav item (e.g. People > Staff directory). */
export type AdminNavChild = {
  href: string;
  label: string;
  /** Other route prefixes that belong to this child (it stays highlighted on them). */
  also?: string[];
  /** Hidden on a live deployment (useAuthLive()): the page has no real data yet. */
  liveHidden?: boolean;
  /** Key into NavCounts for a badge on this child (the closed dropdown row shows the sum). */
  countKey?: NavCountKey;
};

export type AdminNavItem = {
  /** The item's own route. For a dropdown item (with `children`) it is the hub/owner route used for highlighting and titles. */
  href: string;
  label: string;
  /** Short label for the phone bottom nav. */
  short?: string;
  icon: LucideIcon;
  /** Key into NavCounts for the sidebar badge. */
  countKey?: NavCountKey;
  /** Other route prefixes that belong to this item (it stays highlighted on them). */
  also?: string[];
  /** Plain sub-heading shown above this item inside the Administration group (starts a new section). */
  section?: string;
  /** Makes this item a dropdown in the sidebar: the row opens/closes and these pages are listed under it. */
  children?: AdminNavChild[];
  /** Desktop sidebar shows ONE plain link (no dropdown); `children` still feed the phone sheets. Lead 2026-12-08: Applicants,
   *  Talent pool and the hiring stages are reached from the People filter and the Hiring stage tabs, not the sidebar. */
  flat?: boolean;
};

export type AdminNavGroup = {
  /** Group heading in the sidebar; omitted for single top-level items. */
  label?: string;
  /** Plain, always-open heading (no collapse button). Used by the Operations sidebar. HR groups leave it off. */
  quiet?: boolean;
  /** Items that make up the phone "Administration" sheet. */
  admin?: boolean;
  items: AdminNavItem[];
};

/**
 * HR sidebar (lead 2026-12-08, approved "Admin system" board): flat, always-open groups, nothing cut off, no folding
 * Administration group. People and Jobs are single links; their old sub-pages are reached from the People filter
 * chips and the hiring stage tabs (components/admin/HiringTabs.tsx). Every old route still works.
 */
export const HR_NAV: AdminNavGroup[] = [
  {
    items: [
      { href: "/admin", label: "Home", icon: LayoutDashboard },
      { href: "/admin/inbox", label: "Inbox / Requests", short: "Inbox", icon: Mail, countKey: "inbox" },
      { href: "/admin/calendar", label: "Calendar", icon: Calendar },
    ],
  },
  {
    label: "People",
    quiet: true,
    items: [
      {
        href: "/admin/people",
        label: "People",
        icon: UsersRound,
        flat: true,
        also: ["/admin/staff", "/admin/recruitment/talent-pool"],
        children: [
          { href: "/admin/staff/directory", label: "Staff directory", also: ["/admin/staff"] },
          { href: "/admin/staff/documents", label: "Documents" },
          { href: "/admin/recruitment/applicants", label: "Applicants" },
          { href: "/admin/recruitment/applicants?stage=talent-pool", label: "Talent pool" },
          { href: "/admin/recruitment/tests", label: "Appraisals", also: ["/admin/recruitment/assessments"] },
        ],
      },
      { href: "/admin/staff/documents", label: "Documents", icon: FileCheck2 },
      { href: "/admin/recruitment/tests", label: "Appraisals", icon: ClipboardList, also: ["/admin/recruitment/assessments"] },
    ],
  },
  {
    label: "Hiring",
    quiet: true,
    items: [
      {
        href: "/admin/jobs",
        label: "Jobs",
        short: "Jobs",
        icon: Briefcase,
        countKey: "documentation",
        flat: true,
        also: ["/admin/recruitment"],
        children: [
          { href: "/admin/jobs", label: "Jobs", also: ["/admin/recruitment/vacancies", "/admin/recruitment/shortlisting"] },
          { href: "/admin/recruitment/interviews", label: "Interviews" },
          { href: "/admin/recruitment/client-review", label: "Client review" },
          { href: "/admin/recruitment/offers", label: "Offers" },
          { href: "/admin/recruitment/documentation", label: "Documentation", countKey: "documentation" },
          { href: "/admin/recruitment/applicants?stage=talent-pool", label: "Talent pool" },
        ],
      },
    ],
  },
  {
    label: "Clients",
    quiet: true,
    items: [
      { href: "/admin/clients", label: "Clients & outlets", icon: Store },
      // Lead 2026-11-28 (payroll preview board): Payroll belongs with Clients. Live only (docs/contracts/payroll.sql).
      { href: "/admin/clients/payroll", label: "Payroll", icon: Wallet },
    ],
  },
  {
    label: "Workforce",
    quiet: true,
    admin: true,
    items: [
      { href: "/admin/staff/assignments", label: "Assignments", icon: Briefcase, section: "Workforce" },
      { href: "/admin/workforce/attendance", label: "Attendance", icon: Clock3 },
      { href: "/admin/workforce/leave", label: "Leave", icon: Activity },
      { href: "/admin/workforce/scheduling", label: "Scheduling", icon: Calendar },
      { href: "/admin/workforce/warnings", label: "Warnings", icon: ShieldAlert },
    ],
  },
  {
    label: "More",
    quiet: true,
    admin: true,
    items: [
      { href: "/admin/sops-training", label: "SOPs & Training", icon: BookOpen, section: "Content" },
      { href: "/admin/reports", label: "Reports", icon: BarChart3, section: "Insights" },
      { href: "/admin/team-access", label: "Team & Access", icon: ShieldCheck, section: "Setup" },
      { href: "/admin/lists", label: "Lists & Rules", icon: Settings },
    ],
  },
];

export const HR_NAV_ITEMS: AdminNavItem[] = HR_NAV.flatMap((g) => g.items);

/** HR_NAV without the given destinations (hidden, never greyed). Prototype of the server role rules in lib/admin/role-access.ts. */
const withoutHrefs = (groups: AdminNavGroup[], hrefs: string[]): AdminNavGroup[] =>
  groups.map((g) => ({ ...g, items: g.items.filter((i) => !hrefs.includes(i.href)) })).filter((g) => g.items.length > 0);

/** Announcements is not on either HR menu in this prototype (project lead's list, 2026-10-13); its route stays open to HR. */
const NOT_ON_HR_MENUS = ["/admin/announcements"];
/** Assigned HR officer: everyday HR work within assigned clients. No Team & Access, no Lists & Rules (proposal, needs Beeliv confirmation). */
export const HR_OFFICER_NAV: AdminNavGroup[] = withoutHrefs(HR_NAV, [...NOT_ON_HR_MENUS, "/admin/team-access", "/admin/lists"]);
/** HR Manager: the officer menu plus Team & Access and Lists & Rules. */
export const HR_MANAGER_NAV: AdminNavGroup[] = withoutHrefs(HR_NAV, NOT_ON_HR_MENUS);

export type AdminNavRole = "hr_officer" | "hr_manager" | "operations";
export const navGroupsFor = (role: AdminNavRole): AdminNavGroup[] => (role === "operations" ? OPS_NAV : role === "hr_manager" ? HR_MANAGER_NAV : HR_OFFICER_NAV);
/** Items of the Administration dropdown (phone Admin sheet) for a role. Operations keeps the full HR list it always had. */
export const administrationItemsFor = (role: AdminNavRole): AdminNavItem[] =>
  (role === "hr_officer" ? HR_OFFICER_NAV : role === "hr_manager" ? HR_MANAGER_NAV : HR_NAV).filter((g) => g.admin).flatMap((g) => g.items);

/**
 * Operations navigation: ONE sidebar that never swaps (project lead 2026-11-29, ops-preview / ops-home-v2 boards).
 * "Command" (the Ops-only screens) on top, then the very same HR items (same objects, so the same pages, all clients),
 * then Setup. The old separate Ops "Clients & Outlets", "Staff Assignments" and "Reports" were merged into the HR ones;
 * their routes redirect (app/admin/(business)/ops/...). Which identity is shown is the dev switch in lib/admin/ops/identity.ts.
 */
const hrItem = (href: string): AdminNavItem => {
  const found = HR_NAV_ITEMS.find((i) => i.href === href);
  if (!found) throw new Error(`Missing HR nav item ${href}`);
  return { ...found, section: undefined };
};
/** Head of Operations only: the Beeliv account clients pay into (lives on the Payroll page). */
export const OPS_PAYMENT_ACCOUNT: AdminNavItem = { href: "/admin/clients/payroll#account", label: "Payment account", icon: Wallet };
/** The Ops-only "Command" screens (also the phone More sheet's Operations group). */
// Lead 2026-12-02: Announcements and Activity are off every menu (not needed now). Lists & Rules came back 2026-12-06 (live).
export const OPS_COMMAND_ITEMS: AdminNavItem[] = [
  { href: "/admin/ops", label: "Home", icon: LayoutDashboard },
  { href: "/admin/ops/approvals", label: "Approvals", icon: FileCheck2, countKey: "approvals" },
  { href: "/admin/ops/hr-coverage", label: "HR coverage", icon: UsersRound, countKey: "hrCoverage" },
  { href: "/admin/ops/activity", label: "Activity", icon: Activity },
];
export const OPS_NAV: AdminNavGroup[] = [
  { label: "Command", quiet: true, items: OPS_COMMAND_ITEMS },
  { label: "Work", quiet: true, items: ["/admin/inbox", "/admin/people", "/admin/staff/documents", "/admin/jobs", "/admin/clients", "/admin/clients/payroll", "/admin/calendar"].map(hrItem) },
  { label: "Workforce", quiet: true, items: ["/admin/staff/assignments", "/admin/workforce/attendance", "/admin/workforce/leave", "/admin/workforce/scheduling", "/admin/workforce/warnings"].map(hrItem) },
  { label: "Content", quiet: true, items: ["/admin/sops-training"].map(hrItem) },
  { label: "Insights", quiet: true, items: ["/admin/reports"].map(hrItem) },
  // Payment account lives on the Payroll page (lead 2026-12-06: no separate menu item).
  { label: "Setup", quiet: true, items: [hrItem("/admin/team-access"), hrItem("/admin/lists")] },
];
export const OPS_NAV_ITEMS: AdminNavItem[] = OPS_NAV.flatMap((g) => g.items);
const ALL_NAV_ITEMS: AdminNavItem[] = [...HR_NAV_ITEMS, ...OPS_NAV_ITEMS];

/** Items in the Administration group (the phone "Admin" sheet and the sidebar dropdown). */
export const ADMINISTRATION_ITEMS: AdminNavItem[] = HR_NAV.filter((g) => g.admin).flatMap((g) => g.items);

/** Destinations outside the sidebar list (top bar). */
export const ADMIN_NOTIFICATIONS: AdminNavItem = { href: "/admin/notifications", label: "Notifications", icon: ScrollText };

const under = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

/** The one nav item that owns this path: the longest matching href / `also` prefix wins. */
export function activeNavItem(pathname: string): AdminNavItem | null {
  if (pathname === "/admin") return HR_NAV_ITEMS[0];
  let best: AdminNavItem | null = null;
  let bestLen = -1;
  for (const item of ALL_NAV_ITEMS) {
    if (item.href === "/admin") continue;
    for (const p of [item.href, ...(item.also ?? [])]) {
      if (under(pathname, p) && p.length > bestLen) {
        best = item;
        bestLen = p.length;
      }
    }
  }
  return best;
}

/** The child of a dropdown item that owns this path (longest href / `also` prefix wins), or null. */
export function activeNavChild(pathname: string, item: AdminNavItem): AdminNavChild | null {
  let best: AdminNavChild | null = null;
  let bestLen = -1;
  for (const child of item.children ?? []) {
    for (const p of [child.href, ...(child.also ?? [])]) {
      if (under(pathname, p) && p.length > bestLen) {
        best = child;
        bestLen = p.length;
      }
    }
  }
  return best;
}

/** A dropdown item's children that are shown: live deployments drop `liveHidden` pages. */
export const visibleNavChildren = (item: AdminNavItem, live: boolean): AdminNavChild[] => (item.children ?? []).filter((c) => !(live && c.liveHidden));

export function isNavActive(pathname: string, href: string): boolean {
  if (href === ADMIN_NOTIFICATIONS.href) return under(pathname, href);
  return activeNavItem(pathname)?.href === href;
}

/** Phone bottom nav, in order (the centre slot is the Quick add button). "Admin" opens from the top bar. */
export const MOBILE_PRIMARY_HREFS = ["/admin", "/admin/inbox", "/admin/jobs"] as const;

/** Role identity class (app/admin/admin.css). HR is built first; the Operations identity swaps this to `admin-role-ops`. */
export const ADMIN_ROLE_CLASS = "admin-role-hr";
