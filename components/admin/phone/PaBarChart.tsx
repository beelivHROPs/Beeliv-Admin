"use client";

/**
 * THE phone bar chart (lead 2026-12-21: "there's this bar chart in the client artifact attendance analytics, I like it…
 * we could use it for mobile bar charts"). A 1:1 translation of the sheet PC_AnalyticsAttendance.dc.html, in this app's
 * own colours: caption, one big number, a plain-words line under it, then soft rounded bars with the latest (or the
 * highlighted) bar solid, and short labels under the bars. Every phone bar chart uses this; no other chart style.
 * Colour is never the only signal: the big number and the words say it, and the bars carry an accessible summary.
 */
import type { ReactNode } from "react";
import "./pa.css";

export interface PaBar { key: string; label: string; value: number; title?: string }

export function PaBarChart({ caption, value, line, lineTone, bars, highlight, summary, children }: {
  caption: string;
  /** The big number (e.g. "5", "96%"). */
  value: ReactNode;
  /** Plain words under the number (e.g. "Up 2 on last month"). */
  line?: ReactNode;
  lineTone?: "good" | "bad";
  bars: PaBar[];
  /** Index of the solid bar; defaults to the last one. */
  highlight?: number;
  /** One sentence for screen readers. */
  summary: string;
  children?: ReactNode;
}) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  const on = highlight ?? bars.length - 1;
  return (
    <div className="pa-card" style={{ padding: 16 }}>
      <span className="pa-cap block">{caption}</span>
      <b className="mt-0.5 block text-[32px] leading-tight tabular-nums">{value}</b>
      {line ? <span className={`pa-sub block whitespace-normal! ${lineTone === "good" ? "text-[#15803d]!" : lineTone === "bad" ? "text-[#b4233c]!" : ""}`}>{line}</span> : null}
      <div role="img" aria-label={summary} className="flex items-end gap-2 pt-1.5" style={{ height: 96 }}>
        {bars.map((b, i) => (
          <span
            key={b.key}
            title={`${b.title ?? b.label}: ${b.value}`}
            className="flex-1 rounded-[8px_8px_3px_3px]"
            style={{ height: `${Math.max(4, Math.round((b.value / max) * 100))}%`, background: i === on ? "var(--admin-primary)" : "color-mix(in srgb, var(--admin-primary) 20%, transparent)" }}
          />
        ))}
      </div>
      <div className="mt-1 flex gap-2 text-[11.5px] text-(--ap-muted)" aria-hidden="true">
        {bars.length > 7 ? (
          /* Too many bars to label each: first, middle and last only, so no label is cut off. */
          /* Long names (pipeline stages): first and last only, each cut to half the width, so they can never run together. */
          <span className="flex w-full justify-between gap-3">
            {(bars.every((b) => b.label.length <= 6) ? [0, Math.floor((bars.length - 1) / 2), bars.length - 1] : [0, bars.length - 1]).map((i, n, all) => (
              <span key={bars[i].key} className={`min-w-0 truncate ${all.length === 2 ? "max-w-[48%]" : ""} ${n === all.length - 1 ? "text-right" : ""}`}>{bars[i].label}</span>
            ))}
          </span>
        ) : bars.map((b) => <span key={b.key} className="min-w-0 flex-1 truncate text-center">{b.label}</span>)}
      </div>
      {children}
    </div>
  );
}
