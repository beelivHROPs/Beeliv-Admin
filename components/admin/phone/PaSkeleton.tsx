"use client";

/**
 * Stage 3 phone loading shimmers in the shape of the approved phone pages (pa.css): a list page (title, pills, one
 * card of rows) or a detail page (centred photo, name, number tiles, a card of rows). Phones only.
 */
import "./pa.css";

function Rows({ n }: { n: number }) {
  return (
    <div className="pa-card overflow-hidden">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="pa-row">
          <span className="ap-shimmer size-10 flex-none rounded-full" />
          <span className="min-w-0 flex-1">
            <span className="ap-shimmer block h-3.5 w-2/5 rounded" />
            <span className="ap-shimmer mt-2 block h-3 w-3/5 rounded" />
          </span>
          <span className="ap-shimmer h-6 w-16 flex-none rounded-full" />
        </div>
      ))}
    </div>
  );
}

export function PaSkeleton({ kind = "list", label = "Loading" }: { kind?: "list" | "detail"; label?: string }) {
  return (
    <div className="pa pa-body" style={{ gap: 12 }} role="status" aria-busy="true" aria-label={label}>
      {kind === "detail" ? (
        <>
          <div className="flex flex-col items-center gap-2">
            <span className="ap-shimmer size-[84px] rounded-full" />
            <span className="ap-shimmer mt-1 h-6 w-1/2 rounded" />
            <span className="ap-shimmer h-3.5 w-2/5 rounded" />
            <span className="ap-shimmer h-6 w-20 rounded-full" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map((i) => <span key={i} className="ap-shimmer h-[68px] rounded-[20px]" />)}
          </div>
          <Rows n={5} />
        </>
      ) : (
        <>
          <span className="ap-shimmer h-7 w-2/5 rounded" />
          <div className="flex gap-2 overflow-hidden">
            {[0, 1, 2, 3].map((i) => <span key={i} className="ap-shimmer h-9 w-20 flex-none rounded-full" />)}
          </div>
          <Rows n={6} />
        </>
      )}
    </div>
  );
}
