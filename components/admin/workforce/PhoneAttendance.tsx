"use client";

/**
 * Stage 3 phone Attendance, translated from the design sheet (project/PA_Attendance.dc.html):
 *   segmented Today / This week / Month, three count cards (Present, Late, Absent), one card of people rows
 *   (photo, name, client · in 07:52 / no clock-in, status chip). No chart: the sheet has none.
 * Same service as desktop (useAttendance). Where the sheet is silent (desktop parity):
 *   - a count card filters the list to that status (tap again for everyone)
 *   - search + Filters sheet hold On leave / Corrections and the Client / Outlet scope
 *   - Show more pages the list; a row opens the attendance record
 */
import Link from "next/link";
import { useState } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import "@/components/admin/phone/pa.css";
import { resolveRange } from "@/components/client/charts/DateRangeSelector";
import { useAttendance } from "@/lib/admin/workforce/hooks";
import type { AttendancePage, AttendanceQuery, AttendanceStatus, AttendanceTab } from "@/lib/admin/workforce/types";
import { ATTENDANCE_LABEL, attendanceHref, clockOf } from "./parts";

type Period = "today" | "7d" | "30d";
const PERIODS: { key: Period; label: string }[] = [{ key: "today", label: "Today" }, { key: "7d", label: "This week" }, { key: "30d", label: "Month" }];
const TONE: Record<AttendanceStatus, string> = { present: "ok", late: "wn", absent: "ro", "on-leave": "in", "not-yet": "mu" };
const STEP = 30;

export function PhoneAttendance() {
  const [period, setPeriod] = useState<Period>("today");
  const [query, setQuery] = useState<AttendanceQuery>(() => { const r = resolveRange("today"); return { search: "", tab: "all", from: r.from, to: r.to, clientId: "", outletId: "", pageSize: STEP }; });
  const live = useAttendance(query);
  const [shown, setShown] = useState<AttendancePage | null>(null);
  if (live.data && live.data !== shown) setShown(live.data);
  const page = live.data ?? shown;
  const [filters, setFilters] = useState(false);
  const patch = (p: Partial<AttendanceQuery>) => setQuery((q) => ({ ...q, ...p, pageSize: STEP }));
  const pick = (k: Period) => { setPeriod(k); const r = resolveRange(k); patch({ from: r.from, to: r.to }); };
  const counts = page?.tabCounts;
  const tile = (tab: AttendanceTab, label: string) => (
    <button key={tab} type="button" aria-pressed={query.tab === tab} onClick={() => patch({ tab: query.tab === tab ? "all" : tab })}
      className="pa-card flex flex-1 flex-col items-center justify-center gap-0.5 py-3.5" style={query.tab === tab ? { boxShadow: "0 0 0 2px var(--admin-primary)" } : undefined}>
      <b className="text-[22px] leading-none tabular-nums">{counts ? counts[tab] : "–"}</b>
      <span className="text-[13px] text-[#625a64] pa-dk-legend">{label}</span>
    </button>
  );
  const filtered = query.tab !== "all" || !!query.clientId || !!query.outletId;
  const outlets = (page?.facets.outlets ?? []).filter((o) => !query.clientId || o.clientId === query.clientId);

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <div role="group" aria-label="Period" className="pa-seg">
        {PERIODS.map((p) => <button key={p.key} type="button" aria-pressed={period === p.key} onClick={() => pick(p.key)}>{p.label}</button>)}
      </div>
      <div className="flex gap-2.5">{tile("present", "Present")}{tile("late", "Late")}{tile("absent", "Absent")}</div>
      <div className="flex items-center gap-2">
        <label className="pa-search min-w-0 flex-1">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input type="search" placeholder="Search staff" aria-label="Search staff" value={query.search} onChange={(e) => patch({ search: e.target.value })} />
        </label>
        <button type="button" className="pa-gbtn flex-none" aria-pressed={filtered} onClick={() => setFilters(true)}>Filters{filtered ? " •" : ""}</button>
      </div>

      {live.status === "restricted" ? <div className="pa-card"><p className="pa-empty">Your role cannot open Attendance.</p></div>
        : live.status === "error" && !page ? <div className="pa-card"><p className="pa-empty">Attendance could not load. Check your connection and try again.</p><div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={live.retry}>Try again</button></div></div>
        : !page ? <div className="pa-card" role="status" aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="pa-row"><span className="ap-shimmer size-10 rounded-full" /><span className="flex-1"><span className="ap-shimmer block h-3.5 w-2/5 rounded" /><span className="ap-shimmer mt-2 block h-3 w-3/5 rounded" /></span></div>)}</div>
        : page.rows.length === 0 ? <div className="pa-card"><p className="pa-empty">{query.search ? "Nobody matches that search." : filtered ? "Nobody in this view. Clear the filter to see everyone." : "Nobody is scheduled in this period."}</p></div>
        : (
          <>
            <div className="pa-card overflow-hidden">
              {page.rows.map((r) => {
                const inAt = clockOf(r.checkIn);
                return (
                  <Link key={r.id} href={attendanceHref(r.id)} className="pa-row">
                    <AdminAvatar name={r.staff.name} photoUrl={r.staff.photoUrl} personId={r.staff.id} size={40} />
                    <span className="min-w-0 flex-1"><span className="pa-nm">{r.staff.name}</span><span className="pa-sub">{period === "today" ? "" : `${new Date(`${r.date}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} · `}{r.client} · {inAt ? `in ${inAt}` : r.status === "on-leave" ? "on leave" : "no clock-in"}</span></span>
                    <span className={`pa-chip ${TONE[r.status]}`}><span className="pa-dot" aria-hidden="true" />{ATTENDANCE_LABEL[r.status]}</span>
                  </Link>
                );
              })}
            </div>
            {page.rows.length < page.total ? <div className="pa-more"><button type="button" className="pa-gbtn" onClick={() => setQuery((q) => ({ ...q, pageSize: q.pageSize + STEP }))}>Show more</button></div> : null}
          </>
        )}

      <PaSheet title="Filters" open={filters} onClose={() => setFilters(false)} foot={<button type="button" className="pa-pbtn" onClick={() => setFilters(false)}>{page ? `Show ${page.total} ${page.total === 1 ? "record" : "records"}` : "Done"}</button>}>
        <p className="pa-cap mt-1">Show</p>
        {(["all", "present", "late", "absent", "on-leave", "corrections"] as AttendanceTab[]).map((t) => (
          <PaSheetRow key={t} title={{ all: "Everyone", present: "Present", late: "Late", absent: "Absent", "on-leave": "On leave", corrections: "Correction requests" }[t]} sub={counts ? `${counts[t]}` : undefined} selected={query.tab === t} onClick={() => patch({ tab: t })} />
        ))}
        {(page?.facets.clients.length ?? 0) > 1 ? (
          <>
            <p className="pa-cap mt-4">Client</p>
            <PaSheetRow title="All clients" selected={!query.clientId} onClick={() => patch({ clientId: "", outletId: "" })} />
            {page!.facets.clients.map((c) => <PaSheetRow key={c.id} title={c.name} selected={query.clientId === c.id} onClick={() => patch({ clientId: c.id, outletId: "" })} />)}
          </>
        ) : null}
        {outlets.length > 1 ? (
          <>
            <p className="pa-cap mt-4">Outlet</p>
            <PaSheetRow title="All outlets" selected={!query.outletId} onClick={() => patch({ outletId: "" })} />
            {outlets.map((o) => <PaSheetRow key={o.id} title={o.name} selected={query.outletId === o.id} onClick={() => patch({ outletId: o.id })} />)}
          </>
        ) : null}
      </PaSheet>
    </div>
  );
}
