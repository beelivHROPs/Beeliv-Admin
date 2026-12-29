"use client";

/**
 * Clients & Outlets list (HR sees ASSIGNED clients only; the adapter enforces
 * it). Name, outlets, active staff, open vacancies, assigned HR, status.
 * Reuses: SearchField, FilterTabs, StatusChip, EmptyState, PageHeading, Disc
 * (Overview icon tile), Client icons, ClientPageSkeleton / ClientPageError.
 * Layout reflows by container width: table when wide, cards when narrow.
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronRight, Mail, Search, X } from "@/components/applicant/icons";
import { useInboxList } from "@/lib/admin/inbox/hooks";
import { STATUS_CHIP, STATUS_LABEL } from "@/components/admin/inbox/meta";
import { inboxItemHref } from "@/lib/admin/links";
import { Chip, EmptyState, PageHeading } from "@/components/applicant/primitives";
import { ScopeGate, ScopeNote } from "@/components/admin/ScopeNote";
import { useAdminScope } from "@/lib/admin/scope";
import { Disc } from "@/components/admin/overview/Disc";
import { CARD_ITEM, CARD_LIST, ListCard, ListToolbar, useBatch } from "@/components/admin/listKit";
import { ShowMore } from "@/components/admin/ShowMore";
import { AddClientButton } from "@/components/admin/org-records/OrgActions";
import { InviteButton } from "@/components/admin/team-access/InviteButton";
import { Store } from "@/components/client/icons";
import { AdminState, useUrlParams } from "@/components/admin/staff/parts";
import { useClientsList } from "@/lib/admin/clients/hooks";
import { CLIENT_SORTS, type ClientRow, type ClientsPage, type OrgStatus } from "@/lib/admin/clients/types";
import { hrOf, hrPeople, useHrCoverage } from "./ClientHr";
import { useOnboardingLabel } from "@/components/admin/team-access/ClientsNotInvited";
import { NO_HR_LINE, ORG_STATUS_OPTIONS, OrgStatusChip, clientHref, clientTabHref } from "./parts";
import { useLiveOpenJobs } from "./ClientLiveTabs";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { ClientAvatar } from "@/components/client/ClientAvatar";
import "@/components/admin/phone/pa.css";

export function ClientsList() {
  const allClients = useAdminScope().allClients;
  const url = useUrlParams();
  const raw: string = url.get("status");
  const status: "" | OrgStatus = ORG_STATUS_OPTIONS.some((o) => o.key === raw && o.key !== "") ? (raw as OrgStatus) : "";
  const q = url.get("q");
  const sort = CLIENT_SORTS.some((o) => o.value === url.get("sort")) ? url.get("sort") : "name";
  const batch = useBatch([q, status, sort].join("|"));
  const live = useClientsList({ search: q, status, sort, limit: batch.limit });
  const [shown, setShown] = useState<ClientsPage | null>(null);
  if (live.data && live.data !== shown) setShown(live.data);
  const base = live.data ?? shown;
  const hr = useHrCoverage(true);
  const jobs = useLiveOpenJobs("");
  // HR comes from HR coverage, so this list and the HR coverage page always agree. Open jobs: the real jobs list on live.
  const page = base ? { ...base, rows: base.rows.map((r) => ({ ...r, openVacancies: jobs ? jobs.client(r.id) : r.openVacancies, assignedHr: hrOf(hr, r.id), hrNames: (hrPeople(hr, r.id) ?? [{ name: "Not available" }]).map((p) => p.name) })) } : null;

  const [text, setText] = useState(q);
  const phone = useIsPhone();
  const onboarding = useOnboardingLabel();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const onSearch = (v: string) => {
    setText(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => url.set({ q: v.trim() || undefined }), 250);
  };

  // Stage 3 phone (sheet PA_Clients): search, status pills, one card of rows, badge on the right. No add / invite here
  // (invites live on the Add page). Desktop below is untouched.
  if (phone) {
    return (
      <>
        <PageHeading title="Clients and outlets" />
        <div className="pa pa-body" style={{ gap: 12 }}>
          <label className="pa-search">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
            <input type="search" aria-label="Search clients" placeholder="Search client or reference" value={text} onChange={(e) => onSearch(e.target.value)} />
          </label>
          {page && !page.workspaceEmpty ? (
            <div role="group" aria-label="Status" className="pa-pills">
              {ORG_STATUS_OPTIONS.filter((o) => !o.key || page.statusCounts[o.key] > 0).map((o) => (
                <button key={o.key || "all"} type="button" className="pa-pill" aria-pressed={status === o.key} onClick={() => url.set({ status: o.key || undefined })}>{o.label} {page.statusCounts[o.key || "all"]}</button>
              ))}
            </div>
          ) : null}
          {live.status === "error" && !page ? (
            <div className="pa-card"><p className="pa-empty">Clients could not load. Check your connection and try again.</p><div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={live.retry}>Try again</button></div></div>
          ) : !page ? (
            <div className="pa-card" role="status" aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="pa-row"><span className="ap-shimmer size-10 rounded-full" /><span className="flex-1"><span className="ap-shimmer block h-3.5 w-2/5 rounded" /><span className="ap-shimmer mt-2 block h-3 w-3/5 rounded" /></span></div>)}</div>
          ) : page.workspaceEmpty ? (
            <div className="pa-card"><p className="pa-empty">No clients assigned to you yet. They show here once Beeliv Operations assigns you.</p></div>
          ) : page.total === 0 ? (
            <div className="pa-card"><p className="pa-empty">No clients match. Try another name or status.</p></div>
          ) : (
            <>
              <div className="pa-card overflow-hidden">
                {page.rows.map((r) => (
                  <Link key={r.id} href={clientHref(r.id)} className="pa-row">
                    <ClientAvatar name={r.name} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="pa-nm block truncate">{r.name}</span>
                      <span className="pa-sub block truncate">{plural(r.outletsCount, "outlet", "outlets")} · {r.activeStaff} staff{r.assignedHr.primary ? "" : " · No HR"}</span>
                    </span>
                    <OrgStatusChip status={r.status} label={r.status === "onboarding" ? onboarding(r.name) : undefined} />
                  </Link>
                ))}
              </div>
              {page.rows.length < page.total ? <div className="pa-more"><button type="button" className="pa-gbtn" onClick={batch.more}>Show more</button></div> : null}
            </>
          )}
        </div>
      </>
    );
  }

  return (
    <AdminState list status={page ? "ready" : live.status} title="Clients & Outlets" what="your clients" retry={live.retry}>
      {!page ? null : (
        <div>
          <PageHeading title="Clients & outlets" right={<span className="flex flex-wrap items-center gap-2.5 max-[767px]:gap-1"><Link href="/admin/inbox?type=request" className="ap-btn ap-btn-s h-12 gap-2 px-5 text-[15px] font-semibold max-[767px]:h-11 max-[767px]:border-0 max-[767px]:bg-transparent max-[767px]:px-1 max-[767px]:text-(--ap-violet)! max-[767px]:hover:bg-transparent"><Mail className="size-4 max-[767px]:hidden" aria-hidden="true" />Requests</Link><AddClientButton hrefFor={clientHref} /><InviteButton kind="client" /></span>} />
          <ScopeNote />
          {page.workspaceEmpty ? (
            <ScopeGate>
              <div className="ap-card rounded-[20px] p-6 min-[768px]:p-8">
                <EmptyState icon={Store} title="No clients assigned to you yet" description="Clients appear here once Beeliv Operations assigns you to them." />
              </div>
            </ScopeGate>
          ) : (
            <>
              <ListCard title="Clients" summary={`${page.total} ${page.total === 1 ? "client" : "clients"}${allClients ? "" : " assigned to you"}`}>
              <ListToolbar
                tabsLabel="Filter clients by status"
                tabs={ORG_STATUS_OPTIONS.map((o) => ({ key: o.key || "all", label: o.label, count: page.statusCounts[o.key || "all"] }))}
                tab={(status || "all") as string}
                onTab={(k) => url.set({ status: k === "all" ? undefined : k })}
                search={{ value: text, onChange: onSearch, label: "Search clients", placeholder: "Search client, reference or HR" }}
                sort={{ value: sort, options: CLIENT_SORTS, onChange: (v) => url.set({ sort: v === "name" ? undefined : v }) }}
              />
              <div className={`@container transition-opacity ${live.status === "loading" ? "bv-refreshing" : ""}`}>
                {page.total === 0 ? (
                  <div className="py-6">
                    <EmptyState
                      icon={Search}
                      title="No clients match"
                      description="Try a different name, or another status."
                      action={
                        <button
                          type="button"
                          className="ap-btn ap-btn-s ap-btn-sm"
                          onClick={() => {
                            setText("");
                            url.set({ q: undefined, status: undefined });
                          }}
                        >
                          <X className="size-4" aria-hidden="true" /> Clear search and filters
                        </button>
                      }
                    />
                  </div>
                ) : (
                  <>
                    <ClientCards rows={page.rows} />
                    <Cards rows={page.rows} />
                  </>
                )}
              </div>
              <ShowMore shown={page.rows.length} total={page.total} onMore={batch.more} onClear={q || status ? () => { setText(""); url.set({ q: undefined, status: undefined }); } : null} />
              </ListCard>
              <OpenRequests />
            </>
          )}
        </div>
      )}
    </AdminState>
  );
}


const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Desktop client cards (approved DK_XClients board): name, reference, status, three small stats, HR, Open client. */
function ClientCards({ rows }: { rows: ClientRow[] }) {
  const onboarding = useOnboardingLabel();
  const stat = "rounded-[14px] bg-(--ap-tint-soft) px-3.5 py-3 leading-tight";
  return (
    <ul className="hidden grid-cols-2 gap-5 @min-[860px]:grid" aria-label="Clients">
      {rows.map((r) => (
        <li key={r.id} className="ad-clickrow flex min-w-0 cursor-pointer flex-col gap-4 rounded-[20px] border border-(--ap-line) bg-(--ap-surface) p-6">
          <div className="flex min-w-0 items-start gap-3.5">
            <Disc icon={Store} />
            <div className="min-w-0 flex-1 leading-tight">
              <Link href={clientHref(r.id)} className="block truncate text-[16px] font-bold text-(--ap-ink) hover:text-(--ap-violet)" title={r.name}>
                {r.name}
              </Link>
              <span className="mt-1 block truncate text-[13px] text-(--ap-muted)" title={r.reference}>
                {r.reference}
              </span>
            </div>
            <OrgStatusChip status={r.status} label={r.status === "onboarding" ? onboarding(r.name) : undefined} />
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <Link href={clientTabHref(r.id, "staff")} className={`${stat} hover:bg-(--ap-tint)`}>
              <b className="block text-[22px] tabular-nums text-(--ap-ink)">{r.activeStaff}</b>
              <span className="mt-1 block text-[13px] text-(--ap-muted)">Active staff</span>
            </Link>
            <span className={stat}>
              <b className="block text-[22px] tabular-nums text-(--ap-ink)">{r.outletsCount}</b>
              <span className="mt-1 block text-[13px] text-(--ap-muted)">{r.outletsCount === 1 ? "Outlet" : "Outlets"}</span>
            </span>
            <span className={stat}>
              <b className="block text-[22px] tabular-nums text-(--ap-ink)">{r.openVacancies}</b>
              <span className="mt-1 block text-[13px] text-(--ap-muted)">Open jobs</span>
            </span>
          </div>
          <div className="flex min-w-0 items-center justify-between gap-3">
            {r.assignedHr.primary ? (
              <span className="min-w-0 truncate text-[13px] text-(--ap-muted)">HR: {r.hrNames.join(", ")}</span>
            ) : (
              <span className="text-[13px] font-semibold text-(--ap-rose)" title={NO_HR_LINE}>No HR assigned</span>
            )}
            <Link href={clientHref(r.id)} className="flex shrink-0 items-center gap-1 text-[14px] font-bold text-(--ap-violet)">
              Open client <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Desktop: open requests from clients under the cards (approved DK_XClients board). Real client staff requests are
 * Inbox "workforce-request" cases, so this reads the Inbox (live data on live sites), never the sample request list.
 */
function OpenRequests() {
  const inbox = useInboxList();
  const rows = (inbox.data?.cases ?? [])
    .filter((c) => c.category === "workforce-request" && c.status !== "resolved")
    .slice(0, 5);
  if (rows.length === 0) return null;
  return (
    <section className="mt-6 hidden overflow-clip rounded-[20px] border border-(--ap-line) bg-(--ap-surface) min-[860px]:block" aria-labelledby="open-requests-h">
      <div className="flex items-center justify-between border-b border-(--ap-line-2) px-6 py-4">
        <h2 id="open-requests-h" className="text-[17px] font-bold text-(--ap-ink)">Open requests from clients</h2>
        <Link href="/admin/inbox?type=request" className="flex items-center gap-1 text-[14px] font-bold text-(--ap-violet)">
          All requests <ChevronRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
      <ul>
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3.5 border-t border-(--ap-line-2) px-6 py-3.5 first:border-t-0">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-(--ap-warn-soft,#fdf3d7) text-(--ap-warn,#a16207)" aria-hidden="true">
              <Mail className="size-[18px]" />
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <b className="block truncate text-[15px] text-(--ap-ink)">{r.subject}</b>
              <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted)">
                {r.sender.organisation ?? r.sender.name} · {new Date(r.lastActivityAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
              </span>
            </span>
            <Chip tone={STATUS_CHIP[r.status]}>{STATUS_LABEL[r.status]}</Chip>
            <Link href={inboxItemHref(r.id)} className="ap-btn ap-btn-s h-10 px-4 text-[14px] font-semibold">Review</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Cards({ rows }: { rows: ClientRow[] }) {
  const onboarding = useOnboardingLabel();
  // Phone rule: name + status, then one detail line. HR names stay on the client page; only "No HR" is flagged.
  return (
    <ul className={`${CARD_LIST} @min-[860px]:hidden`}>
      {rows.map((r) => (
        <li key={r.id} className={CARD_ITEM}>
          <div className="flex items-center gap-2.5">
            <div className="min-w-0 flex-1 leading-tight">
              <Link href={clientHref(r.id)} className="block truncate text-[15px] font-bold text-(--ap-ink)">
                {r.name}
              </Link>
              <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted) tabular-nums">
                {plural(r.outletsCount, "outlet", "outlets")} · {r.activeStaff} staff · {r.openVacancies} open
                {r.assignedHr.primary ? "" : <b className="font-semibold text-(--ap-rose)"> · No HR assigned</b>}
              </span>
              <span className="mt-1 block"><OrgStatusChip status={r.status} label={r.status === "onboarding" ? onboarding(r.name) : undefined} /></span>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
