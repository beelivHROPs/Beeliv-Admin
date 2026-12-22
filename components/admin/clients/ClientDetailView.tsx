"use client";

/**
 * Client page: Overview / Outlets / Staff / Performance / Vacancies / Requests / Contacts /
 * Compliance / Activity. Everything the Invite client wizard collected shows
 * here. Counts and "Staff" stay inside this page (nothing sends the user to the
 * Staff Directory list); a staff row opens that person's own profile, an outlet
 * row opens the outlet page. Unknown rules say "needs Beeliv confirmation".
 * Reuses: Disc, StatusChip, listKit rows (whole-row click), the Staff screens'
 * Card / Facts / DataTable / NeedsConfirmation, EmptyState, ClientPageSkeleton / Error.
 */
import { WhoCanSignIn } from "./WhoCanSignIn";
import { ClientPerformance } from "./ClientPerformance";
import { useOnboardingLabel } from "@/components/admin/team-access/ClientsNotInvited";
import { useLiveActivity, useLiveCompliance, useLiveContacts, useLiveOpenJobs } from "./ClientLiveTabs";
import { Can } from "@/components/admin/Can";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ClientAvatar } from "@/components/client/ClientAvatar";
import "@/components/admin/phone/pa.css";
import { useId } from "react";
import { useIsPhone } from "@/components/applicant/motion";
import { ActionsMenu } from "@/components/admin/applicants/ActionsMenu";
import { ClientAdminMenu } from "@/components/admin/org-records/OrgActions";
import { Disc } from "@/components/admin/overview/Disc";
import { BODY_ROW, CARD_ITEM, CARD_LIST, HEAD_ROW, TABLE_CARD, TH } from "@/components/admin/listKit";
import { PD_CTA, PhoneAction, PhoneDetailHead, PhoneFacts, PhoneMore, PhoneStickyAction } from "@/components/admin/PhoneDetail";
import { AdminState, Card, Facts, NeedsConfirmation, useUrlParams } from "@/components/admin/staff/parts";
import { Briefcase, Check, ChevronRight, Mail, MapPin, Plus, Users } from "@/components/applicant/icons";
import { EmptyState } from "@/components/applicant/primitives";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { CardLink, DetailBack, DetailHeader, DetailTile, DK_PRIMARY, PrimaryInner, RailCard, RailRow, StatCard } from "@/components/admin/detail/DetailKit";
import { CARD } from "@/components/applicant/SectionCard";
import { Store } from "@/components/client/icons";
import { StatusChip } from "@/components/client/StatusChip";
import { formatDateTime } from "@/lib/admin/sort";
import { useClient } from "@/lib/admin/clients/hooks";
import type { ClientDetail } from "@/lib/admin/clients/types";
import { AssignHrButton, ClientHrProvider, hrOf, hrPeople, useHrCoverage } from "./ClientHr";
import { PhoneBusiness, PhoneCompliance, PhoneContacts, PhoneOutlets, PhoneRequests } from "./PhonePanels";
import { ActivityPanel, AssignedHrCard, OrgStaffPanel, PageTabs, VacanciesPanel } from "./OrgPanels";
import { CLIENTS_HREF, clientRequestsHref, clientVacanciesHref, createVacancyForHref, NoHrChip, OrgStatusChip, OrgStatusPill, outletHref } from "./parts";

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "outlets", label: "Outlets" },
  { key: "staff", label: "Staff" },
  { key: "performance", label: "Performance" },
  { key: "vacancies", label: "Vacancies" },
  { key: "requests", label: "Requests" },
  { key: "contacts", label: "Contacts" },
  { key: "compliance", label: "Compliance" },
  { key: "activity", label: "Activity" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

export function ClientDetailView({ id }: { id: string }) {
  const live = useClient(id);
  const url = useUrlParams();
  const tabId = useId();
  const raw = url.get("tab");
  const tab: TabKey = TABS.some((t) => t.key === raw) ? (raw as TabKey) : "overview";
  const setTab = (k: TabKey) => url.set({ tab: k === "overview" ? undefined : k });

  return (
    <AdminState status={live.status === "empty" ? "ready" : live.status} title="Client" what="this client" retry={live.retry}>
      <DetailBack href={CLIENTS_HREF} label="Clients & outlets" />
      {live.status === "empty" || !live.data ? (
        <div className={`${CARD} p-6 min-[768px]:p-8`}>
          <EmptyState icon={Store} title="Client not found" description="This client does not exist or is not assigned to you." />
        </div>
      ) : (
        <Body c={live.data} tab={tab} tabId={tabId} setTab={setTab} />
      )}
    </AdminState>
  );
}

/** The HR shown everywhere on this page comes from HR coverage, the same source as the HR coverage page. */
function Body({ c, ...rest }: { c: ClientDetail; tab: TabKey; tabId: string; setTab: (k: TabKey) => void }) {
  const hr = useHrCoverage(true);
  // Live: contacts are this client's users from Team & Access (sample data keeps its own).
  const liveContacts = useLiveContacts(c.id, c.name);
  // Live: open-job counts from the real jobs list (the record itself has none).
  const jobs = useLiveOpenJobs(c.id);
  const withHr: ClientDetail = {
    ...c, contacts: liveContacts ?? c.contacts, assignedHr: hrOf(hr, c.id), hrUsers: hrPeople(hr, c.id) ?? [],
    openVacancies: jobs ? jobs.total : c.openVacancies,
    outlets: c.outlets.map((o) => ({ ...o, assignedHr: hrOf(hr, c.id, o.id), openVacancies: jobs ? jobs.outlet(o.id) : o.openVacancies })),
  };
  return (
    <ClientHrProvider live={hr} clientId={c.id}>
      <PageBody c={withHr} {...rest} />
    </ClientHrProvider>
  );
}

function PageBody({ c, tab, tabId, setTab }: { c: ClientDetail; tab: TabKey; tabId: string; setTab: (k: TabKey) => void }) {
  const router = useRouter();
  const onboarding = useOnboardingLabel();
  const statusLabel = c.status === "onboarding" ? onboarding(c.name) : undefined;
  const phone = useIsPhone();
  // Desktop board (DK_XClientDetail) calls vacancies "Jobs"; phones keep their labels.
  const tabs = phone ? [...TABS] : TABS.map((t) => (t.key === "vacancies" ? { ...t, label: "Jobs" } : t));
  const panel = {
    overview: <Overview c={c} go={setTab} />,
    outlets: <Outlets c={c} />,
    performance: <ClientPerformance clientId={c.id} />,
    staff: <OrgStaffPanel staff={c.staff} outlets={c.outlets.map((o) => ({ id: o.id, name: o.name }))} />,
    vacancies: <VacanciesPanel clientId={c.id} />,
    requests: <Requests c={c} />,
    contacts: <Contacts c={c} />,
    compliance: <Compliance c={c} />,
    activity: <ClientActivity c={c} />,
  }[tab];
  const params = useSearchParams();
  const pathname = usePathname();
  // Stage 3 phone (sheet PA_Client): logo, name, type · city, ONE status; three numbers; one row per section, each its
  // own page (?tab=<section>); ONE primary action at the end. Desktop below is untouched.
  if (phone) {
    const label: Record<TabKey, string> = { overview: "Business details", outlets: "Outlets", staff: "Staff", performance: "Performance", vacancies: "Jobs", requests: "Requests", contacts: "Contacts", compliance: "Compliance", activity: "Activity" };
    const rawTab = params.get("tab");
    const open = (k: TabKey) => router.push(`${pathname}?tab=${k}`, { scroll: true });
    if (rawTab && TABS.some((t) => t.key === rawTab)) {
      const phonePanel: Partial<Record<TabKey, React.ReactNode>> = { overview: <PhoneBusiness c={c} />, outlets: <PhoneOutlets c={c} />, requests: <PhoneRequests c={c} />, contacts: <PhoneContacts c={c} />, compliance: <PhoneCompliance c={c} /> };
      return (
        <div className="pa pa-body" style={{ gap: 12 }}>
          <div><h1 className="pa-h1 text-[24px]!">{label[rawTab as TabKey]}</h1><p className="pa-sub mt-1">{c.name}</p></div>
          <div className="min-w-0">{phonePanel[rawTab as TabKey] ?? panel}</div>
        </div>
      );
    }
    const sub: Record<TabKey, string> = {
      overview: [c.business.type, c.business.city, c.reference].filter(Boolean).join(" · "),
      outlets: c.outlets.length ? c.outlets.map((o) => o.name).join(", ") : "No outlets yet",
      staff: `${c.activeStaff} placed`,
      performance: "Attendance and client feedback",
      vacancies: `${c.openVacancies} open`,
      requests: "Staff requests from this client",
      contacts: c.contacts.length ? `${c.contacts.length} ${c.contacts.length === 1 ? "person" : "people"}` : "None yet",
      compliance: c.compliance ? `${c.compliance.verified} of ${c.compliance.total} documents verified` : "Agreements and sign-in",
      activity: c.activity.length ? `${c.activity.length} updates` : "No activity yet",
    };
    const ICON: Record<TabKey, React.ReactNode> = {
      overview: <path d="M4 20V8l8-4 8 4v12M9 20v-6h6v6" />,
      outlets: <path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" />,
      staff: <path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a6.5 6.5 0 0 1 3.5 6" />,
      performance: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
      vacancies: <path d="M4 8h16v12H4zM9 8V5h6v3" />,
      requests: <path d="M4 6h16v12H4zM4 7l8 6 8-6" />,
      contacts: <path d="M5 4h14v16H5zM12 11a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8 17a4 4 0 0 1 8 0" />,
      compliance: <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6zM9 12l2 2 4-4" />,
      activity: <path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2" />,
    };
    const nums: { k: TabKey; value: number; label: string }[] = [
      { k: "outlets", value: c.outletsCount, label: c.outletsCount === 1 ? "Outlet" : "Outlets" },
      { k: "staff", value: c.activeStaff, label: "Staff" },
      { k: "vacancies", value: c.openVacancies, label: c.openVacancies === 1 ? "Open job" : "Open jobs" },
    ];
    const tone = c.status === "active" ? "ok" : c.status === "onboarding" || c.status === "invited" ? "wn" : "mu";
    return (
      <div className="pa pa-body" style={{ gap: 12 }}>
        <div className="flex flex-col items-center gap-1 text-center">
          <ClientAvatar name={c.name} size={84} />
          <h1 className="pa-h1 mt-2 text-[24px]!">{c.name}</h1>
          <span className="text-[14px] text-(--ap-muted)">{[c.business.type, c.business.city, sinceText(c.createdAt)].filter(Boolean).join(" · ")}</span>
          <span className="mt-1.5 flex flex-wrap justify-center gap-1.5">
            <span className={`pa-chip ${tone}`}><span className="pa-dot" aria-hidden="true" />{statusLabel ?? (c.status.charAt(0).toUpperCase() + c.status.slice(1))}</span>
            {!c.assignedHr.primary ? <span className="pa-chip ro"><span className="pa-dot" aria-hidden="true" />No HR</span> : null}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {nums.map((n) => (
            <button key={n.k} type="button" onClick={() => open(n.k)} className="pa-card p-3 text-center">
              <b className="block text-[22px] leading-tight text-(--ap-ink) tabular-nums">{n.value}</b>
              <span className="pa-sub block whitespace-normal!">{n.label}</span>
            </button>
          ))}
        </div>
        <div className="pa-card overflow-hidden">
          {TABS.map((t) => (
            <button key={t.key} type="button" onClick={() => open(t.key)} className="pa-row w-full text-left">
              <span className="pa-tile-ic" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{ICON[t.key]}</svg></span>
              <span className="min-w-0 flex-1"><span className="pa-nm block truncate text-[15px]!">{label[t.key]}</span><span className="pa-sub block truncate">{sub[t.key]}</span></span>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="flex-none text-(--ap-muted)"><path d="M9 6l6 6-6 6" /></svg>
            </button>
          ))}
        </div>
        <Can cap="vacancy.create">
          <div className="pa-foot pa-foot-bare"><Link href={createVacancyForHref(c.id)} className="pa-pbtn flex items-center justify-center">New job</Link></div>
        </Can>
      </div>
    );
  }

  return (
    <div>
      {/* Phones: cover, one status, Requests / Vacancies, a short counted list, ONE sticky primary action. */}
      <PhoneDetailHead
        backHref={CLIENTS_HREF}
        backLabel="Clients"
        visual={{ kind: "icon", icon: <Store aria-hidden="true" /> }}
        title={c.name}
        status={<OrgStatusPill status={c.status} label={statusLabel} />}
        line={`${c.business.type} · ${c.business.city}`}
        actions={
          <>
            <PhoneAction href={clientRequestsHref(c.name)} label="Requests" />
            <PhoneAction href={clientVacanciesHref(c.id)} label="Vacancies" />
          </>
        }
      />
      <PhoneFacts
        title="Client"
        rows={[
          { label: "Outlets", value: String(c.outletsCount) },
          { label: "Active staff", value: String(c.activeStaff) },
          { label: "Open vacancies", value: String(c.openVacancies) },
          { label: "Assigned HR", value: c.assignedHr.primary?.name ?? "Not assigned" },
          { label: "Address", value: c.business.address },
        ]}
      />
      <Can cap="vacancy.create">
        <PhoneStickyAction>
          <Link href={createVacancyForHref(c.id)} className={PD_CTA}>
            Create vacancy
          </Link>
        </PhoneStickyAction>
      </Can>
      {/* Desktop and tablet (approved DETAIL board): tile, name + status, one line, ONE plum primary. */}
      <DetailHeader
        visual={<DetailTile icon={Store} />}
        title={c.name}
        status={
          <>
            <OrgStatusChip status={c.status} label={statusLabel} />
            {!c.assignedHr.primary ? <NoHrChip /> : null}
          </>
        }
        line={[c.business.type, c.business.city, sinceText(c.createdAt), c.reference].filter(Boolean).join(" · ")}
        actions={
          <>
            <span data-admin-detail="" hidden />
            <AssignHrButton hasHr={!!c.assignedHr.primary} className="dk-gb" />
            <ActionsMenu
              items={[
                { label: "View requests", onSelect: () => router.push(clientRequestsHref(c.name)) },
                { label: "View open vacancies", onSelect: () => router.push(clientVacanciesHref(c.id)) },
              ]}
            />
            <ClientAdminMenu client={c} />
            <Can cap="vacancy.create">
              <Link href={createVacancyForHref(c.id)} className={DK_PRIMARY}>
                <PrimaryInner label="New job" icon={Plus} />
              </Link>
            </Can>
          </>
        }
      />
      <PhoneMore title="More details">
        <PageTabs line label="Client sections" tabs={tabs} value={tab} onChange={setTab} idBase={tabId} />
        <div id={`${tabId}-panel`} role="tabpanel" aria-labelledby={`${tabId}-${tab}`}>
          {panel}
        </div>
      </PhoneMore>
    </div>
  );
}

function Overview({ c, go }: { c: ClientDetail; go: (k: TabKey) => void }) {
  const done = c.onboarding?.filter((s) => s.done).length ?? 0;
  const tiles: { icon: typeof Store; label: string; value: number; tab: TabKey }[] = [
    { icon: Store, label: "Outlets", value: c.outletsCount, tab: "outlets" },
    { icon: Users, label: "Active staff", value: c.activeStaff, tab: "staff" },
    { icon: Briefcase, label: "Open vacancies", value: c.openVacancies, tab: "vacancies" },
  ];
  return (
    <div className="@container flex flex-col gap-4 min-[768px]:gap-[22px]">
      {/* Desktop (approved DETAIL board): the numbers as stat cards, then outlets and contacts side by side. */}
      <div className="dk-stats max-[767px]:hidden">
        {/* Board order. Attendance and Payroll cards are left out: this record has no attendance rate or payroll figure. */}
        <StatCard label="Active staff" value={c.activeStaff} onClick={() => go("staff")} aria={`${c.activeStaff} active staff. Open staff`} />
        <StatCard label="Open jobs" value={c.openVacancies} href={clientVacanciesHref(c.id)} aria={`${c.openVacancies} open jobs. Open the list`} />
      </div>
      <div className="grid grid-cols-1 gap-[22px] max-[767px]:hidden min-[1100px]:grid-cols-2 min-[1100px]:items-start">
        <RailCard
          title={
            <>
              Outlets <span className="text-[14px] font-semibold text-(--ap-faint)">{c.outlets.length}</span>
            </>
          }
          action={<CardLink onClick={() => go("outlets")}>Manage</CardLink>}
        >
          {c.outlets.length === 0 ? (
            <p className="dk-row dk-sub">No outlets yet.</p>
          ) : (
            c.outlets.slice(0, 4).map((o) => (
              <RailRow key={o.id} icon={MapPin} title={o.name} sub={`${o.activeStaff} staff · ${o.openVacancies} open ${o.openVacancies === 1 ? "job" : "jobs"}`} href={outletHref(c.id, o.id)} />
            ))
          )}
        </RailCard>
        <RailCard title="Client contacts" action={c.contacts.length > 0 ? <CardLink onClick={() => go("contacts")}>All</CardLink> : null}>
          {c.contacts.length === 0 ? (
            <p className="dk-row dk-sub">No contacts yet.</p>
          ) : (
            c.contacts.slice(0, 4).map((k) => <RailRow key={k.id} visual={<AdminAvatar name={k.name} size={42} />} title={k.name} sub={k.title} />)
          )}
        </RailCard>
      </div>
      <div className="grid grid-cols-1 gap-3 min-[768px]:hidden @min-[560px]:grid-cols-3">
        {tiles.map((t) => {
          const cls = "ap-card ap-card-hover flex items-center gap-3 rounded-[20px] p-4 text-left";
          const inner = (
            <>
              <Disc icon={t.icon} />
              <span>
                <b className="block text-[17px] tabular-nums">{t.value}</b>
                <span className="text-[13px] text-(--ap-muted)">{t.label}</span>
              </span>
            </>
          );
          // Open vacancies leads to the real open list for this client.
          return t.tab === "vacancies" ? (
            <Link key={t.label} href={clientVacanciesHref(c.id)} className={cls}>
              {inner}
            </Link>
          ) : (
            <button key={t.label} type="button" onClick={() => go(t.tab)} className={cls}>
              {inner}
            </button>
          );
        })}
      </div>
      {/* Desktop: the header line already carries type, city, since and reference (board); phones keep the facts. */}
      <div className="min-[768px]:hidden">
      <Card title="Business details">
        <Facts
          items={[
            { label: "Name", value: c.name },
            { label: "Type", value: c.business.type },
            { label: "City", value: c.business.city },
            { label: "Address", value: c.business.address },
            { label: "Status", value: <OrgStatusChip status={c.status} /> },
            { label: "Reference", value: c.reference },
            { label: "Created by", value: c.createdBy },
            { label: "Created", value: formatDateTime(c.createdAt) },
          ]}
        />
      </Card>
      </div>
      {c.onboarding ? (
        <Card title="Onboarding" right={<span className="text-[13px] text-(--ap-muted)">{done} of {c.onboarding.length} done</span>}>
          <ul className="flex flex-col gap-2">
            {c.onboarding.map((s) => (
              <li key={s.id} className="flex items-center gap-2.5 text-[14px]">
                <span aria-hidden="true" className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${s.done ? "border-(--ap-violet) bg-(--ap-violet) text-white" : "border-(--ap-line) text-transparent"}`}>
                  <Check className="size-3" />
                </span>
                <span className={s.done ? "text-(--ap-ink)" : "text-(--ap-muted)"}>{s.label}</span>
                <span className="sr-only">{s.done ? "(done)" : "(not yet)"}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <Card title="Agreements acknowledged">
        {c.agreements.length === 0 ? (
          <p className="text-[14px] text-(--ap-muted)">None yet. They show here once the contact acknowledges them.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {c.agreements.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px]">
                <b>{a.name}</b>
                <span className="text-(--ap-muted)">{a.version}</span>
                {a.acknowledgedAt ? <span className="text-(--ap-muted)">acknowledged {formatDateTime(a.acknowledgedAt)}</span> : <StatusChip tone="warn">Not yet</StatusChip>}
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3">
          <NeedsConfirmation></NeedsConfirmation>
        </div>
      </Card>
      <div className="grid grid-cols-1 gap-4 @min-[760px]:grid-cols-2">
        <AssignedHrCard hrUsers={c.hrUsers} history={c.hrHistory} what="client" />
        <Card title="Who can sign in">
          <WhoCanSignIn clientName={c.name} summary={c.accessSummary} />
        </Card>
      </div>
    </div>
  );
}

/** "client since March 2026" from when the record was created. */
function sinceText(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `client since ${d.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}`;
}

function Outlets({ c }: { c: ClientDetail }) {
  if (c.outlets.length === 0)
    return (
      <Card title="Outlets">
        <EmptyState icon={Store} title="No outlets yet" description="Outlets appear here once they are set up for this client." />
      </Card>
    );
  const COLS = "grid-cols-[minmax(0,1.3fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_24px]";
  const staffText = (n: number, v: number) => `${n} active staff · ${v} open ${v === 1 ? "vacancy" : "vacancies"}`;
  return (
    <Card title="Outlets">
      <div className="@container">
        <div role="table" aria-label="Outlets" className={`${TABLE_CARD} hidden @min-[860px]:block`}>
          <div role="row" className={`grid ${COLS} items-end gap-x-4 ${HEAD_ROW} ${TH}`}>
            <span role="columnheader">Outlet</span>
            <span role="columnheader">Address / city</span>
            <span role="columnheader">Staff and vacancies</span>
            <span role="columnheader">Status / HR</span>
            <span role="columnheader" className="sr-only">Open</span>
          </div>
          {c.outlets.map((o) => (
            <div key={o.id} role="row" className={`grid ${COLS} items-center gap-x-4 ${BODY_ROW} min-h-[64px]`}>
              <div role="cell" className="min-w-0 leading-tight">
                <Link href={outletHref(c.id, o.id)} className="block truncate text-[15px] font-bold text-(--ap-ink) hover:text-(--ap-violet)">
                  {o.name}
                </Link>
                <span className="mt-0.5 block truncate text-[12px] text-(--ap-faint)">{o.reference}</span>
              </div>
              <div role="cell" className="min-w-0 leading-tight text-[14px]">
                <span className="block truncate" title={o.address}>{o.address}</span>
                <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted)">{o.city}</span>
              </div>
              <div role="cell" className="min-w-0 text-[14px] leading-tight">
                <Link href={outletHref(c.id, o.id, "staff")} className="block truncate font-bold text-(--ap-violet) tabular-nums">
                  {o.activeStaff} active staff
                </Link>
                <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted)">{o.openVacancies} open {o.openVacancies === 1 ? "vacancy" : "vacancies"}</span>
              </div>
              <div role="cell" className="min-w-0">
                <OrgStatusChip status={o.status} />
                {o.assignedHr.primary ? (
                  <span className="mt-1 block truncate text-[12px] text-(--ap-muted)">
                    HR: {o.assignedHr.primary.name}
                    {o.assignedHr.additional ? ` +${o.assignedHr.additional}` : ""}
                  </span>
                ) : (
                  <span className="mt-1 block">
                    <NoHrChip />
                  </span>
                )}
              </div>
              <span role="cell" className="text-(--ap-faint)">
                <ChevronRight className="size-4" aria-hidden="true" />
              </span>
            </div>
          ))}
        </div>
        <ul className={`${CARD_LIST} @min-[860px]:hidden`}>
          {c.outlets.map((o) => (
            <li key={o.id} className={CARD_ITEM}>
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1 leading-tight">
                  <Link href={outletHref(c.id, o.id)} className="block truncate text-[15px] font-bold text-(--ap-ink)">
                    {o.name}
                  </Link>
                  <span className="block truncate text-[13px] text-(--ap-muted)">{o.address}, {o.city}</span>
                </div>
                <OrgStatusChip status={o.status} />
              </div>
              <p className="mt-2 truncate text-[13px] text-(--ap-muted) tabular-nums">{staffText(o.activeStaff, o.openVacancies)}</p>
              <p className="mt-0.5 truncate text-[12px] text-(--ap-muted)">
                HR: {o.assignedHr.primary?.name ?? "Unassigned"}
                {o.assignedHr.additional ? ` +${o.assignedHr.additional}` : ""}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function Requests({ c }: { c: ClientDetail }) {
  return (
    <Card title="Requests">
      <p className="mb-4 text-[14px] leading-snug text-(--ap-ink-2)">Staffing requests this client has sent to Beeliv are handled in Client Requests, filtered to {c.name}.</p>
      <Link href={clientRequestsHref(c.name)} className="ap-btn ap-btn-p h-11 px-5 text-[15px] font-semibold text-white!">
        Open requests for this client
      </Link>
    </Card>
  );
}

function Contacts({ c }: { c: ClientDetail }) {
  return (
    <Card title="Contacts">
      <div className="mb-4">
        <NeedsConfirmation> Phone numbers show only when they are shared with your account.</NeedsConfirmation>
      </div>
      <Facts
        items={c.contacts.map((k) => ({
          label: k.title,
          value: (
            <span className="block">
              <b>{k.name}</b>
              <span className="mt-0.5 flex items-center gap-1.5 break-all text-(--ap-muted)">
                <Mail className="size-3.5 shrink-0" aria-hidden="true" /> {k.email}
              </span>
              <span className="text-(--ap-muted)">{k.phone ?? "Phone not recorded"}</span>
            </span>
          ),
        }))}
      />
    </Card>
  );
}

function ClientActivity({ c }: { c: ClientDetail }) {
  const live = useLiveActivity(c);
  if (live?.state === "loading") return <div className="ap-shimmer h-[160px] rounded-2xl" role="status" aria-busy="true" aria-label="Loading activity" />;
  return <ActivityPanel activity={live ? live.items : c.activity} />;
}

function Compliance({ c }: { c: ClientDetail }) {
  const live = useLiveCompliance(c);
  const k = live ? live.value : c.compliance;
  return (
    <Card title="Compliance">
      {live?.state === "loading" ? (
        <div className="ap-shimmer h-[64px] rounded-xl" role="status" aria-busy="true" aria-label="Loading compliance" />
      ) : live?.state === "error" ? (
        <p className="text-[14px] text-(--ap-muted)">We couldn&apos;t load staff documents. Check your connection, then try again.</p>
      ) : k ? (
        <Facts items={[{ label: "Staff with all documents verified", value: `${k.verified} of ${k.total}` }, { label: "Documents needing attention", value: String(k.needAttention) }]} />
      ) : (
        <p className="text-[14px] text-(--ap-muted)">No staff are placed at this client yet, so there are no documents to check.</p>
      )}
      <div className="mt-4">
        <NeedsConfirmation> This only counts staff documents on file.</NeedsConfirmation>
      </div>
    </Card>
  );
}
