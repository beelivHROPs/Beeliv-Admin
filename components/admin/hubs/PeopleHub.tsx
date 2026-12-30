"use client";

/**
 * People hub: one place for applicants, the talent pool and staff.
 * Chips choose the view (Applicants / Talent pool / Staff / All). Each chip shows
 * the EXISTING list screen unchanged (imported, not copied); only its own page title
 * is hidden here because this page already has one. "All" is a small search across
 * the three existing services. Rows link to the existing profile pages.
 * Applicants arrive by self-registration, so the only action is Invite staff: it is the header's one primary button on the Staff view
 * and sits in the "..." menu on the other views (HR officers do not have it at all).
 */
import Link from "next/link";
import { useAuthLive } from "@/lib/ui/auth-live";
import { useRef, useState } from "react";
import { ApplicantsList } from "@/components/admin/applicants/ApplicantsList";
import { InitialsAvatar } from "@/components/admin/applicants/parts";
import { PhoneApplicants } from "@/components/admin/applicants/PhoneApplicants";
import "@/components/admin/phone/pa.css";
import { useUrlParams } from "@/components/admin/applicants/url";
import { DeskScopeProvider, ListCard, ListTabs, PhoneScopeProvider, PhoneScopeSlot, useDeskScope } from "@/components/admin/listKit";
import { BulkInviteButton, StaffDirectory } from "@/components/admin/staff/StaffDirectory";
import { staffHref } from "@/components/admin/staff/parts";
import { TalentPoolList } from "@/components/admin/talent-pool/TalentPoolList";
import { InviteButton } from "@/components/admin/team-access/InviteButton";
import { Award as Star, ChevronRight, Search, FileText } from "@/components/applicant/icons";
import { useIsPhone } from "@/components/applicant/motion";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { UserPlus } from "@/components/client/icons";
import { EmptyState } from "@/components/applicant/primitives";
import { AdminPageHeader, DeskPills, MoreMenu } from "@/components/admin/standard";
import { InviteSheet } from "@/components/admin/team-access/InviteSheets";
import { useCan } from "@/lib/admin/role-access";
import { ScopeGate, ScopeNote } from "@/components/admin/ScopeNote";
import { SearchBar } from "@/components/shared/search/SearchCard";
import { applicantHref } from "@/lib/admin/links";
import { useApplicantsList } from "@/lib/admin/applicants/hooks";
import { useStaffList } from "@/lib/admin/staff/hooks";
import { useTalentPool } from "@/lib/admin/talent-pool/hooks";

type View = "all" | "applicants" | "pool" | "staff";
const VIEWS: { key: View; label: string }[] = [
  { key: "all", label: "All" },
  { key: "applicants", label: "Applicants" },
  { key: "pool", label: "Talent pool" },
  { key: "staff", label: "Staff" },
];

/** Hides the embedded list's own page title (this hub supplies the title). */
const HIDE_INNER_TITLE = "[&_div:has(>div>h1.ap-pagehead-title)]:hidden";

export function PeopleHub() {
  return <PreviewPeopleHub live={useAuthLive()} />;
}

/** Live: only views with REAL data (Applicants from submitted applications, Staff from org records). Talent pool and
 *  "All" return when the talent-pool backend exists; they are never filled with sample people. */
const LIVE_VIEWS: View[] = ["all", "applicants", "staff"];

function PreviewPeopleHub({ live }: { live: boolean }) {
  const url = useUrlParams();
  const raw = url.get("view");
  const views = live ? VIEWS.filter((v) => LIVE_VIEWS.includes(v.key)) : VIEWS;
  const phone = useIsPhone();
  // Desktop opens on "All" like the approved People board; phones keep Applicants first.
  const view: View = views.some((v) => v.key === raw) ? (raw as View) : phone ? "applicants" : "all";

  function choose(k: View) {
    // Each list keeps its own filters in the URL, so switching starts clean.
    window.history.replaceState(null, "", `${window.location.pathname}?view=${k}`);
  }

  const canInvite = useCan("invitations.manage");
  const [inviting, setInviting] = useState(false);

  // Phones: one tab row with the count INSIDE each tab, shown under the search card (see PhoneScopeSlot).
  const aPage = useApplicantsList({ search: "", tab: "all", stage: "", vacancyId: "", clientId: "", recruiterId: "", sort: "newest", page: 1, pageSize: 1 }).data;
  const pPage = useTalentPool({ search: "", tab: "all", skill: "", department: "", location: "", lastContact: "", sort: "newest", page: 1, pageSize: 1 }).data;
  const sPage = useStaffList({ search: "", clientId: "", outletId: "", department: "", role: "", status: "", sort: "name", page: 1, pageSize: 1 }).data;
  const nA = aPage?.total;
  const nP = live ? undefined : pPage?.total;
  const nS = sPage?.total;
  const phoneTabs = <ListTabs label="Choose who to show" tabs={views.map((v) => ({ ...v, count: v.key === "applicants" ? nA : v.key === "pool" ? nP : v.key === "staff" ? nS : nA !== undefined && nP !== undefined && nS !== undefined ? nA + nP + nS : undefined }))} value={view} onChange={choose} />;

  const allCount = nA !== undefined && nS !== undefined && (live || nP !== undefined) ? nA + nS + (nP ?? 0) : undefined;
  const deskPills = (
    <DeskPills
      label="Choose who to show"
      pills={views.map((v) => ({ key: v.key, label: v.label, count: v.key === "applicants" ? nA : v.key === "pool" ? nP : v.key === "staff" ? nS : allCount, active: view === v.key, onClick: () => choose(v.key) }))}
    />
  );

  // Stage 3 phone (sheet PA_People): one segment bar, Staff first, then the approved phone list for that view.
  // No invite buttons here on phone (invites live on the Add page). Talent pool = the Applicants "Talent pool" stage
  // (real data on live). Desktop below is untouched.
  if (phone) {
    const pv: "staff" | "applicants" | "pool" = raw === "pool" || (raw === "applicants" && url.get("stage") === "talent-pool") ? "pool" : raw === "applicants" ? "applicants" : "staff";
    const go = (k: typeof pv) => window.history.replaceState(null, "", `${window.location.pathname}?view=${k === "pool" ? "applicants&stage=talent-pool" : k}`);
    const seg: { key: typeof pv; label: string; n?: number }[] = [
      { key: "staff", label: "Staff", n: nS },
      { key: "applicants", label: "Applicants", n: nA },
      { key: "pool", label: "Talent pool", n: aPage?.tabCounts["talent-pool"] },
    ];
    return (
      <div>
        <AdminPageHeader title="People" summary={<ScopeNote className="" />} />
        <ScopeGate>
          <div className="pa" style={{ marginBottom: 12 }}>
            <div className="pa-seg" role="group" aria-label="Choose who to show">
              {seg.map((t) => (
                <button key={t.key} type="button" aria-pressed={pv === t.key} onClick={() => go(t.key)}>{t.label}{t.n !== undefined ? ` ${t.n}` : ""}</button>
              ))}
            </div>
          </div>
          {pv === "staff" ? <div className={HIDE_INNER_TITLE}><StaffDirectory /></div> : <PhoneApplicants />}
        </ScopeGate>
      </div>
    );
  }

  return (
    <div>
      <AdminPageHeader
        title="People"
        summary={<ScopeNote className="" />}
        primary={view === "staff" || (!phone && canInvite) ? <span className="flex flex-wrap items-center gap-2.5">{phone ? null : <BulkInviteButton />}<InviteButton kind="staff" /></span> : undefined}
        more={phone && view !== "staff" && canInvite ? <MoreMenu label="More: people actions" sections={[{ items: [{ key: "invite-staff", label: "Invite staff", icon: UserPlus, onSelect: () => setInviting(true) }] }]} /> : undefined}
      />
      {inviting ? <InviteSheet kind="staff" onClose={() => setInviting(false)} /> : null}
      <ScopeGate>
        {!phone ? (
          <SummaryCards
            onSee={choose}
            applicants={aPage ? { total: aPage.total, note: `${aPage.tabCounts.new} new to review` } : null}
            pool={!live && pPage ? { total: pPage.total, note: `${pPage.openVacancies.length} open ${pPage.openVacancies.length === 1 ? "job" : "jobs"} to match` } : null}
            staff={sPage ? { total: sPage.total, note: `${sPage.statusCounts["on-leave"]} on leave · ${sPage.statusCounts.suspended} suspended` } : null}
          />
        ) : null}
        <PhoneScopeProvider value={phoneTabs}>
          {/* Desktop and tablet: the search comes first, then ONE pill row (All first, counts inside) which each list shows under its search field. */}
          <DeskScopeProvider value={deskPills}>
            {view === "all" ? (
              <AllPeople onSee={choose} live={live} />
            ) : (
              <div className={HIDE_INNER_TITLE}>
                {view === "applicants" ? <ApplicantsList /> : view === "pool" ? <TalentPoolList /> : <StaffDirectory />}
              </div>
            )}
          </DeskScopeProvider>
        </PhoneScopeProvider>
      </ScopeGate>
    </div>
  );
}

const PEEK = 5;

type Stat = { total: number; note: string } | null;

/** Desktop summary cards (approved People board): Applicants, Talent pool, Staff. Each opens its view. Real counts only. */
function SummaryCards({ applicants, pool, staff, onSee }: { applicants: Stat; pool: Stat; staff: Stat; onSee: (v: View) => void }) {
  const cards: { key: View; label: string; icon: typeof Star; stat: Stat }[] = [
    { key: "applicants", label: "Applicants", icon: FileText, stat: applicants },
    { key: "pool", label: "Talent pool", icon: Star, stat: pool },
    { key: "staff", label: "Staff", icon: UserPlus, stat: staff },
  ];
  const shown = cards.filter((c) => c.stat);
  if (shown.length === 0) return null;
  return (
    <div className="mb-6 grid gap-5" style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}>
      {shown.map(({ key, label, icon: Icon, stat }) => (
        <button key={key} type="button" onClick={() => onSee(key)} className="flex min-w-0 items-center gap-4 rounded-[20px] border border-(--ap-line) bg-(--ap-surface) p-5 text-left transition-colors hover:border-(--ap-tint-2)">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-(--ap-tint-soft) text-[var(--ap-violet,var(--admin-primary))]" aria-hidden="true">
            <Icon className="size-5" />
          </span>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block text-[12px] font-bold tracking-[0.08em] text-(--ap-muted) uppercase">{label}</span>
            <b className="mt-1 block text-[26px] tabular-nums text-(--ap-ink)">{stat?.total}</b>
            <span className="mt-1 flex items-center gap-1.5 truncate text-[13px] text-(--ap-muted)">
              <span className="dk-dot" aria-hidden="true" />
              {stat?.note}
            </span>
          </span>
          <ChevronRight className="size-[18px] shrink-0 text-(--ap-faint)" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

/** `face`: ids the photo lookup uses (staff: person id + reference; applicant / pool: application id). */
type PersonRow = { key: string; href: string; name: string; face: { personId?: string; staffReference?: string; placementId?: string }; kind: string; role: string; place: string; needs: string; tone: "plum" | "ok" | "warn" | "bad" };
const STAFF_NEEDS: Record<string, { needs: string; tone: PersonRow["tone"] }> = {
  active: { needs: "Active", tone: "ok" },
  "on-leave": { needs: "On leave", tone: "warn" },
  suspended: { needs: "Suspended", tone: "bad" },
};

/** Desktop "All": one table of everyone (approved People board): person, client / place, what they need. */
function AllTable({ rows }: { rows: PersonRow[] }) {
  const cols = "grid-cols-[minmax(0,1.6fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_24px]";
  return (
    <div role="table" aria-label="People" className="ad-dtable overflow-clip rounded-[20px] border border-(--ap-line) bg-(--ap-surface)">
      <div role="row" className={`grid ${cols} items-end gap-x-4 px-4 py-3 text-[12px] font-bold tracking-[0.08em] text-(--ap-muted) uppercase`}>
        <span role="columnheader">Person</span>
        <span role="columnheader">Client / place</span>
        <span role="columnheader">Needs</span>
        <span role="columnheader" className="sr-only">Open</span>
      </div>
      {rows.map((r) => (
        <div key={r.key} role="row" className={`ad-clickrow grid ${cols} min-h-[64px] cursor-pointer items-center gap-x-4 border-t border-(--ap-line-2) px-4`}>
          <div role="cell" className="flex min-w-0 items-center gap-3">
            <AdminAvatar name={r.name} {...r.face} size={40} viewable />
            <span className="min-w-0 leading-tight">
              <Link href={r.href} className="block truncate text-[15px] font-bold text-(--ap-ink) hover:text-[var(--ap-violet,var(--admin-primary))]">{r.name}</Link>
              <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted)">{r.kind} · {r.role}</span>
            </span>
          </div>
          <div role="cell" className="min-w-0 truncate text-[14px] text-(--ap-ink-2)">{r.place || "—"}</div>
          <div role="cell" className="flex min-w-0 items-center gap-2 text-[14px] font-semibold text-(--ap-ink-2)">
            <span className="dk-dot" data-tone={r.tone} aria-hidden="true" />
            <span className="truncate">{r.needs}</span>
          </div>
          <div role="cell" aria-hidden="true" className="text-(--ap-faint)"><ChevronRight className="size-[18px]" /></div>
        </div>
      ))}
    </div>
  );
}

function AllPeople({ onSee, live }: { onSee: (v: View) => void; live: boolean }) {
  const phone = useIsPhone();
  const deskScope = useDeskScope();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSearch = (v: string) => {
    setText(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setQ(v.trim()), 250);
  };

  const size = phone ? PEEK : 20;
  const applicants = useApplicantsList({ search: q, tab: "all", stage: "", vacancyId: "", clientId: "", recruiterId: "", sort: "newest", page: 1, pageSize: size });
  const pool = useTalentPool({ search: q, tab: "all", skill: "", department: "", location: "", lastContact: "", sort: "newest", page: 1, pageSize: size });
  const staff = useStaffList({ search: q, clientId: "", outletId: "", department: "", role: "", status: "", sort: "name", page: 1, pageSize: size });

  const loading = [applicants, staff, ...(live ? [] : [pool])].some((l) => !l.data && l.status === "loading");
  const a = applicants.data;
  // Live: the talent pool has no backend yet, so it is never shown with sample people.
  const p = live ? undefined : pool.data;
  const s = staff.data;
  const desk: PersonRow[] = [
    ...(a?.rows ?? []).map((r) => ({ key: `a-${r.id}`, href: applicantHref(r.id), name: r.name, face: { placementId: r.id }, kind: "Applicant", role: r.vacancy, place: r.client, needs: r.nextAction ?? "Nothing waiting", tone: (r.needsAttention ? "bad" : "plum") as PersonRow["tone"] })),
    ...(s?.rows ?? []).map((r) => ({ key: `s-${r.id}`, href: staffHref(r.id), name: r.name, face: { personId: r.id, staffReference: r.reference }, kind: "Staff", role: r.role, place: r.client, ...STAFF_NEEDS[r.status] })),
    ...(p?.rows ?? []).map((r) => ({ key: `p-${r.id}`, href: applicantHref(r.applicantId), name: r.name, face: { placementId: r.applicantId }, kind: "Talent pool", role: r.department, place: r.location, needs: "Ready for a new role", tone: "plum" as const })),
  ];
  const none = !loading && !(a?.total || p?.total || s?.total);

  return (
    <div className="flex flex-col gap-4">
      <div className="ap-card rounded-[20px] p-4.5 min-[768px]:rounded-none min-[768px]:border-0 min-[768px]:bg-transparent min-[768px]:p-0 min-[768px]:shadow-none">
        <SearchBar className="" inline={phone ? undefined : deskScope ?? undefined} search={{ value: text, onChange: onSearch, label: "Search people", placeholder: "Search name, role or client" }} />
        <PhoneScopeSlot />
      </div>
      {loading ? <div className="ap-shimmer h-[240px] rounded-2xl" role="status" aria-busy="true" aria-label="Loading people" /> : null}
      {none ? (
        <div className="ap-card rounded-[20px] p-6 min-[768px]:p-8">
          <EmptyState icon={Search} title={q ? "No one matches your search" : "No people yet"} description={q ? "Check the spelling, or try a role or client name." : "Applicants appear here after they register. Staff appear once they are invited and assigned."} />
        </div>
      ) : null}
      {!phone && !none && !loading ? <AllTable rows={desk} /> : null}
      {phone && a && a.total > 0 ? (
        <Group title="Applicants" total={a.total} onSee={() => onSee("applicants")}>
          {a.rows.map((r) => (
            <Row key={r.id} href={applicantHref(r.id)} name={r.name} line={`${r.vacancy}${r.client ? ` · ${r.client}` : ""}`} />
          ))}
        </Group>
      ) : null}
      {phone && p && p.total > 0 ? (
        <Group title="Talent pool" total={p.total} onSee={() => onSee("pool")}>
          {p.rows.map((r) => (
            <Row key={r.id} href={applicantHref(r.applicantId)} name={r.name} line={[r.department, r.location].filter(Boolean).join(" · ")} />
          ))}
        </Group>
      ) : null}
      {phone && s && s.total > 0 ? (
        <Group title="Staff" total={s.total} onSee={() => onSee("staff")}>
          {s.rows.map((r) => (
            <Row key={r.id} href={staffHref(r.id)} name={r.name} line={`${r.role} · ${r.client}`} />
          ))}
        </Group>
      ) : null}
    </div>
  );
}

function Group({ title, total, onSee, children }: { title: string; total: number; onSee: () => void; children: React.ReactNode }) {
  return (
    <ListCard showTitle title={title} summary={`${total} ${total === 1 ? "person" : "people"}`}>
      <ul className="m-0 flex list-none flex-col p-0">{children}</ul>
      {total > PEEK ? (
        <button type="button" onClick={onSee} className="ap-btn ap-btn-s mt-3 h-11 w-full">
          See all {total}
        </button>
      ) : null}
    </ListCard>
  );
}

function Row({ href, name, line }: { href: string; name: string; line: string }) {
  return (
    <li className="border-t border-(--ap-line-2) first:border-t-0">
      <Link href={href} className="flex min-h-[56px] items-center gap-3 py-2 hover:bg-(--ap-tint-soft)">
        <InitialsAvatar name={name} size={40} />
        <span className="min-w-0 flex-1 leading-tight">
          <b className="block truncate text-[15px] text-(--ap-ink)">{name}</b>
          <span className="block truncate text-[13px] text-(--ap-muted)">{line}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-(--ap-muted)" aria-hidden="true" />
      </Link>
    </li>
  );
}
