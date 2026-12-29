"use client";

/**
 * Admin shell (HR identity first). Mirrors components/client/ClientShell.tsx:
 * same breakpoints, sidebar + sliding nav pill, top bars, bottom nav + swipeable
 * More sheet, confirm host. Differences: the HR navigation (Master Spec 13.4,
 * grouped), a collapsible desktop sidebar, no outlet switcher (HR scope is a
 * set of assigned clients / outlets, not a switcher in this slice) and the
 * phone top bar NAMES THE PAGE (page titles are hidden on phones).
 * Colours come from the `.admin-theme` + role tokens (app/admin/admin.css).
 *
 * This shell is presentation only. Real protection is server-side (Admin auth
 * -> role -> client / outlet scope -> RLS) and arrives with the backend.
 */
import { isAppAuthPath } from "@/lib/auth/portals";
import { HiringTabs } from "@/components/admin/HiringTabs";
import { OverviewSkeleton } from "@/components/admin/overview/states";
import { usePortalSignOut } from "@/lib/ui/use-portal-sign-out";
import { useAuthLive } from "@/lib/ui/auth-live";
import { SHOW_PROTOTYPE_CONTROLS } from "@/lib/prototype";
import { PhoneMoreContext, type MoreData } from "@/components/admin/phone/PhoneMorePage";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, Suspense, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { createPortal } from "react-dom";
import { setAdminDark, useAdminDark } from "@/lib/admin/theme";
import { Bell, Briefcase, CalendarCheck, ChevronDown, ChevronLeft, ChevronRight, LogOut, Moon, Plus, Settings, Sun, UserRound, X } from "@/components/applicant/icons";
import { applyDisplaySettings } from "@/lib/applicant/settings";
import { ConfirmHost } from "@/components/applicant/ConfirmDialog";
import { newsreader } from "@/components/applicant/fonts";
import { MotionRoot, SPRING, SwipeSheet, useIsClient } from "@/components/applicant/motion";
import { SelectMenu } from "@/components/applicant/SelectMenu";
import { PHONE_ROUND_BUTTON, PhoneIcons, PhoneNav, PhoneTopbar, PhoneUnreadContext } from "@/components/admin/phone/Frame";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PROTOTYPE_MODES, setPrototypeMode, usePrototypeMode } from "@/lib/admin/dev-controls";
import { useAdminSession, useNavCounts, useNotifications } from "@/lib/admin/hooks";
import { ADMIN_NOTIFICATIONS_HREF } from "@/lib/admin/links";
import { setSidebarCollapsed, useSidebarCollapsed } from "@/lib/admin/sidebar";
import type { AdminNotification, AdminSession } from "@/lib/admin/types";
import { AdminAvatar } from "./AdminAvatar";
import { useOwnPhoto } from "@/lib/shared/own-photo";
import { AdminThemeFlag } from "./AdminThemeFlag";
import { playAdminSound, stopRingtone, useRinging } from "@/lib/admin/sound";
import { adminKindOf, fromAdmin } from "@/lib/notifications/adapters";
import { useLiveNotifications } from "@/lib/notifications/live";
import { NotificationPopoverBody } from "@/components/shared/notifications/NotificationRow";
import { soundForKinds } from "@/lib/notifications/catalog";
import { HOME_RECIPES, homeRoleFor } from "./overview/home-recipes";
import { ADMIN_ROLE_CLASS, administrationItemsFor, HR_NAV_ITEMS, OPS_COMMAND_ITEMS, isNavActive, MOBILE_PRIMARY_HREFS, navGroupsFor, activeNavItem, activeNavChild, visibleNavChildren, type AdminNavChild, type AdminNavGroup, type AdminNavItem, type ShellNavCounts } from "./nav";
import { useOpsSummary } from "@/lib/admin/ops/hooks";
import { clientsWithoutHr, useHrCoverage } from "@/lib/admin/ops/hr-coverage";
import { canOpenRoute, isRestrictedRoute, useAccessRole } from "@/lib/admin/role-access";
import { Can } from "./Can";
import { KeyboardTabs } from "./KeyboardTabs";
import { PilotNotice } from "@/components/shared/PilotNotice";
import { usePilotMenu } from "@/lib/pilot/context";
import { pilotFilter, pilotFilterGroups } from "@/lib/pilot/menu";
import { Restricted } from "./ops/parts";
import { IDENTITY_OPTIONS, useLiveAdminProfile, opsSessionFrom, setAdminIdentity, useAdminIdentity, useAdminRole, type AdminIdentityId } from "@/lib/admin/ops/identity";
import "./ops/ops-identity.css";
import { useNotFoundFlag } from "@/components/shared/not-found-flag";
import "./confirm-phone.css";
import { InterviewSoonSound } from "./InterviewSoonSound";
import { LiveEventSounds } from "./LiveEventSounds";
import { ApprovalWaitingSound } from "./ops/ApprovalWaitingSound";
import { ReacceptGate } from "@/components/shared/agreements/ReacceptGate";
import { GlobalSearch } from "@/components/shared/search/GlobalSearch";
import { useAdminSearchProvider } from "./search/adminSearchProvider";

export const ADMIN_THEME = `applicant-shell admin-theme ${ADMIN_ROLE_CLASS} ${newsreader.variable}`;
const THEME = ADMIN_THEME;

const PILL_ROW = "flex h-10.5 items-center gap-2.5 rounded-[9px] px-2.5 text-sm font-semibold text-(--ap-ink-2) hover:bg-(--ap-line-2)";

const LIVE_EVENT_KINDS: ReadonlySet<string> = new Set(["client.request", "inbox.assigned", "approval.waiting"]);
const PRIMARY_ITEMS = MOBILE_PRIMARY_HREFS.map((href) => HR_NAV_ITEMS.find((i) => i.href === href)).filter((i): i is AdminNavItem => !!i);

/** Phone "Administration" menu: items grouped by their nav `section` (a missing section continues the previous one). */
function moreGroups(items: AdminNavItem[]): { heading: string; items: AdminNavItem[] }[] {
  const groups: { heading: string; items: AdminNavItem[] }[] = [];
  for (const item of items) {
    if (item.section || !groups.length) groups.push({ heading: item.section ?? "More", items: [] });
    groups[groups.length - 1].items.push(item);
  }
  return groups;
}

/** Sheet PA_More groups: Content + Insights read as one "Content & insights" group; the untitled first group is Clients. */
function mergeMoreGroups(groups: { heading: string; items: AdminNavItem[] }[]) {
  const out: { heading: string; items: AdminNavItem[] }[] = [];
  for (const g of groups) {
    const heading = g.heading === "Content" || g.heading === "Insights" ? "Content & insights" : g.heading === "More" ? "Clients" : g.heading;
    const hit = out.find((o) => o.heading === heading);
    if (hit) hit.items.push(...g.items);
    else out.push({ heading, items: [...g.items] });
  }
  return out;
}

/** Sheet PA_More rows the role menu keeps elsewhere on desktop (sidebar): Clients group, Calendar, Announcements, Settings.
 *  Added only when the role may open them; never twice. */
function withSheetExtras(groups: { heading: string; rows: { href: string; label: string; icon?: AdminNavItem["icon"]; count?: number }[] }[], can: (href: string) => boolean) {
  const has = (href: string) => groups.some((g) => g.rows.some((r) => r.href === href));
  const add = (heading: string, rows: { href: string; label: string }[], at?: number) => {
    const fresh = rows.filter((r) => can(r.href) && !has(r.href));
    if (!fresh.length) return;
    const g = groups.find((x) => x.heading === heading);
    if (g) g.rows.push(...fresh);
    else groups.splice(at ?? groups.length, 0, { heading, rows: fresh });
  };
  add("Clients", [{ href: "/admin/clients", label: "Clients & outlets" }, { href: "/admin/clients/requests", label: "Client requests" }, { href: "/admin/clients/payroll", label: "Payroll" }], 0);
  add("Content & insights", [{ href: "/admin/announcements", label: "Announcements" }, { href: "/admin/calendar", label: "Calendar" }]);
  add("Setup", [{ href: "/admin/settings", label: "Settings" }]);
  return groups;
}

/** Dark mode switch as a More-page row (sheet style). */
function PaDarkRow() {
  const dark = useAdminDark();
  return (
    <div className="pa-more-row">
      <span className="pa-more-tile" style={{ background: "#efecf1", color: "#4a434c" }}><Moon className="size-[18px]" aria-hidden="true" /></span>
      <span className="flex-1">Dark mode</span>
      <button type="button" role="switch" aria-checked={dark} aria-label="Dark mode" onClick={() => setAdminDark(!dark)} className="ap-switch shrink-0" />
    </div>
  );
}

/** One row inside a grouped container: 48px tall, hairline between rows. */
const GROUP_ROW = "flex min-h-12 w-full items-center gap-3 border-t border-(--ap-line-2) px-3.5 text-[15px] font-semibold text-(--ap-ink-2) first:border-t-0 hover:bg-(--ap-line-2)";

/** Muted small heading + ONE rounded container holding the group's rows. */
function SheetGroup({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <section className="mt-5 first:mt-0">
      <h3 className="mb-1.5 px-1.5 text-[12px] font-bold tracking-[.06em] text-(--ap-muted) uppercase">{heading}</h3>
      <div className="overflow-hidden rounded-2xl border border-(--ap-line-2) bg-(--ap-tint-soft)">{children}</div>
    </section>
  );
}

const CLIENT_REQUESTS_HREF = "/admin/clients/requests";

/** Dropdown items keep only the child pages this deployment, pilot menu and role show (hidden, never greyed). */
function withVisibleChildren(groups: AdminNavGroup[], live: boolean, pilot: boolean, role: NonNullable<ReturnType<typeof useAccessRole>>): AdminNavGroup[] {
  return groups.map((g) => ({
    ...g,
    items: g.items.map((i) => (i.children ? { ...i, children: pilotFilter(visibleNavChildren(i, live), pilot).filter((c) => canOpenRoute(role, c.href)) } : i)),
  }));
}

function AdminShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data: hrSession } = useAdminSession();
  // PROTOTYPE identity switch (HR / Operations); see lib/admin/ops/identity.ts.
  const knownRole = useAdminRole();
  const role = knownRole ?? "hr";
  // Null only during hydration (live: AdminLiveIdentity seeds the server-verified role before the shell renders).
  const roleSettled = knownRole !== null;
  const protoSession = role === "ops" ? opsSessionFrom(hrSession) : hrSession;
  // Live: the signed-in person's real role is known (seeded from the server session) but the sample session's
  // fictional name must never show. Use the role label until the real name is wired in.
  const identityNow = useAdminIdentity();
  const authLive = useAuthLive();
  const liveId = authLive ? identityNow : null;
  const ownProfile = useLiveAdminProfile();
  const ownPhoto = useOwnPhoto("admin", authLive); // own profile photo (profile-photos.sql), shown in the header and menus
  const liveName = authLive ? (ownProfile?.fullName ?? "").trim() : "";
  const [liveFirst, ...liveRest] = liveName.split(/\s+/);
  const session: AdminSession | null = authLive
    ? { id: "", role: liveId === "ops" ? "ops" : "hr", hrLevel: (liveId === "ops" ? "Head of Operations" : liveId === "hr-manager" ? "HR Manager" : "HR Officer") as AdminSession["hrLevel"], reference: "",
        user: { firstName: liveFirst || "Your account", lastName: liveRest.join(" "), avatarUrl: ownPhoto },
        capabilities: { canCreateVacancy: false, canSubmitForApproval: false, canApproveSelection: false }, scope: { clients: [], outlets: [] } }
    : protoSession;
  // Role-specific menu and route guard (prototype of the server rules, lib/admin/role-access.ts).
  const access = useAccessRole();
  const navRole = access ?? "hr_officer";
  // Pilot menu (server-decided, lib/pilot/menu.ts): later-stage screens are left out of the menus, never deleted.
  const pilot = usePilotMenu();
  // Phone More sheet: role-allowed items, minus what this role's Home recipe hides; Operations also gets its own screens.
  const homeRecipe = HOME_RECIPES[homeRoleFor(useAdminIdentity(), hrSession?.hrLevel)];
  const adminItems = pilotFilter(administrationItemsFor(navRole), pilot).filter((i) => !homeRecipe.moreHide.some((p) => i.href === p || i.href.startsWith(`${p}/`)));
  // Operations: the Command screens plus the Payment account (the rest of its menu is the HR menu, shown in the groups below).
  const opsItems = navRole === "operations" ? pilotFilter([...OPS_COMMAND_ITEMS], pilot) : [];
  // Live: the real bell (docs/contracts/notifications.sql). Prototype: sample notifications. Menu badges stay sample-only.
  const sampleNotes = useNotifications().data;
  const sampleCounts = useNavCounts().data;
  const liveBell = useLiveNotifications("admin", authLive);
  const notes = useMemo<AdminNotification[] | null | undefined>(
    () =>
      authLive
        ? liveBell.items.map((n) => ({ id: n.id, kind: n.kind, title: n.title, message: n.body, createdAt: n.createdAt, read: n.readAt !== null, href: n.href ?? ADMIN_NOTIFICATIONS_HREF }))
        : sampleNotes,
    [authLive, liveBell.items, sampleNotes],
  );
  const navCounts = authLive ? undefined : sampleCounts;
  const collapsed = useSidebarCollapsed();
  const unread = authLive ? liveBell.unread : (notes ?? []).filter((n) => !n.read).length;
  // Soft chimes when something new arrives (never on first load).
  const prevUnread = useRef<number | null>(null);
  const prevInbox = useRef<number | null>(null);
  // A NEW unread client-request notification rings the service bell (up to 3 times) instead of the glass clink.
  const seenIds = useRef<Set<string> | null>(null);
  // One "message" sound at most per moment: a new Inbox item raises both a bell item and the Inbox badge.
  const lastMessageAt = useRef(0);
  const playMessage = () => {
    if (Date.now() - lastMessageAt.current < 2500) return;
    lastMessageAt.current = Date.now();
    playAdminSound("message");
  };
  useEffect(() => {
    if (!notes) return;
    const unseen = notes.filter((n) => !n.read && seenIds.current && !seenIds.current.has(n.id));
    // Live: LiveEventSounds already rings for new requests, support messages and waiting approvals. Never ring twice.
    const fresh = authLive ? unseen.filter((n) => !LIVE_EVENT_KINDS.has(adminKindOf(n))) : unseen;
    // Live: the first answer only sets the baseline (no sound on arrival), and only the bell's other kinds chime.
    const loaded = !authLive || liveBell.status === "ready";
    if (!loaded) return;
    seenIds.current = new Set(notes.map((n) => n.id));
    // The sound belongs to the event (lib/notifications/catalog.ts), not to the screen that happens to be open.
    const sound = soundForKinds(fresh.map(adminKindOf));
    if (sound === "ringtone") {
      // Already looking at Client requests = already acknowledged: a soft clink is enough.
      playAdminSound(window.location.pathname.startsWith(CLIENT_REQUESTS_HREF) ? "notify" : "ringtone");
    } else if (sound === "message") playMessage();
    else if (prevUnread.current !== null && unread > prevUnread.current && (!authLive || fresh.length > 0)) playAdminSound(sound ?? "notify");
    prevUnread.current = unread;
  }, [notes, unread, authLive, liveBell.status]);
  // Acknowledge: opening Client requests silences the ringtone (Escape also does, see lib/admin/sound.ts).
  useEffect(() => {
    if (pathname.startsWith(CLIENT_REQUESTS_HREF) || pathname.startsWith("/admin/inbox")) stopRingtone();
  }, [pathname]);
  const inboxCount = navCounts?.inbox ?? 0;
  useEffect(() => {
    if (prevInbox.current !== null && inboxCount > prevInbox.current) playMessage();
    prevInbox.current = inboxCount;
  }, [inboxCount]);
  // Operations badges: approvals waiting (sample only; there is no live approvals source yet) and clients with no HR in
  // charge (live: hr_coverage_list; prototype: the in-memory sample).
  const isOps = navRole === "operations";
  const opsSummary = useOpsSummary(isOps).data;
  const coverage = useHrCoverage(isOps).data;
  const counts: ShellNavCounts = {
    ...(navCounts ?? { inbox: 0, documentation: 0 }),
    approvals: isOps && opsSummary ? opsSummary.waitingSelections + opsSummary.waitingOffers : 0,
    hrCoverage: isOps ? clientsWithoutHr(coverage) : 0,
  };
  // An open Inbox conversation is a full-screen chat on phones: no top bar, no bottom nav, no page scroll.
  const chat = /^\/admin\/inbox\/[^/]+\/?$/.test(pathname);
  const notFound = useNotFoundFlag(); // the in-app 404 keeps the phone bottom nav

  useEffect(() => applyDisplaySettings(), []);

  // A phone sheet is tied to the page it was opened on: any navigation closes it.
  const [sheet, setSheet] = useState<{ at: string; kind: "admin" | "add" } | null>(null);
  const openSheet = (kind: "admin" | "add") => setSheet({ at: pathname, kind });
  const goAdd = useRouter();
  // One menu per role that never swaps (Operations: Command + the HR menu + Setup, components/admin/nav.ts).
  const navGroups = withVisibleChildren(pilotFilterGroups(navGroupsFor(navRole), pilot), authLive, pilot, navRole);
  // Phone More sheet: the People dropdown pages (same filtering as the sidebar).
  const peopleChildren = navGroups.flatMap((g) => g.items).find((i) => i.href === "/admin/people")?.children ?? [];
  // Phone More sheet: the Recruitment dropdown pages other than Jobs (Jobs is on the bottom bar).
  const recruitmentChildren = (navGroups.flatMap((g) => g.items).find((i) => i.href === "/admin/jobs")?.children ?? []).filter((c) => c.href !== "/admin/jobs");

  // Phone More page (sheet PA_More): the same role-filtered menu as the old More sheet, in the sheet's groups.
  const signOutNow = useSignOut();
  const count = (k?: keyof ShellNavCounts) => (k && counts[k] > 0 ? counts[k] : undefined);
  const moreData: MoreData = {
    canOpen: (href) => canOpenRoute(navRole, href),
    name: session ? `${session.user.firstName} ${session.user.lastName}`.trim() : "Admin",
    role: session?.hrLevel ?? "Admin",
    avatar: <AdminAvatar name={session ? `${session.user.firstName} ${session.user.lastName}` : "Admin"} photoUrl={session?.user.avatarUrl} size={52} />,
    groups: [
      // Sheet: People = People, Staff directory, Documents; recruitment pages (Applicants, Talent pool) sit under Recruitment.
      { heading: "People", rows: [{ href: "/admin/people", label: "People" }, ...peopleChildren.filter((c) => c.href !== "/admin/people" && !c.href.startsWith("/admin/recruitment")).map((c) => ({ href: c.href, label: c.label }))] },
      { heading: "Recruitment", rows: [...peopleChildren.filter((c) => c.href.startsWith("/admin/recruitment/applicants")), ...recruitmentChildren].filter((c, i, all) => all.findIndex((x) => x.href === c.href) === i).map((c) => ({ href: c.href, label: c.label, count: count(c.countKey) })) },
      ...(opsItems.length ? [{ heading: "Operations", rows: opsItems.filter((i) => i.href !== "/admin/ops").map((i) => ({ href: i.href, label: i.label, icon: i.icon, count: count(i.countKey) })) }] : []),
      ...withSheetExtras(mergeMoreGroups(moreGroups(adminItems)).map((g) => ({ heading: g.heading, rows: g.items.map((i) => ({ href: i.href, label: i.label, icon: i.icon, count: count(i.countKey) })) })), (href) => canOpenRoute(navRole, href)),
    ],
    onSignOut: () => void signOutNow(),
    extraSetup: <PaDarkRow />,
    footer: SHOW_PROTOTYPE_CONTROLS ? <div className="pt-1"><ModeSwitcher compact /></div> : undefined,
  };

  return (
    <MotionRoot>
      <AdminThemeFlag roleClass={role === "ops" ? "admin-role-ops" : ADMIN_ROLE_CLASS} settled={roleSettled} />
      <KeyboardTabs />
      <InterviewSoonSound />
      {role === "ops" ? <ApprovalWaitingSound /> : null}
      <LiveEventSounds ops={role === "ops"} />
      <div
        className={`mx-auto grid min-h-[calc(100vh/var(--ps-zoom,1))] w-full grid-cols-1 min-[768px]:grid-cols-[84px_minmax(0,1fr)] ${
          collapsed ? "" : "min-[1101px]:grid-cols-[248px_minmax(0,1fr)] min-[1361px]:grid-cols-[264px_minmax(0,1fr)]"
        }`}
      >
        <Sidebar pathname={pathname} counts={counts} collapsed={collapsed} session={session} role={role} groups={navGroups} />

        <div className="relative min-w-0">
          <DesktopTopbar unread={unread} notes={notes ?? []} session={session} />
          <div className={chat ? "contents max-[719px]:hidden" : "contents"}>
            <MobileTopbar unread={unread} pathname={pathname} session={session} />
          </div>

          <main id="applicant-view" tabIndex={-1} data-phone-chat={chat ? "" : undefined} className={`${chat ? "max-[719px]:h-[calc(100dvh/var(--ps-zoom,1))] max-[719px]:overflow-hidden max-[719px]:p-0! max-[719px]:[&>div]:h-full " : ""}${PHONE_BAR_PAGES.has(pathname) || notFound ? "" : "max-[767px]:pb-8 "}relative mx-auto max-w-[1560px] px-[18px] pt-3 pb-[calc(116px+env(safe-area-inset-bottom,0px))] max-[380px]:px-3.5 min-[641px]:px-7 min-[768px]:pt-5 min-[768px]:pb-[72px] min-[1361px]:px-10 min-[1361px]:pb-20`}>
            <PhoneUnreadContext.Provider value={unread}>
            <PhoneMoreContext.Provider value={moreData}>
            <PilotNotice />
            <Suspense fallback={null}>
              <HiringTabs canOpen={(href) => canOpenRoute(navRole, href)} />
            </Suspense>
            <RouteGuard pathname={pathname} role={access}>
              {children}
            </RouteGuard>
          </PhoneMoreContext.Provider>
          </PhoneUnreadContext.Provider>
          </main>
        </div>

        {/* DEV-ONLY prototype state, hidden on phones (there it lives in the More sheet). */}
        {SHOW_PROTOTYPE_CONTROLS && (
          <div className="fixed right-4 bottom-4 z-[80] hidden items-center rounded-xl bg-(--ap-ink) py-[5px] pr-[5px] pl-3 shadow-[0_10px_30px_rgba(15,11,24,.25)] min-[768px]:flex">
            <ModeSwitcher />
          </div>
        )}

        {chat || !(PHONE_BAR_PAGES.has(pathname) || notFound) ? null : <MobileBottomNav pathname={pathname} ops={isOps} counts={counts} onAdd={() => goAdd.push("/admin/add")} onMore={() => openSheet("admin")} moreActive={isNavActive(pathname, "/admin/people") || adminItems.some((i) => isNavActive(pathname, i.href))} />}
        <MobileSheets sheet={sheet === null || sheet.at !== pathname ? null : sheet.kind} onClose={() => setSheet(null)} counts={counts} session={session} adminItems={adminItems} opsItems={opsItems} peopleChildren={peopleChildren} recruitmentChildren={recruitmentChildren} can={(href) => canOpenRoute(navRole, href)} />
        <ConfirmHost />
      </div>
    </MotionRoot>
  );
}

/**
 * Role guard (prototype of the server rules, lib/admin/role-access.ts): a route the
 * current identity may not open shows the "not available to your account" panel instead
 * of the page, with no record details. Also shows it for ?state=restricted (dev preview).
 * Until the identity is known, a restricted route shows the loading skeleton (no flash of the page).
 */
const subscribeLocation = (cb: () => void) => {
  window.addEventListener("popstate", cb);
  return () => window.removeEventListener("popstate", cb);
};
function RouteGuard({ pathname, role, children }: { pathname: string; role: ReturnType<typeof useAccessRole>; children: React.ReactNode }) {
  const search = useSyncExternalStore(subscribeLocation, () => window.location.search, () => "");
  const live = useAuthLive();
  // ?state=restricted is a preview switch: ignored when the real auth backend is live or in production.
  const forced = !live && SHOW_PROTOTYPE_CONTROLS && new URLSearchParams(search).get("state") === "restricted";
  // Until the role is known a restricted route shows the loading skeleton (never a blank page, never the page itself).
  if (role === null) return isRestrictedRoute(pathname) ? <OverviewSkeleton /> : <>{children}</>;
  if (forced || !canOpenRoute(role, pathname)) {
    const what = activeNavItem(pathname)?.label ?? "This page";
    return (
      <>
        {/* Marker read by the :has rule in app/applicant/applicant-buttons.css: no phone navigation on this panel. */}
        <span data-admin-nonav="" hidden />
        <Restricted what={what} />
        <p className="mt-3 text-[13px] text-(--ap-muted)">
          <Link href={role === "operations" ? "/admin/ops" : "/admin"} className="font-bold text-(--ap-violet)">Back to Home</Link>
        </p>
      </>
    );
  }
  return <>{children}</>;
}

/** DEV ONLY: which fixture scenario to preview. Not a product setting. */
function ModeSwitcher({ compact }: { compact?: boolean }) {
  const mode = usePrototypeMode();
  const identity = useAdminIdentity() ?? "hr-officer";
  const router = useRouter();
  return (
    <div className={`flex items-center gap-2 text-[13px] font-semibold ${compact ? "text-(--ap-ink-2)" : "text-white/70"}`}>
      {/* PROTOTYPE identity switch: HR officer (scoped), HR Manager (all clients) or Operations (own nav and palette). */}
      <SelectMenu
        label="Prototype identity"
        value={identity}
        onChange={(v) => {
          const next = v as AdminIdentityId;
          setAdminIdentity(next);
          // HR identities share the HR pages, so stay on this page to see the scope change; only crossing to / from Operations changes pages.
          if (next === "ops") router.push("/admin/ops");
          else if (identity === "ops") router.push("/admin");
        }}
        options={IDENTITY_OPTIONS}
        variant={compact ? "compact" : "dark"}
        className={compact ? "h-9! text-[13px]!" : ""}
        placement="top"
        align={compact ? "left" : "right"}
      />
      {!compact && <span className="text-[12px] font-bold tracking-[0.12em] uppercase opacity-70">Prototype state</span>}
      <SelectMenu
        label="Prototype state"
        value={mode}
        onChange={(v) => setPrototypeMode(v as typeof mode)}
        options={PROTOTYPE_MODES}
        variant={compact ? "compact" : "dark"}
        className={compact ? "h-9! text-[13px]!" : ""}
        placement="top"
        align={compact ? "left" : "right"}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sidebar                                                             */
/* ------------------------------------------------------------------ */

const NAV_ITEM = "ad-item ap-navitem relative flex min-h-[36px] items-center gap-3 rounded-xl border border-transparent px-3 py-1 [@media(max-height:760px)_and_(min-width:1101px)]:min-h-[32px]";

const NAV_OPEN_KEY = "bv-admin-nav-open";

/** Group heading that opens/closes its items (dropdown). The group holding the current page is always open; the rail (icon-only) always lists every item. */
const NAV_EMPTY: Record<string, boolean> = {};
let navOpen: Record<string, boolean> = NAV_EMPTY;
let navLoaded = false;
const navSubs = new Set<() => void>();

function loadNavOpen() {
  if (navLoaded || typeof window === "undefined") return;
  navLoaded = true;
  try {
    const raw = window.localStorage.getItem(NAV_OPEN_KEY);
    if (raw) navOpen = JSON.parse(raw) as Record<string, boolean>;
  } catch {
    // Storage unavailable: groups simply start closed.
  }
}

function useGroupOpen() {
  const open = useSyncExternalStore(
    (cb) => {
      loadNavOpen();
      navSubs.add(cb);
      return () => {
        navSubs.delete(cb);
      };
    },
    () => {
      loadNavOpen();
      return navOpen;
    },
    () => NAV_EMPTY,
  );
  const toggle = (key: string) => set(key, !navOpen[key]);
  /** `undefined` forgets the choice (a dropdown then follows the current page again). */
  const set = (key: string, value: boolean | undefined) => {
    const next = { ...navOpen };
    if (value === undefined) delete next[key];
    else next[key] = value;
    navOpen = next;
    try {
      window.localStorage.setItem(NAV_OPEN_KEY, JSON.stringify(navOpen));
    } catch {
      // Keep in memory only.
    }
    navSubs.forEach((l) => l());
  };
  return { open, toggle, set };
}

function Sidebar({ pathname, counts, collapsed, session, role, groups }: { pathname: string; counts: ShellNavCounts; collapsed: boolean; session: AdminSession | null; role: "hr" | "ops"; groups: AdminNavGroup[] }) {
  const fullName = session ? `${session.user.firstName} ${session.user.lastName}` : role === "ops" ? "Operations" : "HR";
  const { open, toggle, set } = useGroupOpen();
  return (
    <aside
      style={{ viewTransitionName: "ap-sidebar" }}
      data-collapsed={collapsed ? "true" : "false"}
      className="ap-sidebar ad-sidebar sticky top-0 hidden h-[calc(100vh/var(--ps-zoom,1))] flex-col overflow-x-hidden overflow-y-auto [scrollbar-color:rgba(255,255,255,.2)_transparent] [scrollbar-width:thin] *:shrink-0 px-3.5 pt-5 pb-3 text-white min-[768px]:flex"
      aria-label="Admin navigation"
    >
      <div className="flex items-center justify-between gap-2 px-3 pb-4">
        <Link href={role === "ops" ? "/admin/ops" : "/admin"} aria-label="Beeliv Admin home" className="flex min-w-0 items-center gap-2.5">
          <Image src="/images/beeliv-logo-white.png" alt="Beeliv Hospitality" width={517} height={540} priority className="h-[46px] w-auto" />
          <span className="ad-rail-hide leading-tight">
            <b className="ap-serif block text-[18px] text-white">{role === "ops" ? "Beeliv Operations" : "Beeliv HR"}</b>
            <span className="text-[12px] text-white/60">Admin</span>
          </span>
        </Link>
        {/* Collapse control: tablets are always a rail, so it is only offered on wide screens. */}
        <button
          type="button"
          onClick={() => setSidebarCollapsed(!collapsed)}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          className="ad-collapse-btn hidden size-8 shrink-0 items-center justify-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white min-[1101px]:inline-flex"
        >
          {collapsed ? <ChevronRight className="size-4" aria-hidden="true" /> : <ChevronLeft className="size-4" aria-hidden="true" />}
        </button>
      </div>

      <nav className="flex flex-col gap-0.5" aria-label="Admin sections">
        {groups.map((group, gi) => {
          const groupOpen = (g: AdminNavGroup) => g.items.some((i) => isNavActive(pathname, i.href)) || !!open[g.label ?? ""];
          const groupCount = (g: AdminNavGroup) => g.items.reduce((n, i) => n + (i.countKey ? counts[i.countKey] : 0), 0);
          return (
          <div key={group.label ?? group.items[0].href} className="flex flex-col gap-0.5">
            {group.label && group.quiet ? (
              <>
                <span className="admin-side-label ad-rail-hide mt-2.5 mb-0.5 px-3 text-[11px] opacity-80">{group.label}</span>
                <hr className="ad-rail-show mx-1 my-2 border-0 border-t border-white/12" />
              </>
            ) : group.label ? (
              <>
                <button
                  type="button"
                  onClick={() => toggle(group.label as string)}
                  aria-expanded={groupOpen(group)}
                  aria-controls={`nav-group-${gi}`}
                  className="admin-side-label ad-rail-hide mt-3 mb-1 flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1 text-left hover:text-white"
                >
                  <span>{group.label}</span>
                  <span className="flex items-center gap-1.5">
                    {!groupOpen(group) && groupCount(group) > 0 ? <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-white/90 px-1 text-[11px] font-bold tracking-normal text-(--admin-deep)">{groupCount(group)}</span> : null}
                    <ChevronDown className={`size-3.5 transition-transform ${groupOpen(group) ? "" : "-rotate-90"}`} aria-hidden="true" />
                  </span>
                </button>
                <hr className="ad-rail-show mx-1 my-2 border-0 border-t border-white/12" />
              </>
            ) : gi > 0 ? (
              <hr className="mx-2 my-1.5 border-0 border-t border-white/12" />
            ) : null}
            <div id={`nav-group-${gi}`} className={`flex flex-col gap-0.5 ${group.label && !group.quiet && !groupOpen(group) ? "ad-group-shut" : ""}`}>
            {group.items.map((item) => {
              const active = isNavActive(pathname, item.href);
              const Icon = item.icon;
              const count = item.countKey ? counts[item.countKey] : 0;
              const showSection = !!group.label && !group.quiet && !!item.section;
              if (item.children?.length && !item.flat) {
                return (
                  <Fragment key={item.href}>
                    {showSection ? <span className="admin-side-label ad-rail-hide mt-2 px-3 text-[11px] opacity-80">{item.section}</span> : null}
                    <NavDropdown item={item} items={item.children} pathname={pathname} counts={counts} stored={open[`item:${item.href}`]} onSet={(v) => set(`item:${item.href}`, v)} />
                  </Fragment>
                );
              }
              return (
                <Fragment key={item.href}>
                {showSection ? <span className="admin-side-label ad-rail-hide mt-2 px-3 text-[11px] opacity-80">{item.section}</span> : null}
                <Link href={item.href} aria-current={active ? "page" : undefined} className={NAV_ITEM}>
                  {active ? <motion.span layoutId="admin-nav-pill" transition={SPRING} className="ap-nav-pill absolute -inset-px rounded-xl" aria-hidden="true" /> : null}
                  <Icon className="relative size-[20px] shrink-0" aria-hidden="true" />
                  <span className="ad-rail-sr relative flex-1 text-[14px]">{item.label}</span>
                  {count > 0 ? (
                    <span className="ad-badge relative inline-flex h-5 min-w-[22px] items-center justify-center rounded-full bg-[rgba(255,255,255,.9)] px-1.5 text-[13px] font-bold text-(--admin-deep)">
                      <span className="sr-only">{count} waiting: </span>
                      {count}
                    </span>
                  ) : null}
                </Link>
                </Fragment>
              );
            })}
            </div>
          </div>
          );
        })}
        <div className="mt-2 border-t border-white/12 px-0 pt-2">
          <SidebarDarkToggle />
        </div>
      </nav>

      {/* Footer: who is signed in (pinned to the bottom of the sidebar, like the HR reference). */}
      <div className="mt-auto pt-3">
        <Link href="/admin/settings" className="ad-footer flex items-center gap-2.5 rounded-xl border border-white/12 bg-white/8 px-2.5 py-2 text-white hover:bg-white/12">
          {session ? (
            <AdminAvatar name={fullName} photoUrl={session.user.avatarUrl} size={36} className="bg-white/90!" />
          ) : (
            <span className="ap-shimmer size-9 shrink-0 rounded-full" aria-hidden="true" />
          )}
          <span className="ad-rail-hide min-w-0 flex-1 leading-tight">
            {session ? (
              <>
                <b className="block truncate text-[14px]">{fullName}</b>
                <span className="block truncate text-[12px] text-white/65">{session.hrLevel}</span>
              </>
            ) : (
              <span className="block" aria-label="Loading your account">
                <span className="ap-shimmer block h-3.5 w-24 rounded" />
                <span className="ap-shimmer mt-1.5 block h-3 w-16 rounded" />
              </span>
            )}
          </span>
          <ChevronRight className="ad-rail-hide size-4 shrink-0 text-white/60" aria-hidden="true" />
        </Link>
      </div>
    </aside>
  );
}

/**
 * Dropdown nav item (e.g. People > Staff directory / Applicants / Talent pool), same row styles as the other items.
 * Full sidebar: the row is a button that opens/closes the child list (aria-expanded + chevron). It opens by itself when
 * the current page is one of its children; closing it is remembered until the next visit to one of them. While it is
 * closed on one of its pages, the row itself carries the active pill so the place is never lost.
 * Icon-only rail (collapsed, or tablet width): there is no room for a list, so the row is a link to the first child,
 * shown active on any child page (the shell has no flyout pattern).
 */
function NavDropdown({ item, items, pathname, counts, stored, onSet }: { item: AdminNavItem; items: AdminNavChild[]; pathname: string; counts: ShellNavCounts; stored: boolean | undefined; onSet: (v: boolean | undefined) => void }) {
  const listId = useId();
  const parentActive = isNavActive(pathname, item.href);
  const activeChild = parentActive ? activeNavChild(pathname, { ...item, children: items }) : null;
  const inside = activeChild !== null;
  const open = stored ?? inside;
  // Arriving on one of its pages re-opens a dropdown the person had closed earlier (only on navigation: closing it on the page sticks).
  const seenPath = useRef<string | null>(null);
  useEffect(() => {
    if (seenPath.current === pathname) return;
    seenPath.current = pathname;
    if (inside && stored === false) onSet(undefined);
  }, [pathname, inside, stored, onSet]);
  const Icon = item.icon;
  // Child badges (e.g. Recruitment > Documentation); the closed row shows their sum so nothing waiting is hidden.
  const childCount = (c: AdminNavChild) => (c.countKey ? counts[c.countKey] : 0);
  const closedCount = items.reduce((n, c) => n + childCount(c), 0);
  return (
    <>
      <div className="ad-rail-hide">
        <button type="button" onClick={() => onSet(!open)} aria-expanded={open} aria-controls={listId} className={`${NAV_ITEM} w-full text-left`}>
          {parentActive && !open ? <motion.span layoutId="admin-nav-pill" transition={SPRING} className="ap-nav-pill absolute -inset-px rounded-xl" aria-hidden="true" /> : null}
          <Icon className="relative size-[20px] shrink-0" aria-hidden="true" />
          <span className="relative flex-1 text-[14px]">{item.label}</span>
          {!open && closedCount > 0 ? (
            <span className="ad-badge relative inline-flex h-5 min-w-[22px] items-center justify-center rounded-full bg-[rgba(255,255,255,.9)] px-1.5 text-[13px] font-bold text-(--admin-deep)">
              <span className="sr-only">{closedCount} waiting: </span>
              {closedCount}
            </span>
          ) : null}
          <ChevronDown className={`relative size-4 shrink-0 opacity-70 transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden="true" />
        </button>
      </div>
      {open ? (
        <ul id={listId} className="ad-rail-hide m-0 flex list-none flex-col gap-0.5 p-0" aria-label={item.label}>
          {items.map((c) => {
            const active = activeChild?.href === c.href;
            return (
              <li key={c.href}>
                <Link href={c.href} aria-current={active ? "page" : undefined} className={`${NAV_ITEM} pl-[44px]`}>
                  {active ? <motion.span layoutId="admin-nav-pill" transition={SPRING} className="ap-nav-pill absolute -inset-px rounded-xl" aria-hidden="true" /> : null}
                  <span className="relative flex-1 text-[14px]">{c.label}</span>
                  {childCount(c) > 0 ? (
                    <span className="ad-badge relative inline-flex h-5 min-w-[22px] items-center justify-center rounded-full bg-[rgba(255,255,255,.9)] px-1.5 text-[13px] font-bold text-(--admin-deep)">
                      <span className="sr-only">{childCount(c)} waiting: </span>
                      {childCount(c)}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className="ad-rail-show">
        <Link href={items[0].href} aria-current={parentActive ? "page" : undefined} className={NAV_ITEM}>
          {parentActive ? <span className="ap-nav-pill absolute -inset-px rounded-xl" aria-hidden="true" /> : null}
          <Icon className="relative size-[20px] shrink-0" aria-hidden="true" />
          <span className="ad-rail-sr relative flex-1 text-[14px]">{item.label}</span>
        </Link>
      </div>
    </>
  );
}

/** Sidebar dark-mode switch (desktop); icon-only on the collapsed rail. */
function SidebarDarkToggle() {
  const dark = useAdminDark();
  return (
    <button type="button" role="switch" aria-checked={dark} aria-label="Dark mode" onClick={() => setAdminDark(!dark)} className={`${NAV_ITEM} w-full text-left`}>
      {dark ? <Sun className="relative size-[20px] shrink-0" aria-hidden="true" /> : <Moon className="relative size-[20px] shrink-0" aria-hidden="true" />}
      <span className="ad-rail-sr relative flex-1 text-[14px]">Dark mode</span>
      <span aria-hidden="true" data-on={dark ? "" : undefined} className="ap-switch ap-switch-sm ad-rail-sr pointer-events-none" />
    </button>
  );
}

/** Phone "More" sheet row with a switch. */
function DarkModeRow() {
  const dark = useAdminDark();
  return (
    <div className={GROUP_ROW}>
      <Moon className="size-[19px] shrink-0 text-(--ap-violet)" aria-hidden="true" />
      <span className="flex-1">Dark mode</span>
      <button type="button" role="switch" aria-checked={dark} aria-label="Dark mode" onClick={() => setAdminDark(!dark)} className="ap-switch shrink-0" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Top bars                                                            */
/* ------------------------------------------------------------------ */

/** Top-bar search: opens the global search panel (sections, people, jobs, interviews, clients, documents...). Role-scoped, see components/admin/search. */
function SearchBox() {
  const provider = useAdminSearchProvider(useSignOut());
  return <GlobalSearch provider={provider} />;
}

/** Red count badge on the bell (same as the other apps). `size` lets the phone top bar match the bottom-nav icons. */
function BellDot({ unread, size = "size-[19px]" }: { unread: number; size?: string }) {
  return (
    <>
      <Bell className={`${size} ${unread > 0 ? "ap-ring" : ""}`} aria-hidden="true" />
      {unread > 0 ? (
        <span className="ap-dot-pop absolute top-1.5 right-1 inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-[#f43f5e] px-1 text-[11px] leading-none font-bold text-white shadow-[0_0_0_2px_#fff]">
          <span className="sr-only">{unread} unread</span>
          <span aria-hidden="true">{unread}</span>
        </span>
      ) : null}
    </>
  );
}

function NotificationsPopover({ unread, notes }: { unread: number; notes: AdminNotification[] }) {
  const [open, setOpen] = useState(false);
  const items = notes.map(fromAdmin);
  const ringing = useRinging();
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="relative inline-flex size-11 items-center justify-center rounded-xl text-(--ap-ink-2) hover:bg-(--ap-line-2)" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
        <BellDot unread={unread} />
      </PopoverTrigger>
      <PopoverContent align="end" className={`${THEME} w-95 bg-white! p-3`}>
        <NotificationPopoverBody
          items={items}
          viewAllHref={ADMIN_NOTIFICATIONS_HREF}
          onNavigate={() => setOpen(false)}
          headerExtra={
            ringing ? (
              <button type="button" onClick={stopRingtone} className="text-[13px] font-bold text-(--ap-violet)">
                Acknowledge
              </button>
            ) : null
          }
        />
      </PopoverContent>
    </Popover>
  );
}

/** Sign out, after confirming. Live auth: ends the real session, then goes to /admin/login. Preview: returns to the public site. */
function useSignOut() {
  return usePortalSignOut("admin", {
    tone: "neutral",
    icon: LogOut,
    title: "Sign out of Beeliv Admin?",
    description: "You can sign back in any time.",
    confirmLabel: "Sign out",
    cancelLabel: "Stay signed in",
  });
}

function ProfileMenu({ session }: { session: AdminSession | null }) {
  const [open, setOpen] = useState(false);
  const signOut = useSignOut();
  const full = session ? `${session.user.firstName} ${session.user.lastName}` : "";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="flex h-12 items-center gap-2.5 rounded-xl py-0 pr-2.5 pl-1 hover:bg-(--ap-line-2)" aria-label="Account menu">
        {session ? <AdminAvatar name={full} photoUrl={session.user.avatarUrl} /> : <span className="ap-shimmer size-[38px] shrink-0 rounded-full" aria-hidden="true" />}
        <span className="hidden flex-col text-left leading-tight min-[1101px]:flex">
          {session ? (
            <>
              <b className="text-sm">{session.user.firstName}</b>
              <span className="max-w-[150px] truncate text-[13px] text-(--ap-muted)">{session.hrLevel}</span>
            </>
          ) : (
            <span aria-label="Loading your account">
              <span className="ap-shimmer block h-3.5 w-16 rounded" />
              <span className="ap-shimmer mt-1.5 block h-3 w-24 rounded" />
            </span>
          )}
        </span>
        <ChevronDown className="size-4 text-(--ap-muted)" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="end" className={`${THEME} w-64 bg-white! p-2`}>
        <div className="p-2.5 leading-tight">
          <b className="block text-(--ap-ink)">{full}</b>
          <span className="text-[13px] text-(--ap-muted)">{session?.hrLevel}</span>
        </div>
        <hr className="my-1.5 border-(--ap-line-2)" />
        <Link href="/admin/settings" onClick={() => setOpen(false)} className={PILL_ROW}>
          <Settings className="size-4" aria-hidden="true" />
          Account &amp; settings
        </Link>
        <Can cap="invitations.manage">
          <Link href="/admin/team-access" onClick={() => setOpen(false)} className={PILL_ROW}>
            <UserRound className="size-4" aria-hidden="true" />
            Team &amp; Access
          </Link>
        </Can>
        <hr className="my-1.5 border-(--ap-line-2)" />
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            void signOut();
          }}
          className={`${PILL_ROW} w-full text-left`}
        >
          <LogOut className="size-4" aria-hidden="true" />
          Sign out
        </button>
      </PopoverContent>
    </Popover>
  );
}

function DesktopTopbar({ unread, notes, session }: { unread: number; notes: AdminNotification[]; session: AdminSession | null }) {
  return (
    <header style={{ viewTransitionName: "ap-topbar" }} className="sticky top-0 z-20 hidden h-[72px] items-center gap-4 border-b border-(--ap-line) bg-white/92 px-7 backdrop-blur-md min-[768px]:flex min-[1361px]:px-10">
      <SearchBox />
      <div className="ml-auto flex items-center gap-2">
        <NotificationsPopover unread={unread} notes={notes} />
        <ProfileMenu session={session} />
      </div>
    </header>
  );
}

/** Phone top-bar titles for pages deeper than a nav item (longest prefix wins); anything else uses its nav label. */
const PAGE_TITLES: [string, string][] = [
  ["/admin/jobs", "Jobs"],
  ["/admin/recruitment/interviews", "Interviews"],
  ["/admin/recruitment/applicants", "Applicants"],
  ["/admin/staff/directory", "Staff directory"],
  ["/admin/staff/documents", "Documents"],
  ["/admin/recruitment/shortlisting", "Shortlisting"],
  ["/admin/recruitment/vacancies", "Vacancies"],
  ["/admin/recruitment/offers", "Offers"],
  ["/admin/recruitment/documentation", "Documentation"],
  ["/admin/recruitment/assessments", "Assessments"],
  ["/admin/recruitment/talent-pool", "Talent pool"],
  ["/admin/recruitment/tests", "Appraisals"],
  ["/admin/recruitment/client-review", "Client review"],
  ["/admin/clients/requests", "Client requests"],
  ["/admin/clients/payroll", "Payroll"],
  ["/admin/clients", "Clients"],
  ["/admin/ops/approvals", "Approvals"],
  ["/admin/ops/hr-coverage", "HR coverage"],
  ["/admin/ops/staff", "Staff"],
  ["/admin/ops/assignments", "Assignments"],
  ["/admin/ops/clients", "Clients"],
  ["/admin/ops/reports", "Reports"],
  ["/admin/ops/activity", "Activity"],
  ["/admin/ops/setup", "Setup"],
  ["/admin/calendar", "Calendar"],
  ["/admin/announcements", "Announcements"],
  ["/admin/people", "People"],
  ["/admin/notifications", "Notifications"],
  ["/admin/settings", "Settings"],
  ["/admin/search", ""], // the sheet leaves the Search top bar untitled
  ["/admin/inbox", "Inbox"],
];
/**
 * Stage 3 (lead 2026-12-20): the floating bottom bar shows ONLY on the pages that carry it in the design sheet
 * (the 28 PA_* list screens). Records, forms and pages with a big bottom button never show it.
 */
const PHONE_BAR_PAGES: ReadonlySet<string> = new Set([
  "/admin/more", "/admin/add",
  "/admin", "/admin/ops", "/admin/inbox", "/admin/jobs", "/admin/more",
  "/admin/people", "/admin/staff/directory", "/admin/staff/documents", "/admin/staff/assignments",
  "/admin/recruitment/applicants", "/admin/recruitment/interviews", "/admin/recruitment/tests", "/admin/recruitment/client-review",
  "/admin/recruitment/offers", "/admin/recruitment/documentation",
  "/admin/clients", "/admin/clients/requests", "/admin/clients/payroll",
  "/admin/workforce/attendance", "/admin/workforce/leave", "/admin/workforce/scheduling", "/admin/workforce/warnings",
  "/admin/sops-training", "/admin/announcements", "/admin/calendar",
  "/admin/ops/approvals", "/admin/ops/hr-coverage", "/admin/ops/assignments", "/admin/ops/clients",
]);
function pageTitle(pathname: string, search = "") {
  // Content forms: the top bar carries the ONE heading (lead 2026-12-21: back arrow, heading, bell).
  if (pathname === "/admin/sops-training/new") {
    const k = new URLSearchParams(search).get("kind");
    return k === "training" ? "New training" : k === "agreement" ? "New agreement" : "New SOP";
  }
  if (/^\/admin\/sops-training\/[^/]+\/edit\/?$/.test(pathname)) return "Edit";
  if (/^\/admin\/sops-training\/[^/]+\/?$/.test(pathname)) {
    const v = new URLSearchParams(search).get("view");
    const SOP_VIEWS: Record<string, string> = { content: "Content", files: "PDF and video", tracking: "Tracking", versions: "Versions", activity: "Activity", preview: "How staff see this" };
    if (v && SOP_VIEWS[v]) return SOP_VIEWS[v];
  }
  if (pathname === "/admin/team-access") {
    const q = new URLSearchParams(search);
    if (q.has("person")) return "Person";
    if (q.has("invite")) return "Invitation";
  }
  if (pathname === "/admin/lists") {
    // Phone Lists & Rules (PA_Lists): one route, each page its own ?view= (sections.tsx names).
    const q = new URLSearchParams(search);
    const LISTS: Record<string, [string, string]> = { departments: ["Departments", "department"], roles: ["Roles", "role"], leaveTypes: ["Leave types", "leave type"], interviewStages: ["Interview stages", "interview stage"], scoringCriteria: ["Scoring criteria", "criterion"], warningTypes: ["Warning types", "warning type"], warningLevels: ["Warning levels", "warning level"], requiredDocuments: ["Required documents", "document rule"] };
    const l = LISTS[q.get("view") ?? ""];
    if (l) { const it = q.get("item"); return it ? `${it === "new" ? "Add" : "Edit"} ${l[1]}` : l[0]; }
    return "Lists and rules";
  }
  if (pathname === "/admin/reports/glance") return "Business at a glance";
  const rep = pathname.match(/^\/admin\/reports\/(vacancy|pipeline|interview|placement|history)\/?$/);
  if (rep) return ({ vacancy: "Vacancy report", pipeline: "Applicant pipeline", interview: "Interview report", placement: "Placement report", history: "Recruitment history" } as Record<string, string>)[rep[1]];
  if (pathname === "/admin/announcements/new") return "New announcement";
  if (/^\/admin\/announcements\/[^/]+\/edit\/?$/.test(pathname)) return "Edit announcement";
  // Job pages follow the design sheet: PA_Job has no top-bar title (the job title is the page heading).
  const job = pathname.match(/^\/admin\/recruitment\/vacancies(?:\/([^/]+))?(?:\/(edit))?\/?$/);
  if (job) {
    if (!job[1]) return "Jobs";
    if (job[1] === "new") return "New job";
    if (job[1] === "settings") return "Job settings";
    return job[2] ? "Edit job" : "";
  }
  if (/^\/admin\/recruitment\/documentation\/[^/]+\/?$/.test(pathname)) return "Document";
  const offer = pathname.match(/^\/admin\/recruitment\/offers\/([^/]+)(?:\/(edit|letter))?\/?$/);
  if (offer) return offer[1] === "new" ? "New offer" : offer[2] === "edit" ? "Edit offer" : offer[2] === "letter" ? "Offer letter" : "Offer";
  if (pathname === "/admin/more") return "More";
  if (pathname === "/admin/add") return "Add";
  if (/^\/admin\/workforce\/attendance\/[^/]+\/?$/.test(pathname)) return "Attendance record";
  if (/^\/admin\/ops\/approvals\/[^/]+\/?$/.test(pathname)) return "Approval";
  if (/^\/admin\/recruitment\/applicants\/[^/]+\/?$/.test(pathname)) return "Applicant";
  if (/^\/admin\/recruitment\/applicants\/[^/]+\/documents\/[^/]+\/?$/.test(pathname)) return "Document";
  if (/^\/admin\/recruitment\/interviews\/[^/]+\/?$/.test(pathname)) return "Interview";
  if (pathname === "/admin/recruitment/tests") return "Appraisals";
  if (pathname === "/admin/recruitment/tests/new") return "New test or form";
  if (/^\/admin\/recruitment\/tests\/[^/]+\/?$/.test(pathname)) return "Edit test or form";
  if (/^\/admin\/recruitment\/tests\/[^/]+\/results\/?$/.test(pathname)) return "Results";
  if (/^\/admin\/recruitment\/tests\/[^/]+\/results\/[^/]+\/?$/.test(pathname)) return "Submission";
  if (/^\/admin\/ops\/hr-coverage\/[^/]+\/?$/.test(pathname)) return "Client HR";
  const tpl = pathname.match(/^\/admin\/lists\/job-templates(?:\/([^/]+))?\/?$/);
  if (tpl) return !tpl[1] ? "Job templates" : tpl[1] === "new" ? "New template" : "Job template";
  const hit = PAGE_TITLES.find(([p]) => pathname === p || pathname.startsWith(`${p}/`));
  return hit?.[1] ?? activeNavItem(pathname)?.label ?? "Admin";
}

/** Phone top bar: logo + the page's name (the page's own title is hidden on phones) + Admin menu + bell. */
function MobileTopbar({ unread, pathname, session }: { unread: number; pathname: string; session: AdminSession | null }) {
  const router = useRouter();
  const search = useSyncExternalStore(subscribeLocation, () => window.location.search, () => "");
  const full = session ? `${session.user.firstName} ${session.user.lastName}` : "Admin";
  // A list's own page (Lists & Rules ?view=) is a sub-page: back arrow + centred title.
  const listSub = pathname === "/admin/lists" && new URLSearchParams(search).has("view");
  const teamSub = pathname === "/admin/team-access" && (new URLSearchParams(search).has("person") || new URLSearchParams(search).has("invite"));
  const kind = pathname === "/admin" || pathname === "/admin/ops" ? "home" : listSub || teamSub ? "detail" : PHONE_BAR_PAGES.has(pathname) || (MOBILE_PRIMARY_HREFS as readonly string[]).includes(pathname) || HR_NAV_ITEMS.some((i) => i.href === pathname) || OPS_COMMAND_ITEMS.some((i) => i.href === pathname) ? "tab" : "detail";
  return (
    <PhoneTopbar
      kind={kind}
      title={pageTitle(pathname, search)}
      firstName={session?.user.firstName ?? ""}
      avatar={<AdminAvatar name={full} photoUrl={session?.user.avatarUrl} size={48} />}
      accountHref="/admin/settings"
      notificationsHref={ADMIN_NOTIFICATIONS_HREF}
      unread={unread}
      search={<Link href="/admin/search" aria-label="Search" className={PHONE_ROUND_BUTTON}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg></Link>}
      onBack={() => (window.history.length > 1 ? router.back() : router.push("/admin"))}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Phone bottom nav + More sheet                                       */
/* ------------------------------------------------------------------ */

const QUICK_ROW = "flex h-13 w-full items-center gap-3 rounded-[9px] px-2 text-left text-[16px] font-semibold text-(--ap-ink-2) hover:bg-(--ap-line-2)";

/** Bottom bar: Home, Inbox, [Quick add], Jobs, More. People and the Administration menu live in the More sheet. */
function MobileBottomNav({ pathname, ops, onAdd, onMore, moreActive }: { pathname: string; ops: boolean; counts: ShellNavCounts; onAdd: () => void; onMore: () => void; moreActive: boolean }) {
  const [hrHome, inbox, jobs] = PRIMARY_ITEMS;
  const home = ops ? OPS_COMMAND_ITEMS[0] : hrHome;
  return (
    <PhoneNav
      onAdd={onAdd}
      items={[
        { key: "home", label: "Home", icon: PhoneIcons.home, href: home.href, active: isNavActive(pathname, home.href) },
        { key: "inbox", label: "Inbox", icon: PhoneIcons.inbox, href: inbox.href, active: isNavActive(pathname, inbox.href) },
        { key: "jobs", label: "Jobs", icon: PhoneIcons.jobs, href: jobs.href, active: isNavActive(pathname, jobs.href) },
        { key: "more", label: "More", icon: PhoneIcons.more, href: "/admin/more", active: moreActive || pathname === "/admin/more" },
      ]}
    />
  );
}

/** Phone sheets: Administration menu and Quick add. */
function MobileSheets({ sheet, onClose, counts, session, adminItems, opsItems, peopleChildren, recruitmentChildren, can }: { can: (href: string) => boolean; sheet: "admin" | "add" | null; onClose: () => void; counts: ShellNavCounts; session: AdminSession | null; adminItems: AdminNavItem[]; opsItems: AdminNavItem[]; peopleChildren: AdminNavChild[]; recruitmentChildren: AdminNavChild[] }) {
  const signOut = useSignOut();
  return (
    <>
      <MoreSheet open={sheet === "admin"} onClose={onClose} title="More">
        <div className="flex flex-col">
          {session ? (
            <div className="flex items-center gap-3 px-1 pb-1 leading-tight">
              <AdminAvatar name={`${session.user.firstName} ${session.user.lastName}`} photoUrl={session.user.avatarUrl} />
              <span className="min-w-0">
                <b className="block truncate">{`${session.user.firstName} ${session.user.lastName}`}</b>
                <span className="text-[13px] text-(--ap-muted)">{session.hrLevel}</span>
              </span>
            </div>
          ) : null}
          <SheetGroup heading="Schedule">
            <Link href="/admin/calendar" onClick={onClose} className={GROUP_ROW}>
              <CalendarCheck className="size-[19px] shrink-0 text-(--ap-violet)" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">Calendar</span>
              <ChevronRight className="size-4 shrink-0 text-(--ap-faint)" aria-hidden="true" />
            </Link>
          </SheetGroup>
          <SheetGroup heading="People">
            {peopleChildren.length > 0 ? (
              peopleChildren.map((c) => (
                <Link key={c.href} href={c.href} onClick={onClose} className={GROUP_ROW}>
                  <UserRound className="size-[19px] shrink-0 text-(--ap-violet)" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{c.label}</span>
                  <ChevronRight className="size-4 shrink-0 text-(--ap-faint)" aria-hidden="true" />
                </Link>
              ))
            ) : (
              <Link href="/admin/people" onClick={onClose} className={GROUP_ROW}>
                <UserRound className="size-[19px] shrink-0 text-(--ap-violet)" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">People</span>
                <ChevronRight className="size-4 shrink-0 text-(--ap-faint)" aria-hidden="true" />
              </Link>
            )}
          </SheetGroup>
          {recruitmentChildren.length > 0 ? (
            <SheetGroup heading="Recruitment">
              {recruitmentChildren.map((c) => (
                <Link key={c.href} href={c.href} onClick={onClose} className={GROUP_ROW}>
                  <Briefcase className="size-[19px] shrink-0 text-(--ap-violet)" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{c.label}</span>
                  {c.countKey && counts[c.countKey] > 0 ? <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-(--ap-tint) px-1.5 text-[13px] font-bold text-(--ap-violet)">{counts[c.countKey]}</span> : null}
                  <ChevronRight className="size-4 shrink-0 text-(--ap-faint)" aria-hidden="true" />
                </Link>
              ))}
            </SheetGroup>
          ) : null}
          {opsItems.length > 0 ? (
            <SheetGroup heading="Operations">
              {opsItems.map((item) => (
                <Link key={item.href} href={item.href} onClick={onClose} className={GROUP_ROW}>
                  <item.icon className="size-[19px] shrink-0 text-(--ap-violet)" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.countKey && counts[item.countKey] > 0 ? <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-(--ap-tint) px-1.5 text-[13px] font-bold text-(--ap-violet)">{counts[item.countKey]}</span> : null}
                  <ChevronRight className="size-4 shrink-0 text-(--ap-faint)" aria-hidden="true" />
                </Link>
              ))}
            </SheetGroup>
          ) : null}
          {moreGroups(adminItems).map((g) => (
            <SheetGroup key={g.heading} heading={g.heading}>
              {g.items.map((item) => (
                <Link key={item.href} href={item.href} onClick={onClose} className={GROUP_ROW}>
                  <item.icon className="size-[19px] shrink-0 text-(--ap-violet)" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  {item.countKey && counts[item.countKey] > 0 ? <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-(--ap-tint) px-1.5 text-[13px] font-bold text-(--ap-violet)">{counts[item.countKey]}</span> : null}
                  <ChevronRight className="size-4 shrink-0 text-(--ap-faint)" aria-hidden="true" />
                </Link>
              ))}
            </SheetGroup>
          ))}
          <SheetGroup heading="Account">
            <Link href="/admin/settings" onClick={onClose} className={GROUP_ROW}>
              <Settings className="size-[19px] shrink-0 text-(--ap-violet)" aria-hidden="true" />
              <span className="min-w-0 flex-1">Account &amp; settings</span>
              <ChevronRight className="size-4 shrink-0 text-(--ap-faint)" aria-hidden="true" />
            </Link>
            <DarkModeRow />
          </SheetGroup>
          <div className="mt-5 overflow-hidden rounded-2xl border border-(--ap-line-2)">
            <button type="button" onClick={() => { onClose(); void signOut(); }} className="flex min-h-12 w-full items-center gap-3 px-3.5 text-left text-[15px] font-semibold text-(--ap-muted) hover:bg-(--ap-line-2)">
              <LogOut className="size-[19px] shrink-0" aria-hidden="true" />
              Sign out
            </button>
          </div>
          {SHOW_PROTOTYPE_CONTROLS && (
            <div className="mt-1 border-t border-(--ap-line-2) pt-3">
              <ModeSwitcher compact />
            </div>
          )}
        </div>
      </MoreSheet>

    </>
  );
}

/** Phone "More" menu as a swipe-to-close bottom sheet (same behaviour as the Applicant / Staff / Client shells). */
function MoreSheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const isClient = useIsClient();
  const titleId = useId();
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const r = requestAnimationFrame(() => body.current?.querySelector<HTMLElement>("a,button")?.focus());
    return () => {
      cancelAnimationFrame(r);
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [open, onClose]);

  if (!isClient) return null;
  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          key={`sheet-${title}`}
          className={`${THEME} fixed inset-0 z-[110] flex items-end min-[768px]:hidden`}
          style={{ background: "rgba(25,12,20,.5)" }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <SwipeSheet
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            onClose={onClose}
            className="max-h-[92dvh] overflow-y-auto overscroll-contain px-4 pb-[calc(20px+env(safe-area-inset-bottom,0px))]"
            header={
              <div className="mt-2.5 mb-3 flex items-center justify-between gap-3">
                <b id={titleId} className="ap-serif text-[22px]">
                  {title}
                </b>
                <button type="button" onClick={onClose} aria-label="Close" className="flex size-10 items-center justify-center rounded-full bg-(--ap-line-2) text-(--ap-ink-2)">
                  <X className="size-[18px]" aria-hidden="true" />
                </button>
              </div>
            }
          >
            <div ref={body}>{children}</div>
          </SwipeSheet>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

/**
 * The app shell, except on this app's own sign-in / invitation / reset pages
 * (/admin/login, /admin/invite/..., etc.), which render bare: no sidebar, top
 * bar, bell, bottom bar or prototype controls. All hooks live in the inner
 * component, so nothing here is conditional.
 */
export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (isAppAuthPath(pathname, "admin")) return <>{children}</>;
  return <AdminReaccept><AdminShellInner>{children}</AdminShellInner></AdminReaccept>;
}

/** Re-acceptance gate: replaces the whole shell (no business hooks run) while a required agreement is pending. */
function AdminReaccept({ children }: { children: React.ReactNode }) {
  const role = useAdminRole();
  return (
    <ReacceptGate app="admin" isOps={role === "ops"} themeClass={ADMIN_THEME}>
      {children}
    </ReacceptGate>
  );
}
