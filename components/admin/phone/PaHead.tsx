/**
 * Phone header card for a person: a copy of the APPROVED Offer header (lead 2026-12-21: "just like this").
 * Photo left (48px, drawn by the caller), bold name and detail line, status badge on the right. The name stays on one
 * line so a long badge ("Wants interview") can never squeeze it into several lines; the detail line may wrap to two.
 */
import type { ReactNode } from "react";

export function PaHead({ avatar, name, sub, chip }: { avatar: ReactNode; name: ReactNode; sub?: ReactNode; chip?: [label: ReactNode, tone: string] | null }) {
  return (
    <div className="pa-card flex items-center gap-3 p-3.5">
      <span className="flex-none">{avatar}</span>
      <span className="min-w-0 flex-1">
        <span className="pa-nm block truncate text-[17px]! leading-tight">{name}</span>
        {sub ? <span className="pa-sub mt-0.5 line-clamp-2 whitespace-normal! leading-snug">{sub}</span> : null}
      </span>
      {chip ? <span className={`pa-chip ${chip[1]} flex-none`}><span className="pa-dot" aria-hidden="true" />{chip[0]}</span> : null}
    </div>
  );
}
