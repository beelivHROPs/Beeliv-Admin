"use client";

/**
 * LIVE: the personal details the staff member saved on talent.beeliv.co (Profile, Personal details), read only
 * (org_staff_personal: same access rule as the staff record). Empty fields are left out. NIN and bank stay elsewhere.
 */
import { useEffect, useState } from "react";
import { opsInsights, rec, str } from "@/lib/admin/ops/insights-api";
import { contentIsLive } from "@/lib/admin/sops-training/service";
import { formatDate } from "@/lib/applicant/time";
import { DCard } from "./detail-kit";

const FIELDS: [string, string][] = [
  ["sex", "Sex"], ["relationshipStatus", "Relationship status"], ["birthday", "Birthday"], ["nationality", "Nationality"],
  ["stateOfOrigin", "State of origin"], ["lga", "LGA, province or tribe"], ["homeAddress", "Home address"],
];

export function LiveStaffPersonal({ staffId }: { staffId: string }) {
  const live = contentIsLive();
  const [got, setGot] = useState<{ id: string; status: "ready" | "error"; d: Record<string, string> } | null>(null);
  useEffect(() => {
    if (!live || !staffId) return;
    let on = true;
    opsInsights("staff-personal", staffId)
      .then((j) => {
        const r = rec(j.details);
        if (on) setGot({ id: staffId, status: "ready", d: Object.fromEntries(FIELDS.map(([k]) => [k, str(r[k])])) });
      })
      .catch(() => on && setGot({ id: staffId, status: "error", d: {} }));
    return () => {
      on = false;
    };
  }, [live, staffId]);
  if (!live) return null;
  const loading = !got || got.id !== staffId;
  const shown = loading ? [] : FIELDS.filter(([k]) => got.d[k]).map(([k, label]) => [label, k === "birthday" ? formatDate(got.d[k]) : got.d[k]]);
  return (
    <DCard title="Personal details">
      {loading ? <div className="ap-shimmer h-20 rounded-xl" role="status" aria-label="Loading personal details" /> : null}
      {!loading && got.status === "error" ? <p className="text-[14px] text-(--ap-muted)">Personal details could not be loaded. Reload the page to try again.</p> : null}
      {!loading && got.status === "ready" && shown.length === 0 ? <p className="text-[14px] text-(--ap-muted)">Not filled in yet. The staff member adds these in their Beeliv profile.</p> : null}
      {shown.length > 0 ? (
        <dl className="m-0 flex flex-col">
          {shown.map(([label, value]) => (
            <div key={label} className="flex items-start justify-between gap-4 border-t border-(--ap-line-2) py-2.5 first:border-t-0 first:pt-0">
              <dt className="text-[14px] text-(--ap-muted)">{label}</dt>
              <dd className="m-0 text-right text-[14.5px] font-semibold break-words text-(--ap-ink)">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </DCard>
  );
}
