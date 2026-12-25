"use client";

/**
 * BeelivArea: THE chart (lead 2026-12-20: "I want Recharts, not bar charts ... settle for a proper Recharts design
 * and lock it in"). Same look as the Recharts option in the earlier ours-vs-Recharts comparison
 * (components/client/compare/ChartsCompare.tsx, "Attendance trend"): smooth monotone line 3.5px with a soft glow,
 * a fill fading to nothing, dashed horizontal grid, light day labels, 3 light y ticks zoomed to the data, a dashed
 * cursor and a small card tooltip; the active point is a white dot with a coloured ring.
 * Colours come from the app theme (--ap-violet etc.), so it follows each app and dark mode. Load with ssr:false.
 */
import { useEffect, useId, useRef, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type AreaPoint = { label: string; /** null = no data that day: the label stays on the axis and the line breaks there. */ value: number | null; /** Tooltip heading; defaults to label. */ title?: string };

function useTheme() {
  const ref = useRef<HTMLDivElement>(null);
  const [c, setC] = useState({ line: "#8b2252", grid: "#e7e3eb", muted: "#7a727c", surface: "#fff", ink: "#1f1a20", edge: "#e6e0ea" });
  useEffect(() => {
    const read = () => {
      const el = ref.current;
      if (!el) return;
      const cs = getComputedStyle(el);
      const g = (n: string, f: string) => cs.getPropertyValue(n).trim() || f;
      setC({ line: g("--chart-line", g("--ap-violet", "#8b2252")), grid: g("--ap-line", "#e7e3eb"), muted: g("--ap-muted", "#7a727c"), surface: g("--ap-surface", "#fff"), ink: g("--ap-ink", "#1f1a20"), edge: g("--ap-line", "#e6e0ea") });
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-admin-theme", "class", "style"] });
    return () => mo.disconnect();
  }, []);
  return { ref, c };
}

export function BeelivArea({ points, name, unit = "", summary, height = 200, percent = false }: { points: AreaPoint[]; name: string; unit?: string; summary: string; height?: number; /** 0-100 values: zoom the axis to the data, capped at 100. */ percent?: boolean }) {
  const id = useId().replace(/:/g, "");
  const { ref, c } = useTheme();
  const vals = points.flatMap((p) => (p.value === null ? [] : [p.value]));
  if (points.length < 2 || vals.length === 0) return null;
  // A day with data but no neighbour with data would draw nothing on its own: give it a dot.
  const lone = (i: number) => points[i]?.value !== null && points[i - 1]?.value == null && points[i + 1]?.value == null;
  const step = percent ? 5 : Math.max(1, Math.ceil((Math.max(...vals) - Math.min(...vals) + 1) / 4));
  let lo = Math.max(0, Math.floor((Math.min(...vals) - (percent ? 8 : step)) / step) * step);
  let hi = Math.ceil((Math.max(...vals) + (percent ? 3 : step)) / step) * step;
  if (percent) hi = Math.min(100, hi);
  if (hi <= lo) { lo = Math.max(0, lo - step); hi = lo + step * 2; }
  const mid = Math.round((lo + hi) / 2);
  const axis = { fontSize: 11, fill: c.muted };
  return (
    <div ref={ref} role="img" aria-label={summary} style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height }}>
        <AreaChart data={points} margin={{ top: 16, right: 12, left: -8, bottom: 0 }}>
          <defs>
            <linearGradient id={`ba-fill-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={c.line} stopOpacity={0.38} />
              <stop offset="55%" stopColor={c.line} stopOpacity={0.12} />
              <stop offset="1" stopColor={c.line} stopOpacity={0} />
            </linearGradient>
            <filter id={`ba-glow-${id}`} x="-10%" y="-20%" width="120%" height="150%">
              <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor={c.line} floodOpacity="0.32" />
            </filter>
          </defs>
          <CartesianGrid stroke={c.grid} strokeDasharray="2 6" strokeOpacity={0.7} vertical={false} />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} tickMargin={8} interval={points.length > 7 ? Math.ceil(points.length / 4) - 1 : 0} />
          <YAxis domain={[lo, hi]} ticks={[lo, mid, hi]} tickFormatter={(n) => `${n}${unit}`} tick={axis} tickLine={false} axisLine={false} width={44} />
          <Tooltip
            cursor={{ stroke: c.line, strokeOpacity: 0.35, strokeWidth: 1.5, strokeDasharray: "4 4" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as AreaPoint;
              return (
                <div style={{ background: c.surface, color: c.ink, borderColor: c.edge }} className="rounded-xl border px-3 py-2 text-[13px] shadow-md">
                  <b className="mb-1 block">{p.title ?? p.label}</b>
                  <span className="flex items-center justify-between gap-4"><span className="flex items-center gap-1.5"><i className="size-2 rounded-full" style={{ background: c.line }} />{name}</span><b className="tabular-nums">{p.value === null ? "No data" : `${p.value}${unit}`}</b></span>
                </div>
              );
            }}
          />
          <Area type="monotone" dataKey="value" name={name} stroke={c.line} strokeWidth={3.5} strokeLinecap="round" fill={`url(#ba-fill-${id})`} style={{ filter: `url(#ba-glow-${id})` }}
            dot={(d: { cx?: number; cy?: number; index?: number }) => (d.index !== undefined && lone(d.index) && d.cx !== undefined && d.cy !== undefined ? <circle key={d.index} cx={d.cx} cy={d.cy} r={4.5} fill={c.line} /> : <g key={d.index} />)}
            activeDot={{ r: 7, fill: c.surface, stroke: c.line, strokeWidth: 3.5 }} animationDuration={1100} animationEasing="ease-out" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
