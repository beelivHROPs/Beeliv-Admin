import Link from "next/link";
import { rowOpenClick, rowOpenKey } from "@/components/admin/RowClick";
import { Fragment, isValidElement, type ReactNode } from "react";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";

/**
 * Read-only record table that reflows by container width: a header row and
 * columns when wide, labelled stacked rows when narrow. No horizontal scroll.
 * `cols` is a Tailwind grid-template class (arbitrary value) used from 560px.
 */
/** Phone only: `status` = index of the status column (shown on the right; default the last column); `skip` = columns left
 *  out on phone (e.g. an "Open" link when the whole row opens); a row's `href` makes the whole phone row a link. */
export function DataTable({ label, heads, cols, rows, status, skip = [] }: { label: string; heads: string[]; cols: string; status?: number; skip?: number[]; rows: { key: string; cells: ReactNode[]; /** Opens the row's details; the whole row becomes clickable. */ onOpen?: () => void; openLabel?: string; href?: string }[] }) {
  const phone = useIsPhone();
  // Stage 3 phone: one list row per record (locked rule 3): first column as the title, the middle columns on one grey
  // line, the last column (the status) on the right, an arrow when the row opens. Desktop and tablet keep the table.
  if (phone) {
    const empty = (c: unknown) => c === null || c === undefined || c === "" || c === "-" || c === "—";
    // Placeholder cells (e.g. a muted "-" span) are left out of the phone line.
    const blank = (c: ReactNode) => empty(c) || (isValidElement(c) && typeof c.type === "string" && ["-", "—"].includes((c.props as { children?: unknown }).children as string));
    return (
      <div role="list" aria-label={label}>
        {rows.map((r) => {
          const si = status ?? r.cells.length - 1;
          const mid = r.cells.filter((c, i) => i > 0 && i !== si && !skip.includes(i) && !blank(c));
          const last = r.cells.length > 1 && si > 0 && !skip.includes(si) ? r.cells[si] : null;
          const body = (
            <>
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-[15px] font-bold text-(--ap-ink)">{r.cells[0]}</span>
                {mid.length ? <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted)">{mid.map((c, i) => <Fragment key={i}>{i ? " · " : ""}{c}</Fragment>)}</span> : null}
              </span>
              {!blank(last) ? <span className="flex-none text-[13px]">{last}</span> : null}
              {r.onOpen || r.href ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="flex-none text-(--ap-muted)"><path d="M9 6l6 6-6 6" /></svg> : null}
            </>
          );
          // The approved phone row (pa.css .pa-row) inside the page's .pa scope.
          const rowCls = "pa-row";
          if (r.href) return <Link key={r.key} role="listitem" href={r.href} className={rowCls}>{body}</Link>;
          return (
            <div
              key={r.key}
              role="listitem"
              {...(r.onOpen ? { tabIndex: 0, "aria-label": r.openLabel, onClick: rowOpenClick(r.onOpen), onKeyDown: rowOpenKey(r.onOpen) } : {})}
              className={`${r.onOpen ? "cursor-pointer " : ""}${rowCls}`}
            >
              {body}
            </div>
          );
        })}
      </div>
    );
  }
  return (
    <div role="table" aria-label={label} className="@container">
      <div role="row" className={`hidden gap-x-4 border-b border-(--ap-line) px-1 pb-2 text-[12px] font-bold tracking-wide text-(--ap-muted) uppercase @min-[560px]:grid ${cols}`}>
        {heads.map((h) => (
          <span key={h} role="columnheader">
            {h}
          </span>
        ))}
      </div>
      {rows.map((r) => (
        <div
          key={r.key}
          role="row"
          {...(r.onOpen ? { tabIndex: 0, "aria-label": r.openLabel, onClick: rowOpenClick(r.onOpen), onKeyDown: rowOpenKey(r.onOpen) } : {})}
          className={`${r.onOpen ? "cursor-pointer hover:bg-(--ap-tint-soft) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--ap-violet) " : ""}ad-clickrow grid grid-cols-1 gap-x-4 gap-y-1.5 border-b border-(--ap-line-2) px-1 py-3 text-[14px] last:border-b-0 @min-[560px]:items-center ${cols}`}>
          {r.cells.map((c, i) => (
            <div key={heads[i]} role="cell" className="min-w-0 break-words">
              <span className="mr-2 text-[12px] font-bold tracking-wide text-(--ap-muted) uppercase @min-[560px]:hidden">{heads[i]}</span>
              {c}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
