"use client";

/**
 * Stage 3 phone "Business at a glance", translated from the sheet PA_Glance.dc.html. Same data as the desktop page
 * (useGlance); only the phone layout is new. COUNTS ONLY, never money.
 *   sliding bar ...... By client / By HR officer (the HR view only exists for Operations scope)
 *   tiles ............ the sheet's 3-across number tiles; desktop parity keeps all six key numbers
 *   charts ........... THE phone bar chart (PaBarChart, from the Client attendance analytics sheet)
 *   rows ............. one card: initials tile, name, grey counts line, badge on the right, arrow
 * The top bar carries the heading and the back arrow (lead 2026-12-21).
 */
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { PaArrow, PaEmpty } from "@/components/admin/phone/PaList";
import { ReportChartPanel } from "@/components/admin/reports/ReportCharts";
import { PaBarChart, type PaBar } from "@/components/admin/phone/PaBarChart";
import "@/components/admin/phone/pa.css";
import { StatusChip, type ChipTone } from "@/components/client/StatusChip";
import type { ReportChart } from "@/lib/admin/reports/types";
import type { GlanceData, GlanceTile, Workload } from "@/lib/admin/glance/types";

const WORKLOAD_TONE: Record<Workload, ChipTone> = { Light: "info", Balanced: "ok", Heavy: "bad" };

function initials(name: string) {
  const w = name.replace(/^the\s+/i, "").split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "") + (w[1]?.[0] ?? "")).toUpperCase() || "?";
}

function Initials({ name }: { name: string }) {
  return <span className="flex size-10 flex-none items-center justify-center rounded-xl bg-(--admin-tint) text-[13px] font-bold text-(--admin-primary)" aria-hidden="true">{initials(name)}</span>;
}

function Row({ href, lead, title, sub, badge }: { href?: string; lead: ReactNode; title: string; sub: ReactNode; badge: ReactNode }) {
  const inner = <>{lead}<span className="min-w-0 flex-1"><span className="pa-nm block">{title}</span><span className="pa-sub block">{sub}</span></span><span className="flex-none">{badge}</span>{href ? <PaArrow /> : null}</>;
  return href ? <Link href={href} className="pa-row">{inner}</Link> : <div className="pa-row">{inner}</div>;
}

function Tile({ t }: { t: GlanceTile }) {
  return (
    <Link href={t.href} className="pa-card p-3 text-center text-(--ap-ink)">
      <b className="block text-[22px] leading-tight text-(--ap-ink) tabular-nums">{t.value}</b>
      <span className="pa-sub block whitespace-normal! leading-snug">{t.label}</span>
      {t.sub && t.subTone === "bad" ? <span className="mt-0.5 block text-[11.5px] leading-snug font-semibold text-[#b4233c]">{t.sub}</span> : null}
    </Link>
  );
}

/** A report chart drawn as THE phone bar chart. Trend: months as bars, the latest month as the big number. Bars: stages. */
export function PhoneChart({ chart, line, lineTone }: { chart: ReportChart; line?: ReactNode; lineTone?: "good" | "bad" }) {
  const s = chart.spec;
  let bars: PaBar[] = [];
  let value: ReactNode = "";
  if (s.kind === "trend") {
    bars = s.points.map((p) => ({ key: p.id, label: p.label, value: p.value, title: p.title }));
    value = bars.length ? bars[bars.length - 1].value : 0;
  } else if (s.kind === "bars") {
    bars = s.rows.map((r) => ({ key: r.key, label: r.label, value: r.value }));
    value = bars.length ? bars[0].value : 0;
  } else {
    // Shares (donut) and parts over time (stacked) keep their Recharts chart: a plain bar would hide the split.
    return <ReportChartPanel chart={chart} />;
  }
  if (bars.length === 0) return null;
  const words = line ?? (s.kind === "bars" ? `${bars[0].label}, ${chart.subtitle?.toLowerCase() ?? ""}`.replace(/, $/, "") : s.kind === "trend" ? `${bars[bars.length - 1].title ?? bars[bars.length - 1].label}${chart.subtitle ? ` · ${chart.subtitle.toLowerCase()}` : ""}` : chart.subtitle);
  return <PaBarChart caption={chart.title} value={value} line={words} lineTone={lineTone} bars={bars} highlight={s.kind === "bars" ? 0 : undefined} summary={chart.summary} />;
}

export function PhoneGlance({ data, scopeSwitch }: { data: GlanceData; scopeSwitch?: ReactNode }) {
  const [view, setView] = useState<"client" | "hr">("client");
  const showHr = data.byHr !== null && view === "hr";
  const placements = data.tiles.find((t) => t.icon === "placements");
  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      {scopeSwitch}
      {data.byHr ? (
        <div className="pa-seg" role="group" aria-label="View">
          {([["client", "By client"], ["hr", "By HR officer"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>)}
        </div>
      ) : null}

      <div className="grid grid-cols-3 gap-2">
        {data.tiles.map((t) => <Tile key={t.key} t={t} />)}
      </div>
      {data.notShown.map((n) => <p key={n} className="m-0 text-[12.5px] text-(--ap-muted)">Not shown: {n}</p>)}

      {data.charts.map((c) => (
        <PhoneChart key={c.id} chart={c} line={c.id === "per-month" && placements?.delta ? placements.delta.text : undefined} lineTone={c.id === "per-month" && placements?.delta?.good != null ? (placements.delta.good ? "good" : "bad") : undefined} />
      ))}

      <p className="pa-cap" style={{ margin: "4px 0 -4px" }}>{showHr ? "By HR officer" : "By client"}</p>
      <div className="pa-card overflow-hidden">
        {showHr ? (
          data.byHr!.length === 0 ? <PaEmpty>No HR officers yet.</PaEmpty> : data.byHr!.map((r) => (
            <Row key={r.id} lead={<Initials name={r.name} />} title={r.name} sub={`${r.clients} ${r.clients === 1 ? "client" : "clients"} · ${r.openJobs} open jobs · ${r.placementsMonth} placed`} badge={<StatusChip tone={WORKLOAD_TONE[r.workload]}>{r.workload}</StatusChip>} />
          ))
        ) : data.byClient.length === 0 ? <PaEmpty>No clients yet.</PaEmpty> : data.byClient.map((r) => (
          <Row
            key={r.id}
            href={r.href}
            lead={<Initials name={r.name} />}
            title={r.name}
            sub={r.hr ? `${r.openJobs} open jobs · ${r.requestsWaiting} waiting · ${r.hr}` : <span className="font-bold text-[#b4233c]">No HR assigned</span>}
            badge={<StatusChip tone={r.statusTone as ChipTone}>{r.statusLabel}</StatusChip>}
          />
        ))}
      </div>
    </div>
  );
}
