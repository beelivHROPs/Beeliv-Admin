"use client";

/**
 * Leave requests queue (HR). Tabs: Pending / Approved / Declined / Cancelled.
 * Approve and decline go through confirmAction; decline needs a reason; every
 * decision is written to the request's history. Who may approve leave needs
 * Beeliv confirmation: the adapter's canApprove flag decides whether the
 * decision buttons show. Balance is shown only when the adapter supplies it
 * (the Staff app shows the same figure); the UI never computes entitlement.
 * Reused: FilterTabs, SearchField + FilterSelect, StatusChip, confirmAction,
 * NoticeBanner (interviews), ShowMore, Disc, AdminAvatar, EmptyState.
 */
import { usesAnnualLeave } from "@/lib/shared/leave-types";
import { useState } from "react";
import { NoticeBanner, type Notice } from "@/components/admin/interviews/ui";
import { Disc } from "@/components/admin/overview/Disc";
import { ShowMore, SHOW_MORE_STEP } from "@/components/admin/ShowMore";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { FilterTabs } from "@/components/applicant/FilterTabs";
import { CARD_LIST, HEAD_ROW, ListCard, ListTabs, ListToolbar, NoResults, TABLE_CARD, type FilterDef } from "@/components/admin/listKit";
import { Check, DoorOpen, X } from "@/components/applicant/icons";
import { EmptyState, PageHeading } from "@/components/applicant/primitives";
import { ScopeGate, ScopeNote } from "@/components/admin/ScopeNote";
import { rowOpenClick, rowOpenKey } from "@/components/admin/RowClick";
import { approveLeave, declineLeave, useLeave, useTimeOff } from "@/lib/admin/workforce/hooks";
import Link from "next/link";
import { ChevronRight } from "@/components/applicant/icons";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { addDays, todayISO } from "@/lib/client/format";
import { useIsPhone } from "@/components/applicant/motion";
import { teamAccessMode } from "@/lib/admin/team-access/mode";
import type { LeavePage, LeaveQuery, LeaveRow, LeaveTab } from "@/lib/admin/workforce/types";
import { ANY, Fact, HistoryList, LeaveStatusChip, NoteSheet, scopeFilterDefs, SHEET_BTN, Sheet, StaffCell, TH, DT, leaveRange, stamp, useSearchCommit, withAny } from "./parts";
import { EmptyCard, FailurePanel, ListSkeleton } from "./states";
import { WhoIsOff } from "./WhoIsOff";
import { PhoneLeave } from "./PhoneLeave";
import { PaSkeleton } from "@/components/admin/phone/PaSkeleton";

const EMPTY_BY_TAB: Record<LeaveTab, { title: string; description: string }> = {
  pending: { title: "No leave requests waiting", description: "Requests from staff that need a decision show here." },
  approved: { title: "No approved leave", description: "Requests that have been approved show here." },
  declined: { title: "No declined requests", description: "Requests that were declined, with the reason, show here." },
  cancelled: { title: "No cancelled requests", description: "Requests staff cancelled show here." },
};

export function LeaveQueue() {
  // ?open=<id>&tab=<status> (from a staff record's Leave tab): land on that request's tab with its review open.
  const [linked] = useState(() => {
    if (typeof window === "undefined") return { open: null as string | null, tab: null as string | null };
    const u = new URLSearchParams(window.location.search);
    return { open: u.get("open"), tab: u.get("tab") };
  });
  const [query, setQuery] = useState<LeaveQuery>(() => ({ search: "", tab: (["pending", "approved", "declined", "cancelled"].includes(linked.tab ?? "") ? linked.tab : "pending") as LeaveQuery["tab"], clientId: "", outletId: "", type: "", pageSize: SHOW_MORE_STEP }));
  const live = useLeave(query);
  const [shown, setShown] = useState<LeavePage | null>(null);
  // Instant decisions (lead 2026-12-30: "as fast as native apps"): a decided row shows its new status at once while
  // the server saves it; if the save fails the row goes back and an error shows. Cleared when fresh data arrives.
  const [decided, setDecided] = useState<ReadonlyMap<string, LeaveRow["status"]>>(new Map());
  if (live.data && live.data !== shown) {
    setShown(live.data);
    if (decided.size) setDecided(new Map());
  }
  const loaded = live.data ?? shown;
  const page = loaded && decided.size ? { ...loaded, rows: loaded.rows.map((r) => (decided.has(r.id) ? { ...r, status: decided.get(r.id)! } : r)) } : loaded;
  const mark = (id: string, status: LeaveRow["status"] | null) =>
    setDecided((m) => {
      const next = new Map(m);
      if (status) next.set(id, status);
      else next.delete(id);
      return next;
    });
  const [notice, setNotice] = useState<Notice | null>(null);
  const [review, setReview] = useState<string | null>(linked.open);
  const [declining, setDeclining] = useState<LeaveRow | null>(null);
  const busy = false; // decisions are instant (see `decided`), so the buttons never wait
  const [view, setView] = useState<"requests" | "off">("requests");
  const phone = useIsPhone();
  const [hunt, setHunt] = useState(0);

  const patch = (p: Partial<LeaveQuery>) => setQuery((q) => ({ ...q, ...p, pageSize: SHOW_MORE_STEP }));
  const search = useSearchCommit((v) => patch({ search: v }));
  const filtered = !!(query.search || query.clientId || query.outletId || query.type);
  const clearAll = () => {
    search.clear();
    setQuery((q) => ({ ...q, search: "", clientId: "", outletId: "", type: "", pageSize: SHOW_MORE_STEP }));
  };

  if (live.status === "error" || live.status === "restricted") return <FailurePanel status={live.status} title="Leave" what="Leave requests" retry={live.retry} />;
  if (!page) return phone ? <PaSkeleton label="Loading leave" /> : <ListSkeleton title="Leave" />;
  if (page.workspaceEmpty) {
    return (
      <>
        <PageHeading title="Leave" />
        <ScopeNote />
        <ScopeGate>
          <EmptyCard icon={DoorOpen} title="No leave requests yet" description="Requests from staff at your clients and outlets show here for a decision." />
        </ScopeGate>
      </>
    );
  }

  const typeFilter: FilterDef = { key: "type", label: "Leave type", value: query.type || ANY, onChange: (v) => patch({ type: v === ANY ? "" : v }), options: withAny("All leave types", page.facets.types) };
  const scopeFilters = scopeFilterDefs(page.facets, query.clientId, query.outletId, (p) => patch(p));
  const filterDefs = [typeFilter, ...scopeFilters];
  const open = page.rows.find((r) => r.id === review) ?? null;

  async function approve(r: LeaveRow): Promise<boolean> {
    const ok = await confirmAction({
      tone: "neutral",
      title: `Approve ${r.type.toLowerCase()} for ${r.staff.name}?`,
      description: `${leaveRange(r.startDate, r.endDate)} (${r.days} ${r.days === 1 ? "day" : "days"}).`,
      points: [...(overBalance(r) ? [overBalance(r) as string] : []), "The staff member is told the request was approved.", "Your name and the time are written to the history."],
      confirmLabel: "Approve",
    });
    if (!ok) return false;
    mark(r.id, "approved");
    setNotice({ kind: "ok", text: `${r.staff.name}'s leave was approved.`, sound: "approved" });
    setReview(null);
    void approveLeave(r.id).then(
      () => live.retry(),
      () => {
        mark(r.id, null);
        setNotice({ kind: "error", text: "We could not approve the request. Nothing was changed. Please try again." });
      },
    );
    return true;
  }

  async function decline(r: LeaveRow, reason: string): Promise<boolean> {
    const ok = await confirmAction({
      tone: "danger",
      title: `Decline ${r.staff.name}'s request?`,
      description: "They see your reason.",
      points: ["Your reason is written to the history."],
      confirmLabel: "Decline request",
      cancelLabel: "Go back",
    });
    if (!ok) return false;
    mark(r.id, "declined");
    setNotice({ kind: "ok", text: `${r.staff.name}'s request was declined.`, sound: "rejected" });
    setDeclining(null);
    setReview(null);
    void declineLeave(r.id, { reason }).then(
      () => live.retry(),
      () => {
        mark(r.id, null);
        setNotice({ kind: "error", text: "We could not decline the request. Nothing was changed. Please try again." });
      },
    );
    return true;
  }

  const refreshing = live.status === "loading";
  if (phone) {
    return (
      <>
        <NoticeBanner notice={notice} onClose={() => setNotice(null)} />
        <PhoneLeave
          page={page}
          tab={query.tab}
          onTab={(k) => patch({ tab: k })}
          search={{ value: search.text, onChange: search.onChange }}
          busy={busy}
          onApprove={approve}
          onDecline={decline}
          onMore={page.rows.length < page.total ? () => setQuery((q) => ({ ...q, pageSize: q.pageSize + SHOW_MORE_STEP })) : null}
          balanceLine={(r) => (balanceApplies(r) ? <BalanceDetail r={r} /> : null)}
          overBalance={overBalance}
          loading={live.status === "loading"}
          findDone={hunt >= 4}
          onFind={() => {
            const order: LeaveTab[] = ["pending", "approved", "declined", "cancelled"];
            const t = order[hunt];
            setHunt((h) => h + 1);
            if (t) setQuery((q) => ({ ...q, tab: t, search: "", clientId: "", outletId: "", type: "", pageSize: 200 }));
          }}
          onShowApproved={() => {
            search.clear();
            setQuery((q) => ({ ...q, search: "", clientId: "", outletId: "", type: "", tab: "approved", pageSize: 200 }));
          }}
        />
      </>
    );
  }
  const viewBtn = (k: "requests" | "off", label: string) => (
    <button type="button" aria-pressed={view === k} onClick={() => setView(k)} className={view === k ? "ap-btn ap-btn-p ap-btn-sm h-10 px-4 text-[14px] font-semibold text-white!" : "ad-bbtn"}>
      {label}
    </button>
  );

  return (
    <div>
      {/* DK_ALeave board: Requests / Who's off / Calendar sit at the top right on desktop. */}
      <PageHeading
        title="Leave"
        right={
          <div className="hidden items-center gap-2 min-[768px]:flex">
            {viewBtn("requests", "Requests")}
            {viewBtn("off", "Who\u2019s off")}
            <Link href="/admin/calendar" className="ad-bbtn">Calendar</Link>
          </div>
        }
      />
      <ScopeNote />
      <NoticeBanner notice={notice} onClose={() => setNotice(null)} />
      {view === "requests" ? <LeaveStats pending={page.tabCounts.pending} approved={page.tabCounts.approved} onSeeAll={() => setView("off")} /> : null}

      <FilterTabs
        label="Leave view"
        className={view === "requests" ? "mb-4 max-[767px]:hidden min-[768px]:hidden" : "mb-4 min-[768px]:hidden"}
        options={[
          { key: "requests", label: "Requests" },
          { key: "off", label: "Who's off" },
        ]}
        value={view}
        onChange={(k: "requests" | "off") => setView(k)}
      />

      {view === "off" ? (
        <WhoIsOff
          onViewRequest={(id) => {
            setQuery((q) => ({ ...q, search: "", clientId: "", outletId: "", type: "", tab: "approved", pageSize: 200 }));
            search.clear();
            // Stay on "Who's off": the request opens in its sheet over this tab (no redirect to Requests).
            setReview(id);
          }}
        />
      ) : (
        <ListCard title="Leave requests" summary={`${page.total} ${page.total === 1 ? "request" : "requests"}${filtered ? " match your filters" : ""}`}>
      <ListToolbar
        tabsLabel="Filter leave requests by status"
        tabs={[
          ...(phone ? [{ key: "approved" as const, label: "Approved", count: page.tabCounts.approved }] : []),
          { key: "pending", label: "Pending", count: page.tabCounts.pending },
          ...(phone ? [] : [{ key: "approved" as const, label: "Approved", count: page.tabCounts.approved }]),
          { key: "declined", label: "Declined", count: page.tabCounts.declined },
          { key: "cancelled", label: "Cancelled", count: page.tabCounts.cancelled },
        ]}
        tab={query.tab}
        onTab={(k: LeaveTab) => patch({ tab: k })}
        tabsInSheet
        phoneTop={<ListTabs label="Leave view" tabs={[{ key: "requests" as const, label: "Requests", count: page.tabCounts.pending }, { key: "off" as const, label: "Who's off" }]} value={view} onChange={(k) => setView(k)} />}
        sort={null}
        search={{ value: search.text, onChange: search.onChange, label: "Search leave requests", placeholder: "Search staff, outlet or leave type" }}
        groups={[
          { key: "type", title: "Type", filters: [typeFilter] },
          { key: "who-where", title: "Who / Where", filters: scopeFilters },
        ]}
        onClearFilters={() => setQuery((q) => ({ ...q, type: "", clientId: "", outletId: "", pageSize: SHOW_MORE_STEP }))}
        resultCount={page.total}
      />

      <div className={`@container transition-opacity ${refreshing ? "bv-refreshing" : ""}`} aria-busy={refreshing}>
        {page.total === 0 ? (
          filtered ? (
            <NoResults
              noun="leave requests"
              filters={filterDefs}
              search={query.search}
              onClearSearch={() => {
                search.clear();
                patch({ search: "" });
              }}
              onClear={clearAll}
            />
          ) : (
            <InCard icon={DoorOpen} {...EMPTY_BY_TAB[query.tab]} />
          )
        ) : (
          <>
            <Table rows={page.rows} onReview={setReview} />
            <Cards rows={page.rows} onReview={setReview} />
          </>
        )}
      </div>

      <ShowMore shown={page.rows.length} total={page.total} onMore={() => setQuery((q) => ({ ...q, pageSize: q.pageSize + SHOW_MORE_STEP }))} onClear={filtered ? clearAll : null} />
      <p className="mt-3 text-[13px] text-(--ap-muted) max-[767px]:hidden">{page.canApprove ? "" : " Your account can view requests but not decide them."}</p>
        </ListCard>
      )}

      {open ? (
        <ReviewSheet
          r={open}
          canApprove={page.canApprove}
          busy={busy}
          onClose={() => setReview(null)}
          onApprove={() => void approve(open)}
          onDecline={() => setDeclining(open)}
        />
      ) : null}
      {declining ? (
        <NoteSheet
          title={`Decline ${declining.staff.name}'s request`}
          description="Tell the staff member why. They see this reason."
          label="Reason for declining"
          confirmLabel="Continue"
          danger
          busy={busy}
          onCancel={() => setDeclining(null)}
          onSubmit={(reason) => void decline(declining, reason)}
        />
      ) : null}
    </div>
  );
}

/**
 * Desktop stat row (DK_ALeave board): who is off today (approved leave, real data), then the counts.
 * Left out: "Oldest asked n days ago" and "this month / starting this week" (not in the data).
 */
function LeaveStats({ pending, approved, onSeeAll }: { pending: number; approved: number; onSeeAll: () => void }) {
  const today = todayISO();
  const off = useTimeOff({ from: today, to: today, search: "" });
  const people = (off.data?.entries ?? []).filter((e) => e.startDate <= today && e.endDate >= today);
  const back = (end: string) => new Date(`${addDays(end, 1)}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const cap = "text-[12px] font-bold tracking-[0.08em] text-(--ap-muted) uppercase";
  return (
    <div className="mb-5 hidden grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)] gap-4 min-[768px]:grid">
      <section className="ap-card rounded-[18px] px-6 py-5" aria-label="Off today">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[16px] font-bold text-(--ap-ink)">Off today · {people.length}</h2>
          <button type="button" onClick={onSeeAll} className="inline-flex items-center gap-1 text-[14px] font-bold text-(--ap-violet)">
            See all <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </div>
        {people.length === 0 ? (
          <p className="mt-3 text-[14px] text-(--ap-muted)">{off.data ? "Nobody is on approved leave today." : "Loading…"}</p>
        ) : (
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-3">
            {people.slice(0, 3).map((e) => (
              <li key={e.id} className="flex min-w-0 items-center gap-2.5">
                <AdminAvatar name={e.staff.name} photoUrl={e.staff.photoUrl} personId={e.staff.id} size={40} />
                <span className="min-w-0 leading-tight">
                  <b className="block truncate text-[14.5px] text-(--ap-ink)">{e.staff.name}</b>
                  <span className="block truncate text-[13px] text-(--ap-muted)">{e.type.replace(/ leave$/i, "")} · back {back(e.endDate)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="ap-card rounded-[18px] px-6 py-5">
        <p className={cap}>Waiting for you</p>
        <p className="mt-1.5 text-[28px] leading-none font-bold text-(--ap-ink) tabular-nums">{pending}</p>
      </section>
      <section className="ap-card rounded-[18px] px-6 py-5">
        <p className={cap}>Approved</p>
        <p className="mt-1.5 text-[28px] leading-none font-bold text-(--ap-ink) tabular-nums">{approved}</p>
      </section>
    </div>
  );
}

function InCard(p: Parameters<typeof EmptyCard>[0]) {
  return (
    <div className="py-6">
      <EmptyState icon={p.icon} title={p.title} description={p.description} action={p.action} />
    </div>
  );
}

/* Lead 2026-11-24: the whole row opens the leave request panel (focusable row, Enter/Space opens). A "Review" button
   stays only on pending rows as the call to action; decided rows have no separate "View" button. */
const ROW = "min-h-[68px] cursor-pointer border-t border-(--ap-line-2) px-2 py-2 hover:bg-(--ap-tint-soft) focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-(--ap-violet)";
const rowOpen = (r: LeaveRow, onReview: (id: string) => void) => ({
  tabIndex: 0,
  onClick: rowOpenClick(() => onReview(r.id)),
  onKeyDown: rowOpenKey(() => onReview(r.id)),
});
const COLS = "grid-cols-[minmax(0,1.5fr)_minmax(0,1.3fr)_minmax(0,1.2fr)_92px]";

/** Live: Annual, Personal and Other use the allowance; sick and emergency leave never do, so they say nothing about it. */
const balanceApplies = (r: LeaveRow) => teamAccessMode() !== "live" || usesAnnualLeave(r.type);

function Balance({ r }: { r: LeaveRow }) {
  if (!balanceApplies(r)) return null;
  return r.balance ? <>{r.balance.remaining} {r.balance.unit} left</> : <span className="text-(--ap-faint)">Balance not shown</span>;
}

/** Said before approving more days than the person has left. HR can still approve. */
const overBalance = (r: LeaveRow): string | null =>
  teamAccessMode() === "live" && usesAnnualLeave(r.type) && r.balance && r.days > r.balance.remaining ? `This request is ${daysText(r.days)} but ${r.staff.name} has ${daysText(r.balance.remaining)} of annual leave left.` : null;

/** Review drawer: "N days left of A · this request T days" when the allowance is known (live), otherwise the list wording. */
function BalanceDetail({ r }: { r: LeaveRow }) {
  if (!r.balance || r.balance.allowance === undefined) return <Balance r={r} />;
  return <>{r.balance.remaining} {r.balance.unit} left of {r.balance.allowance} · this request {daysText(r.days)}</>;
}

const daysText = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

function Table({ rows, onReview }: { rows: LeaveRow[]; onReview: (id: string) => void }) {
  return (
    <div role="table" aria-label="Leave requests" className={`${TABLE_CARD} hidden @min-[860px]:block`}>
      <div role="row" className={`grid ${COLS} items-end gap-x-4 ${HEAD_ROW} ${TH}`}>
        <span role="columnheader">Staff</span>
        <span role="columnheader">Request</span>
        <span role="columnheader">{rows.every((r) => r.status === "pending") ? "Detail" : "Status"}</span>
        <span role="columnheader" className="sr-only">
          Actions
        </span>
      </div>
      {rows.map((r) => (
        <div key={r.id} role="row" {...rowOpen(r, onReview)} className={`grid ${COLS} items-center gap-x-4 ${ROW}`}>
          <div role="cell" className="min-w-0">
            <StaffCell staff={r.staff} sub={r.outlet} />
          </div>
          <div role="cell" className="min-w-0 leading-tight">
            <span className="block truncate text-[14px] font-semibold text-(--ap-ink-2)">{r.type}</span>
            <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted) tabular-nums">
              {leaveRange(r.startDate, r.endDate)} · {daysText(r.days)}
            </span>
          </div>
          <div role="cell" className="min-w-0">
            {r.status === "pending" ? (
              // Board: a waiting request shows what helps the decision (attachment or balance), not a Pending chip.
              <span className="block truncate text-[13px] text-(--ap-muted)">{r.attachmentName ? `${r.attachmentName} attached` : <Balance r={r} />}</span>
            ) : (
              <>
                <LeaveStatusChip status={r.status} />
                <span className="mt-1 block truncate text-[12px] text-(--ap-muted)">{r.decidedBy ? `By ${r.decidedBy}` : <Balance r={r} />}</span>
              </>
            )}
          </div>
          <div role="cell" className="text-right">
            {r.status === "pending" ? (
              <button type="button" onClick={() => onReview(r.id)} className="ap-btn ap-btn-s ap-btn-sm h-9">
                Review
              </button>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}

function Cards({ rows, onReview }: { rows: LeaveRow[]; onReview: (id: string) => void }) {
  return (
    <ul className={`${CARD_LIST} @min-[860px]:hidden`}>
      {rows.map((r) => (
        <li key={r.id} {...rowOpen(r, onReview)} className="cursor-pointer border-t border-(--ap-line-2) py-2.5 first:border-t-0 hover:bg-(--ap-tint-soft) focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-(--ap-violet)">
          {/* Phone: two lines. Pending rows show a quiet text "Review"; decided rows show their status. */}
          <div className="flex items-center gap-2.5">
            <div className="min-w-0 flex-1">
              <StaffCell staff={r.staff} sub={`${r.type} · ${leaveRange(r.startDate, r.endDate)} · ${daysText(r.days)}`} size={36} />
            </div>
            {r.status === "pending" ? (
              <button type="button" onClick={() => onReview(r.id)} className="ap-hit inline-flex min-h-10 shrink-0 items-center px-1 text-[14px] font-bold text-(--ap-violet)">
                Review
              </button>
            ) : (
              <LeaveStatusChip status={r.status} />
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function ReviewSheet({ r, canApprove, busy, onClose, onApprove, onDecline }: { r: LeaveRow; canApprove: boolean; busy: boolean; onClose: () => void; onApprove: () => void; onDecline: () => void }) {
  const decidable = r.status === "pending" && canApprove;
  return (
    <Sheet
      title={`${r.type}: ${r.staff.name}`}
      description={`${leaveRange(r.startDate, r.endDate)}, ${r.days} ${r.days === 1 ? "day" : "days"}`}
      busy={busy}
      onClose={onClose}
      wide
      footer={
        <>
          {decidable ? (
            <>
              <button type="button" disabled={busy} onClick={onDecline} className={`ap-btn ap-btn-s ${SHEET_BTN}`}>
                <X className="size-4" aria-hidden="true" /> Decline
              </button>
              <button type="button" disabled={busy} onClick={onApprove} className={`ap-btn ap-btn-p text-white! ${SHEET_BTN}`}>
                <Check className="size-4" aria-hidden="true" /> Approve
              </button>
            </>
          ) : null}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <Disc icon={DoorOpen} />
          <div className="min-w-0 flex-1">
            <StaffCell staff={r.staff} sub={`${r.outlet}, ${r.client}`} size={32} />
          </div>
          <LeaveStatusChip status={r.status} />
        </div>
        <dl className="grid grid-cols-2 gap-3 text-[14px]">
          <Fact label="Submitted" value={stamp(r.submittedAt)} />
          {balanceApplies(r) ? <Fact label="Balance" value={<BalanceDetail r={r} />} /> : null}
          <Fact label="Decided by" value={r.decidedBy ?? "Not decided"} />
          <Fact label="Attachment" value={r.attachmentName ?? "None"} />
        </dl>
        {r.status === "pending" && overBalance(r) ? (
          <p role="note" className="rounded-xl bg-(--ap-warn-bg) px-3.5 py-2.5 text-[14px] font-semibold text-(--ap-warn)">{overBalance(r)}</p>
        ) : null}
        <div>
          <p className={DT}>Reason given</p>
          <p className="mt-1 text-[14px] text-(--ap-ink-2)">{r.reason ?? "No reason given."}</p>
        </div>
        {r.decisionNote ? (
          <div>
            <p className={DT}>Decision note</p>
            <p className="mt-1 text-[14px] text-(--ap-ink-2)">{r.decisionNote}</p>
          </div>
        ) : null}
        {r.status === "pending" && !canApprove ? <p className="text-[13px] text-(--ap-muted)">Your account cannot decide leave. </p> : null}
        <div>
          <p className={`${DT} mb-2`}>Activity history</p>
          <HistoryList history={r.history} empty="No history yet." />
        </div>
      </div>
    </Sheet>
  );
}
