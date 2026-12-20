"use client";

/**
 * Stage 3 phone Activity, from the design sheet (PA_Activity): pills All / Approvals / Assignments / Invitations,
 * rows grouped by day (icon tile, "Who did what", detail · time). A row opens a drawer with the same facts as desktop
 * and "Open the record". Search + Filters (person, action, record, date) keep desktop parity. Read only; protected
 * records only say their details are hidden.
 */
import { createElement, useRef, useState, type ComponentType, type SVGProps } from "react";
import Link from "next/link";
import { useUrlParams } from "@/components/admin/applicants/url";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import "@/components/admin/phone/pa.css";
import { BriefcaseBusiness, FileCheck2, FileText, LockKeyhole, Mail, ScrollText, UsersRound, CalendarCheck, Files } from "@/components/applicant/icons";
import { useActivity } from "@/lib/admin/ops/activity-hooks";
import type { ActivityAction, ActivityEntityType, ActivityEvent, ActivityQuery, ActivityRange } from "@/lib/admin/ops/activity-types";
import { ACTION_LABEL, clock, dayHeading, fullWhen, isAction, isRange, isType, RANGE_LABEL, TYPE_LABEL, TYPE_ONE, VERB } from "./ActivityView";

const STEP = 30;
type Icon = ComponentType<SVGProps<SVGSVGElement>>;
const ICON: Partial<Record<ActivityEntityType, Icon>> = { approval: FileCheck2, invitation: Mail, client: BriefcaseBusiness, vacancy: BriefcaseBusiness, document: Files, agreement: ScrollText, application: FileText, offer: FileText, leave: CalendarCheck, schedule: CalendarCheck, hr: UsersRound, sop: ScrollText };
type Pill = "all" | "approvals" | "assignments" | "invitations";
const PILLS: { key: Pill; label: string }[] = [{ key: "all", label: "All" }, { key: "approvals", label: "Approvals" }, { key: "assignments", label: "Assignments" }, { key: "invitations", label: "Invitations" }];

export function PhoneActivity() {
  const url = useUrlParams();
  const [tick, setTick] = useState(0);
  void tick;
  const a = url.get("action");
  const t = url.get("type");
  const r = url.get("range");
  const query: ActivityQuery = { search: url.get("q"), action: isAction(a) ? a : "", actorId: url.get("actor"), entityType: isType(t) ? t : "", range: isRange(r) ? r : "" };
  const live = useActivity(query);
  const [last, setLast] = useState<typeof live.data>(null);
  if (live.data && live.data !== last) setLast(live.data);
  const page = live.data ?? last;
  const [limit, setLimit] = useState(STEP);
  const [open, setOpen] = useState<ActivityEvent | null>(null);
  const [filters, setFilters] = useState(false);
  const [text, setText] = useState(query.search);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const set = (p: Record<string, string | undefined>) => { url.set(p); setLimit(STEP); setTick((x) => x + 1); };
  const onSearch = (v: string) => { setText(v); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => set({ q: v.trim() || undefined }), 250); };
  const pill: Pill | null = !query.action && !query.entityType ? "all" : query.entityType === "approval" && !query.action ? "approvals" : query.action === "assigned" && !query.entityType ? "assignments" : query.entityType === "invitation" && !query.action ? "invitations" : null;
  const pick = (p: Pill) => set({ action: p === "assignments" ? "assigned" : undefined, type: p === "approvals" ? "approval" : p === "invitations" ? "invitation" : undefined });
  const narrowed = [query.actorId, query.range, pill === null ? "x" : ""].filter(Boolean).length;

  const shown = page?.rows.slice(0, limit) ?? [];
  const days: { heading: string; rows: ActivityEvent[] }[] = [];
  shown.forEach((e) => { const h = dayHeading(e.at); const g = days[days.length - 1]; if (g && g.heading === h) g.rows.push(e); else days.push({ heading: h, rows: [e] }); });

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <div className="flex gap-2">
        <label className="pa-search">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></svg>
          <input type="search" aria-label="Search a person or record" placeholder="Search a person or record" value={text} onChange={(e) => onSearch(e.target.value)} />
        </label>
        <button type="button" className="pa-gbtn flex-none" onClick={() => setFilters(true)} style={narrowed ? { borderColor: "var(--admin-primary)", color: "var(--admin-primary)" } : undefined}>{narrowed ? `Filters · ${narrowed}` : "Filters"}</button>
      </div>
      <div role="group" aria-label="Filter" className="pa-pills">
        {PILLS.map((p) => <button key={p.key} type="button" className="pa-pill" aria-pressed={pill === p.key} onClick={() => pick(p.key)}>{p.label}</button>)}
      </div>
      {live.status === "restricted" ? <div className="pa-card"><p className="pa-empty">Only Operations can open Activity.</p></div>
        : live.status === "error" && !page ? <div className="pa-card"><p className="pa-empty">Activity could not load. Check your connection and try again.</p><div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={live.retry}>Try again</button></div></div>
        : !page ? <div className="pa-card" role="status" aria-label="Loading">{[0, 1, 2, 3].map((i) => <div key={i} className="pa-row"><span className="ap-shimmer size-10 rounded-xl" /><span className="flex-1"><span className="ap-shimmer block h-3.5 w-3/5 rounded" /><span className="ap-shimmer mt-2 block h-3 w-2/5 rounded" /></span></div>)}</div>
        : page.workspaceEmpty ? <div className="pa-card"><p className="pa-empty">No activity yet. Approvals, invitations, assignments and published jobs show here as they happen.</p></div>
        : page.total === 0 ? <div className="pa-card"><p className="pa-empty">Nothing matches. Try another name or clear the filters.</p></div>
        : (
          <>
            {days.map((d) => (
              <section key={d.heading} aria-label={d.heading} className="flex flex-col gap-2">
                <p className="pa-cap">{d.heading}</p>
                <div className="pa-card overflow-hidden">
                  {d.rows.map((e) => (
                    <button key={e.id} type="button" aria-haspopup="dialog" onClick={() => setOpen(e)} className="pa-row w-full text-left">
                      <span className="pa-tile-ic soft" aria-hidden="true">{createElement(ICON[e.entityType] ?? FileText, { className: "size-[18px]" })}</span>
                      <span className="min-w-0 flex-1">
                        <span className="pa-nm block whitespace-normal!">{e.actorName} {VERB[e.action]} {e.entityLabel}</span>
                        <span className="pa-sub block">{e.before && e.after ? `${e.before} to ${e.after} · ` : e.after || e.before ? `${e.after ?? e.before} · ` : ""}{clock(e.at)}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
            {limit < page.total ? <div className="pa-more"><button type="button" className="pa-gbtn" onClick={() => setLimit((n) => n + STEP)}>Show more</button></div> : null}
          </>
        )}

      <PaSheet title={open ? `${open.actorName} ${VERB[open.action]}` : ""} open={!!open} onClose={() => setOpen(null)} foot={open?.entityHref ? <Link href={open.entityHref} className="pa-pbtn flex items-center justify-center text-white!">Open the record</Link> : undefined}>
        {open ? (
          <div className="pa-card">
            {[["Record", open.entityLabel], ["Who", `${open.actorName}, ${open.actorRole}`], ["When", fullWhen(open.at)], ["Action", ACTION_LABEL[open.action]], ["Record type", TYPE_ONE[open.entityType]], ...(open.before ? [["Before", open.before]] : []), ...(open.after ? [["After", open.after]] : []), ...(open.note ? [["Note", open.note]] : []), ["Reference", open.reference]].map(([k, v]) => <div key={k} className="pa-kv"><span>{k}</span><b className="break-all">{v}</b></div>)}
            {open.sensitive ? <p className="flex items-start gap-2 px-3.5 pb-3.5 text-[13px] text-(--ap-muted)"><LockKeyhole className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />Protected personal details are never shown in Activity.</p> : null}
          </div>
        ) : null}
      </PaSheet>

      <PaSheet title="Filters" open={filters} onClose={() => setFilters(false)} foot={<button type="button" className="pa-pbtn" onClick={() => setFilters(false)}>{page ? `Show ${page.total} ${page.total === 1 ? "event" : "events"}` : "Done"}</button>}>
        <p className="pa-cap mt-1">When</p>
        <PaSheetRow title="Any time" selected={!query.range} onClick={() => set({ range: undefined })} />
        {(Object.keys(RANGE_LABEL) as Exclude<ActivityRange, "">[]).map((k) => <PaSheetRow key={k} title={RANGE_LABEL[k]} selected={query.range === k} onClick={() => set({ range: k })} />)}
        {page && page.facets.actors.length > 1 ? (<><p className="pa-cap mt-4">Person</p><PaSheetRow title="Anyone" selected={!query.actorId} onClick={() => set({ actor: undefined })} />{page.facets.actors.map((x) => <PaSheetRow key={x.id} title={x.name} selected={query.actorId === x.id} onClick={() => set({ actor: x.id })} />)}</>) : null}
        <p className="pa-cap mt-4">Action</p>
        <PaSheetRow title="Any action" selected={!query.action} onClick={() => set({ action: undefined })} />
        {(Object.keys(ACTION_LABEL) as ActivityAction[]).map((k) => <PaSheetRow key={k} title={ACTION_LABEL[k]} selected={query.action === k} onClick={() => set({ action: k })} />)}
        <p className="pa-cap mt-4">Record</p>
        <PaSheetRow title="Any record" selected={!query.entityType} onClick={() => set({ type: undefined })} />
        {(Object.keys(TYPE_LABEL) as ActivityEntityType[]).map((k) => <PaSheetRow key={k} title={TYPE_LABEL[k]} selected={query.entityType === k} onClick={() => set({ type: k })} />)}
      </PaSheet>
    </div>
  );
}
