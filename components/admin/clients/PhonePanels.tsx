"use client";

/**
 * Stage 3 phone versions of the Client / Outlet section pages, built only from the approved phone pieces (pa.css):
 * pa-card, pa-row (title + one grey line, badge on the right, arrow when it opens), pa-kv label/value rows, pa-cap
 * section labels, pa-search, pa-pills, one main pill at the end. Desktop keeps its own panels.
 */
import Link from "next/link";
import { useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { Can } from "@/components/admin/Can";
import { useBatch } from "@/components/admin/listKit";
import { ShowMore } from "@/components/admin/ShowMore";
import { StaffStatusChip, STAFF_STATUS_OPTIONS, staffHref } from "@/components/admin/staff/parts";
import { VacancyStatusChip } from "@/components/admin/vacancies/parts";
import { StatusChip } from "@/components/client/StatusChip";
import { formatDateTime } from "@/lib/admin/sort";
import { formatDate, formatDateShort } from "@/lib/applicant/time";
import { useVacancies } from "@/lib/admin/vacancies/hooks";
import type { ActivityEntry, ClientDetail, ClientStaffRow } from "@/lib/admin/clients/types";
import { AssignHrButton, useClientHr } from "./ClientHr";
import { useLiveCompliance } from "./ClientLiveTabs";
import { clientRequestsHref, clientVacanciesHref, createVacancyForHref, NO_HR_LINE, OrgStatusChip, outletHref, vacancyHref } from "./parts";
import { WhoCanSignIn } from "./WhoCanSignIn";
import { PaSeg } from "@/components/admin/phone/PaList";
import "@/components/admin/phone/pa.css";

export function Arrow() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="flex-none text-(--ap-muted)">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

function Tile({ d }: { d: string }) {
  return (
    <span className="pa-tile-ic" aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
    </span>
  );
}
const STORE = "M4 20V8l8-4 8 4v12M9 20v-6h6v6";
const BAG = "M4 8h16v12H4zM9 8V5h6v3";
const MAIL = "M4 6h16v12H4zM4 7l8 6 8-6";
const CLOCK = "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2";

function Text({ title, sub }: { title: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="pa-nm block truncate">{title}</span>
      {sub ? <span className="pa-sub block truncate">{sub}</span> : null}
    </span>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="pa-card"><p className="pa-empty">{children}</p></div>;
}

const Cap = ({ children }: { children: React.ReactNode }) => <div className="pa-cap mt-2" style={{ marginBottom: -4 }}>{children}</div>;

/* ---------- Outlets ---------- */
export function PhoneOutlets({ c }: { c: ClientDetail }) {
  if (c.outlets.length === 0) return <Empty>No outlets yet. They appear here once they are set up for this client.</Empty>;
  return (
    <div className="pa-card overflow-hidden">
      {c.outlets.map((o) => (
        <Link key={o.id} href={outletHref(c.id, o.id)} className="pa-row">
          <Tile d={STORE} />
          <Text title={o.name} sub={[`${o.activeStaff} staff`, `${o.openVacancies} open ${o.openVacancies === 1 ? "job" : "jobs"}`, o.assignedHr.primary ? `HR: ${o.assignedHr.primary.name}${o.assignedHr.additional ? ` +${o.assignedHr.additional}` : ""}` : "No HR"].join(" · ")} />
          <OrgStatusChip status={o.status} />
        </Link>
      ))}
    </div>
  );
}

/* ---------- Staff (client and outlet pages) ---------- */
export function PhoneStaff({ staff, outlets }: { staff: ClientStaffRow[]; outlets?: { id: string; name: string }[] }) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [outletId, setOutletId] = useState("");
  const batch = useBatch([q, status, outletId].join("|"));
  if (staff.length === 0) return <Empty>No staff assigned yet. People appear here once they are assigned.</Empty>;
  const needle = q.trim().toLowerCase();
  const inOutlet = staff.filter((s) => !outletId || s.outletId === outletId);
  const rows = inOutlet.filter((s) => (!status || s.status === status) && (!needle || [s.name, s.role, s.reference, s.outlet].some((x) => x.toLowerCase().includes(needle))));
  const statuses = STAFF_STATUS_OPTIONS.filter((o) => !o.key || inOutlet.some((s) => s.status === o.key));
  return (
    <div className="flex flex-col gap-3">
      {/* Status = the sliding bar, outlet = the ONE pill row under it (locked 2026-12-21: never two pill rows). */}
      {statuses.length > 2 ? (
        <PaSeg label="Status" value={status} onChange={setStatus} options={statuses.map((o): [string, string, number] => [o.key, o.label, o.key ? inOutlet.filter((s) => s.status === o.key).length : inOutlet.length])} />
      ) : null}
      {outlets && outlets.length > 1 ? (
        <div role="group" aria-label="Outlet" className="pa-pills">
          <button type="button" className="pa-pill" aria-pressed={!outletId} onClick={() => setOutletId("")}>All outlets {staff.length}</button>
          {outlets.map((o) => (
            <button key={o.id} type="button" className="pa-pill" aria-pressed={outletId === o.id} onClick={() => setOutletId(o.id)}>{o.name} {staff.filter((s) => s.outletId === o.id).length}</button>
          ))}
        </div>
      ) : null}
      <label className="pa-search">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
        <input type="search" aria-label="Search staff" placeholder="Search name, role or reference" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {rows.length === 0 ? (
        <Empty>No staff match. Try a different name, outlet or status.</Empty>
      ) : (
        <>
          <div className="pa-card overflow-hidden">
            {rows.slice(0, batch.limit).map((s) => (
              <Link key={s.id} href={staffHref(s.id)} className="pa-row">
                <AdminAvatar name={s.name} personId={s.id} staffReference={s.reference} size={40} />
                <Text title={s.name} sub={`${s.role} · ${s.outlet}`} />
                <StaffStatusChip status={s.status} />
              </Link>
            ))}
          </div>
          <ShowMore shown={Math.min(batch.limit, rows.length)} total={rows.length} onMore={batch.more} onClear={null} />
        </>
      )}
    </div>
  );
}

/* ---------- Jobs ---------- */
export function PhoneJobs({ clientId, outlet }: { clientId: string; outlet?: { id: string; name: string } }) {
  const live = useVacancies({ search: "", tab: "all", status: "", department: "", clientId, recruiterId: "", sort: "newest", page: 1, pageSize: 50 });
  const all = live.data?.rows ?? [];
  const rows = outlet ? all.filter((v) => v.outlet?.id === outlet.id || v.outlet?.name === outlet.name) : all;
  return (
    <div className="flex flex-col gap-3">
      {live.status === "loading" ? (
        <div className="ap-shimmer h-[160px] rounded-[20px]" role="status" aria-busy="true" aria-label="Loading jobs" />
      ) : live.status === "error" || live.status === "restricted" ? (
        <div className="pa-card"><p className="pa-empty">We could not load the jobs.</p><div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={live.retry}>Try again</button></div></div>
      ) : rows.length === 0 ? (
        <Empty>No jobs yet. They appear here when one is created.</Empty>
      ) : (
        <div className="pa-card overflow-hidden">
          {rows.map((v) => (
            <Link key={v.id} href={vacancyHref(v.id)} className="pa-row">
              <Tile d={BAG} />
              <Text title={v.title} sub={[outlet ? "" : v.outlet?.name ?? "", `${v.openings} ${v.openings === 1 ? "opening" : "openings"}`, `Closes ${formatDateShort(v.closesOn)}`].filter(Boolean).join(" · ")} />
              <VacancyStatusChip status={v.status} />
            </Link>
          ))}
        </div>
      )}
      <div className="pa-card overflow-hidden">
        <Link href={clientVacanciesHref(clientId)} className="pa-row">
          <Tile d={BAG} />
          <Text title="All open jobs" sub="In Recruitment, filtered to this client" />
          <Arrow />
        </Link>
      </div>
      <Can cap="vacancy.create">
        <Link href={createVacancyForHref(clientId, outlet)} className="pa-pbtn mt-1 flex items-center justify-center">New job</Link>
      </Can>
    </div>
  );
}

/* ---------- Activity ---------- */
export function PhoneActivity({ activity }: { activity: ActivityEntry[] }) {
  if (activity.length === 0) return <Empty>No changes recorded yet.</Empty>;
  return (
    <div className="pa-card overflow-hidden">
      {activity.map((a) => (
        <div key={a.id} className="pa-row">
          <Tile d={CLOCK} />
          <Text title={a.action} sub={`${a.actor} · ${formatDateTime(a.at)}`} />
        </div>
      ))}
    </div>
  );
}

/* ---------- Requests ---------- */
export function PhoneRequests({ c }: { c: ClientDetail }) {
  return (
    <div className="pa-card overflow-hidden">
      <Link href={clientRequestsHref(c.name)} className="pa-row">
        <Tile d={MAIL} />
        <Text title="Requests from this client" sub={`Handled in the Inbox, filtered to ${c.name}`} />
        <Arrow />
      </Link>
    </div>
  );
}

/* ---------- Contacts ---------- */
export function PhoneContacts({ c }: { c: ClientDetail }) {
  if (c.contacts.length === 0) return <Empty>No contacts yet.</Empty>;
  return (
    <div className="flex flex-col gap-3">
      <div className="pa-card overflow-hidden">
        {c.contacts.map((k) => (
          <a key={k.id} href={`mailto:${k.email}`} className="pa-row">
            <AdminAvatar name={k.name} size={40} />
            <Text title={k.name} sub={[k.title, k.email, k.phone ?? ""].filter(Boolean).join(" · ")} />
            <Arrow />
          </a>
        ))}
      </div>
      <p className="pa-sub px-1 whitespace-normal!">Phone numbers show only when they are shared with your account.</p>
    </div>
  );
}

/* ---------- Compliance ---------- */
export function PhoneCompliance({ c }: { c: ClientDetail }) {
  const live = useLiveCompliance(c);
  const k = live ? live.value : c.compliance;
  if (live?.state === "loading") return <div className="ap-shimmer h-[120px] rounded-[20px]" role="status" aria-busy="true" aria-label="Loading compliance" />;
  if (live?.state === "error") return <Empty>We couldn&apos;t load staff documents. Check your connection, then try again.</Empty>;
  if (!k) return <Empty>No staff are placed at this client yet, so there are no documents to check.</Empty>;
  return (
    <div className="flex flex-col gap-3">
      <div className="pa-card overflow-hidden">
        <div className="pa-kv"><span>Staff with all documents verified</span><b>{k.verified} of {k.total}</b></div>
        <div className="pa-kv"><span>Documents needing attention</span><b>{k.needAttention}</b></div>
      </div>
      <p className="pa-sub px-1 whitespace-normal!">This only counts staff documents on file.</p>
    </div>
  );
}

/* ---------- Business details (overview) ---------- */
function HrRow({ h }: { h: { id: string; name: string; primary: boolean } }) {
  const { details } = useClientHr();
  const d = details(h.id);
  const line = [d?.email, d?.scope, d?.since ? `since ${formatDate(d.since)}` : ""].filter(Boolean).join(" · ");
  const inner = (
    <>
      <AdminAvatar name={h.name} personId={h.id === "you" ? undefined : h.id} size={40} />
      <Text title={h.name} sub={line || undefined} />
      <StatusChip tone={h.primary ? "plum" : "mute"}>{h.primary ? "HR in charge" : "Also covers"}</StatusChip>
    </>
  );
  return d?.email ? <a href={`mailto:${d.email}`} className="pa-row">{inner}</a> : <div className="pa-row">{inner}</div>;
}

export function PhoneBusiness({ c }: { c: ClientDetail }) {
  const facts: [string, React.ReactNode][] = [
    ["Name", c.name],
    ["Type", c.business.type],
    ["City", c.business.city],
    ["Address", c.business.address],
    ["Reference", c.reference],
    ["Created by", c.createdBy],
    ["Created", formatDateTime(c.createdAt)],
  ];
  return (
    <div className="flex flex-col gap-3">
      <div className="pa-card overflow-hidden">
        {facts.filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="pa-kv"><span>{k}</span><b>{v}</b></div>
        ))}
      </div>

      {c.onboarding ? (
        <>
          <Cap>Onboarding · {c.onboarding.filter((s) => s.done).length} of {c.onboarding.length} done</Cap>
          <div className="pa-card overflow-hidden">
            {c.onboarding.map((s) => (
              <div key={s.id} className="pa-row">
                <Text title={s.label} />
                <StatusChip tone={s.done ? "ok" : "mute"}>{s.done ? "Done" : "Not yet"}</StatusChip>
              </div>
            ))}
          </div>
        </>
      ) : null}

      <Cap>Agreements</Cap>
      {c.agreements.length === 0 ? (
        <Empty>None yet. They show here once the contact acknowledges them.</Empty>
      ) : (
        <div className="pa-card overflow-hidden">
          {c.agreements.map((a) => (
            <div key={a.id} className="pa-row">
              <Text title={a.name} sub={[a.version, a.acknowledgedAt ? formatDateTime(a.acknowledgedAt) : ""].filter(Boolean).join(" · ")} />
              <StatusChip tone={a.acknowledgedAt ? "ok" : "warn"}>{a.acknowledgedAt ? "Acknowledged" : "Not yet"}</StatusChip>
            </div>
          ))}
        </div>
      )}

      <Cap>Assigned HR</Cap>
      {c.hrUsers.length === 0 ? (
        <Empty>{NO_HR_LINE}</Empty>
      ) : (
        <div className="pa-card overflow-hidden">
          {c.hrUsers.map((h) => <HrRow key={h.id} h={h} />)}
        </div>
      )}

      <Cap>Who can sign in</Cap>
      <div className="pa-card" style={{ padding: 14 }}>
        <WhoCanSignIn clientName={c.name} summary={c.accessSummary} />
      </div>

      <AssignHrButton hasHr={c.hrUsers.length > 0} className="pa-gbtn mt-1 w-full" />
    </div>
  );
}
