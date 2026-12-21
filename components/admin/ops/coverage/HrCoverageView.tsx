"use client";

/**
 * HR coverage (/admin/ops/hr-coverage, project lead 2026-11-29): every client with its outlets, staff, HR in charge,
 * the other officers covering it and open / late requests. Jobs-style search bar and Quick chips (All / No HR /
 * Late requests), both kept in the address so Ops Home can link here already filtered. A row opens the client's side
 * panel (ClientCoverageSheet) with the Assign HR controls for the Head of Operations; everyone else reads.
 */
import { useMemo, useState } from "react";
import { Search, UsersRound, X } from "@/components/applicant/icons";
import { EmptyState, PageHeading } from "@/components/applicant/primitives";
import { StatusChip } from "@/components/client/StatusChip";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { EMPTY_CARD } from "@/components/admin/listKit";
import { rowOpenClick, rowOpenKey } from "@/components/admin/RowClick";
import { AdminState, useUrlParams } from "@/components/admin/staff/parts";
import { useHrCoverage, type CoverageClient } from "@/lib/admin/ops/hr-coverage";
import { ClientCoverageSheet, requestsChip } from "./ClientCoverageSheet";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { PhoneCoverage } from "./PhoneCoverage";

type Quick = "all" | "no-hr" | "late";
const QUICK: Quick[] = ["all", "no-hr", "late"];
const QUICK_LABEL: Record<Quick, string> = { all: "All", "no-hr": "No HR", late: "Late requests" };
const isQuick = (v: string): v is Quick => (QUICK as string[]).includes(v);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function HrCoverageView() {
  const phone = useIsPhone();
  if (phone === null) return null;
  return phone ? <PhoneCoverage /> : <DesktopCoverage />;
}

function DesktopCoverage() {
  const url = useUrlParams();
  const live = useHrCoverage(true);
  const rawQuick = url.get("quick");
  const [quick, setQuickState] = useState<Quick>(isQuick(rawQuick) ? rawQuick : "all");
  const [searchText, setSearchText] = useState(url.get("q"));
  const [search, setSearch] = useState(url.get("q").trim());
  const [openId, setOpenId] = useState<{ id: string; assign: boolean } | null>(null);
  const data = live.data;

  const setQuick = (q: Quick) => {
    setQuickState(q);
    url.set({ quick: q === "all" ? undefined : q });
  };
  const onFind = (e: React.FormEvent) => {
    e.preventDefault();
    setSearch(searchText.trim());
    url.set({ q: searchText.trim() || undefined });
  };
  const onSearch = (v: string) => {
    setSearchText(v);
    if (!v) {
      setSearch("");
      url.set({ q: undefined });
    }
  };

  const clients = useMemo(() => data?.clients ?? [], [data]);
  const counts: Record<Quick, number> = {
    all: clients.length,
    "no-hr": clients.filter((c) => !c.inCharge).length,
    late: clients.filter((c) => c.lateRequests > 0).length,
  };
  const needle = search.toLowerCase();
  const rows = clients
    .filter((c) => (quick === "no-hr" ? !c.inCharge : quick === "late" ? c.lateRequests > 0 : true))
    .filter((c) => !needle || [c.name, c.inCharge?.name ?? "", ...c.officers.map((o) => o.name), ...c.outlets.map((o) => o.name)].some((t) => t.toLowerCase().includes(needle)))
    .sort((a, b) => Number(!!a.inCharge) - Number(!!b.inCharge) || b.lateRequests - a.lateRequests || a.name.localeCompare(b.name));
  const narrowing = quick !== "all" || !!search;
  const clear = () => {
    setQuick("all");
    setSearchText("");
    setSearch("");
    url.set({ q: undefined, quick: undefined });
  };
  const open = openId && data ? data.clients.find((c) => c.clientId === openId.id) ?? null : null;

  return (
    <div className="ops-calm">
      <AdminState list status={data ? "ready" : live.status === "empty" ? "ready" : live.status} title="HR coverage" what="HR coverage" retry={live.retry}>
        <div className="ad-jobs">
          <PageHeading title="HR coverage" />
          {!data || clients.length === 0 ? (
            <div className={EMPTY_CARD}>
              <EmptyState icon={UsersRound} title="No clients yet" description="Clients appear here once Beeliv adds them. Then assign each one an HR officer." />
            </div>
          ) : (
            <section aria-label="HR coverage" data-search-scope className="min-w-0">
              <form role="search" aria-label="Find clients" onSubmit={onFind} className="ad-jobs-sbar">
                <label className="ad-jobs-q">
                  <Search className="size-[18px] shrink-0 text-(--ap-violet)" aria-hidden="true" />
                  <span className="sr-only">Search clients</span>
                  <input type="search" value={searchText} onChange={(e) => onSearch(e.target.value)} placeholder="Search client, outlet or HR officer" autoComplete="off" />
                </label>
                <div className="ad-jobs-actions">
                  <button type="submit" className="ad-jobs-find">Find</button>
                </div>
              </form>

              <div role="group" aria-label="Clients by HR coverage" className="ad-jobs-quick pill-row">
                <small>Quick:</small>
                {QUICK.map((q) => (
                  <button key={q} type="button" aria-pressed={quick === q} onClick={() => setQuick(q)} className="ad-jobs-qc">
                    {QUICK_LABEL[q]}
                    <b>{counts[q]}</b>
                  </button>
                ))}
              </div>

              {!data.canAssign ? <p className="mt-3 text-[13px] text-(--ap-muted)">Only the Head of Operations can assign HR officers. You can see who covers each client.</p> : null}

              <div className={`@container mt-5 transition-opacity ${live.status === "loading" ? "bv-refreshing" : ""}`}>
                {rows.length === 0 ? (
                  <div className={EMPTY_CARD}>
                    <EmptyState
                      icon={Search}
                      title={quick === "no-hr" && !search ? "Every client has an HR officer" : quick === "late" && !search ? "No late requests" : "No clients match"}
                      description={narrowing ? "Try a different name, or show all clients." : "Nothing to show."}
                      action={
                        narrowing ? (
                          <button type="button" className="ap-btn ap-btn-s ap-btn-sm" onClick={clear}>
                            <X className="size-4" aria-hidden="true" /> Show all clients
                          </button>
                        ) : undefined
                      }
                    />
                  </div>
                ) : (
                  <div className="ap-card overflow-hidden rounded-2xl px-2 py-1 min-[768px]:px-4">
                    <div className="hidden grid-cols-[minmax(180px,1.5fr)_70px_60px_minmax(160px,1.2fr)_minmax(140px,1fr)_110px_120px] items-center gap-3 border-b border-(--ap-line) px-2 py-2.5 text-[11.5px] font-bold tracking-[.06em] text-(--ap-muted) uppercase @min-[900px]:grid">
                      <span>Client</span>
                      <span className="text-center">Outlets</span>
                      <span className="text-center">Staff</span>
                      <span>HR in charge</span>
                      <span>Also covering</span>
                      <span>Requests</span>
                      <span />
                    </div>
                    <ul className="m-0 list-none p-0">
                      {rows.map((c) => (
                        <Row key={c.clientId} c={c} canAssign={data.canAssign} onOpen={(assign) => setOpenId({ id: c.clientId, assign })} />
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      </AdminState>
      {open && data ? <ClientCoverageSheet key={`${open.clientId}:${openId?.assign}`} client={open} coverage={data} startAssigning={openId?.assign} onClose={() => setOpenId(null)} /> : null}
    </div>
  );
}

function Row({ c, canAssign, onOpen }: { c: CoverageClient; canAssign: boolean; onOpen: (assign: boolean) => void }) {
  const others = c.officers.filter((o) => o.personId !== c.inCharge?.personId);
  return (
    <li
      onClick={rowOpenClick(() => onOpen(false))}
      onKeyDown={rowOpenKey(() => onOpen(false))}
      className="ad-clickrow cursor-pointer border-t border-(--ap-line-2) px-2 py-3 first:border-t-0 hover:bg-(--ap-tint-soft)"
    >
      <div className="flex flex-col gap-2.5 @min-[900px]:grid @min-[900px]:grid-cols-[minmax(180px,1.5fr)_70px_60px_minmax(160px,1.2fr)_minmax(140px,1fr)_110px_120px] @min-[900px]:items-center @min-[900px]:gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <AdminAvatar name={c.name} size={38} />
          <div className="min-w-0 leading-tight">
            <button type="button" onClick={() => onOpen(false)} aria-label={`Open HR coverage for ${c.name}`} className="block max-w-full truncate rounded text-left text-[15px] font-bold text-(--ap-ink) hover:text-(--ap-violet) focus-visible:outline-2 focus-visible:outline-(--ap-violet)">
              {c.name}
            </button>
            <span className="mt-0.5 block truncate text-[12px] text-(--ap-faint) @min-[900px]:hidden">
              {plural(c.outlets.length, "outlet")} · {c.staff} staff
            </span>
          </div>
        </div>
        <span className="hidden text-center text-[14px] tabular-nums @min-[900px]:block">{c.outlets.length}</span>
        <span className="hidden text-center text-[14px] tabular-nums @min-[900px]:block">{c.staff}</span>
        <div className="min-w-0">
          {c.inCharge ? (
            <span className="flex min-w-0 items-center gap-2">
              <AdminAvatar name={c.inCharge.name} personId={c.inCharge.personId} size={30} />
              <span className="truncate text-[14px]">{c.inCharge.name}</span>
            </span>
          ) : (
            <StatusChip tone="warn">Not assigned</StatusChip>
          )}
        </div>
        <span className="min-w-0 truncate text-[13px] text-(--ap-muted)">{others.length ? others.map((o) => o.name).join(", ") : <span className="@min-[900px]:inline hidden">Nobody else</span>}</span>
        <div>{requestsChip(c)}</div>
        <div className="flex @min-[900px]:justify-end">
          {canAssign ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpen(true);
              }}
              className={`ap-btn ap-btn-sm h-9 min-w-[96px] rounded-full ${c.inCharge ? "ap-btn-o" : "ap-btn-p text-white!"}`}
            >
              {c.inCharge ? "Change" : "Assign HR"}
            </button>
          ) : null}
        </div>
      </div>
    </li>
  );
}
