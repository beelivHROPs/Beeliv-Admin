"use client";

/**
 * Stage 3 phone report page, translated from the sheet PA_Report.dc.html. Same data, filters (in the URL) and rules as
 * the desktop ReportView; only the phone layout is new.
 *   sliding bar ...... period (30 / 90 / 180 days / Custom); custom shows the two dates under it
 *   two selects ...... Client and Vacancy (quiet, side by side; no pill rows, no Filters button: there is no search)
 *   tiles ............ every key figure, 3 across (desktop parity)
 *   charts ........... every chart: bars and trends as THE phone bar chart, shares / stacked parts in Recharts
 *   Records .......... one card of rows (first column, two more as the grey line, arrow when it opens a record)
 *   Export ........... shown as unavailable with the same note as desktop (never a fake working button)
 * The top bar carries the report name and the back arrow.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { PaArrow, PaEmpty } from "@/components/admin/phone/PaList";
import "@/components/admin/phone/pa.css";
import { DatePicker } from "@/components/applicant/form-fields";
import { PhoneChart } from "@/components/admin/glance/PhoneGlance";
import type { ReportData, ReportFacets } from "@/lib/admin/reports/types";
import { PERIODS } from "./meta";

const SEG_LABEL: Record<string, string> = { "30": "30 days", "90": "90 days", "180": "180 days", custom: "Custom" };
const ANY = "__any";

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <label className="pa-search relative min-w-0 flex-1">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="min-w-0 flex-1 appearance-none truncate border-0 bg-transparent pr-6 text-[15px] font-semibold text-(--ap-ink) outline-none">
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="pointer-events-none absolute right-3.5 text-(--ap-muted)"><path d="M6 9l6 6 6-6" /></svg>
    </label>
  );
}

export function PhoneReport({ data, status, retry, facets, period, onPeriod, clientId, onClient, vacancyId, onVacancy, from, to, today, onFrom, onTo, badRange, limit, onMore, narrowed, onClear }: {
  data: ReportData | null;
  status: string;
  retry: () => void;
  facets: ReportFacets | null | undefined;
  period: string;
  onPeriod: (v: string) => void;
  clientId: string;
  onClient: (v: string) => void;
  vacancyId: string;
  onVacancy: (v: string) => void;
  from: string;
  to: string;
  today: string;
  onFrom: (v: string) => void;
  onTo: (v: string) => void;
  badRange: boolean;
  limit: number;
  onMore: () => void;
  narrowed: boolean;
  onClear: () => void;
}) {
  if (status === "error") return <div className="pa pa-body"><div className="pa-card"><p className="pa-empty">We could not load this report. Check your connection and try again.</p><div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={retry}>Try again</button></div></div></div>;
  if (status === "restricted") return <div className="pa pa-body"><div className="pa-card"><p className="pa-empty">Your role cannot open this report.</p></div></div>;
  if (status === "empty" && !data?.rows.length && data?.workspaceEmpty) return <div className="pa pa-body"><div className="pa-card"><p className="pa-empty">No data to report yet. This report fills in as recruitment records are created.</p></div></div>;

  const vacOptions = (facets?.vacancies ?? []).filter((v) => !clientId || v.clientId === clientId);
  const shown = data?.rows.slice(0, limit) ?? [];
  const refreshing = status === "loading" && !!data;
  const subOf = (cells: Record<string, string>): ReactNode => data!.columns.slice(1, 3).map((c) => `${c.label} ${cells[c.key] ?? ""}`.trim()).join(" · ");

  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <div className="pa-seg" role="group" aria-label="Period">
        {PERIODS.map((p) => <button key={p.value} type="button" aria-pressed={period === p.value} onClick={() => onPeriod(p.value)}>{SEG_LABEL[p.value]}</button>)}
      </div>
      {period === "custom" ? (
        <div className="grid grid-cols-2 gap-2">
          <div><span className="pa-cap mb-1 block">From</span><DatePicker id="rp-from" title="From date" value={from} onChange={onFrom} max={to} /></div>
          <div><span className="pa-cap mb-1 block">To</span><DatePicker id="rp-to" title="To date" value={to} onChange={onTo} min={from} max={today} /></div>
        </div>
      ) : null}
      {badRange ? <p role="alert" className="m-0 text-[13px] font-semibold text-[#b4233c]">The start date must be on or before the end date.</p> : null}
      <div className="flex gap-2">
        <Select label="Client" value={clientId || ANY} onChange={onClient} options={[{ value: ANY, label: "All clients" }, ...(facets?.clients ?? []).map((c) => ({ value: c.id, label: c.name }))]} />
        <Select label="Vacancy" value={vacancyId || ANY} onChange={onVacancy} options={[{ value: ANY, label: "All jobs" }, ...vacOptions.map((v) => ({ value: v.id, label: v.name }))]} />
      </div>

      {!data ? (
        <div role="status" aria-label="Loading report" className="flex flex-col gap-3"><div className="ap-shimmer h-20 rounded-2xl" /><div className="ap-shimmer h-48 rounded-2xl" /><div className="ap-shimmer h-60 rounded-2xl" /></div>
      ) : (
        <div className={`flex flex-col gap-3 transition-opacity ${refreshing ? "bv-refreshing" : ""}`} aria-busy={refreshing}>
          <div className={`grid gap-2 ${data.kpis.length === 4 || data.kpis.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
            {data.kpis.map((k) => (
              <div key={k.key} className="pa-card p-3 text-center">
                <b className="block text-[22px] leading-tight text-(--ap-ink) tabular-nums">{k.value}</b>
                <span className="pa-sub block whitespace-normal! leading-snug">{k.label}</span>
              </div>
            ))}
          </div>

          {data.charts.map((c) => <PhoneChart key={c.id} chart={c} />)}

          <p className="pa-cap" style={{ margin: "4px 0 -4px" }}>Records ({data.total})</p>
          <div className="pa-card overflow-hidden">
            {data.total === 0 ? (
              <PaEmpty>{narrowed ? "No records match. Try a longer period or All clients." : "No records in this period."}</PaEmpty>
            ) : shown.map((r) => {
              const inner = <><span className="min-w-0 flex-1"><span className="pa-nm block">{r.cells[data.columns[0].key]}</span><span className="pa-sub block">{subOf(r.cells)}</span></span>{r.href ? <PaArrow /> : null}</>;
              return r.href ? <Link key={r.id} href={r.href} className="pa-row">{inner}</Link> : <div key={r.id} className="pa-row">{inner}</div>;
            })}
          </div>
          {data.total > limit ? <button type="button" className="pa-gbtn self-center" onClick={onMore}>Show more</button> : null}
          {narrowed && data.total === 0 ? <button type="button" className="pa-gbtn self-center" onClick={onClear}>Clear filters</button> : null}

          <button type="button" disabled className="pa-gbtn w-full justify-center opacity-60">Export</button>
          <p className="-mt-1 m-0 text-center text-[12.5px] text-(--ap-muted)">Export is currently unavailable.</p>
        </div>
      )}
    </div>
  );
}
