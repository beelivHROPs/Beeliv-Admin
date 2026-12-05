"use client";

/**
 * LIVE: the applicant's saved profile (what they filled in on talent.beeliv.co, Profile), for HR who may already see this
 * application (docs/contracts/applicant-profile-views.sql). Read only. Empty fields are left out. Reuses the Overview card style.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Chip } from "@/components/applicant/primitives";
import { FoldCard } from "@/components/admin/Fold";

type Rec = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const strs = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);
const yesNo = (v: unknown) => (v === true ? "Yes" : v === false ? "No" : "");

function Facts({ items }: { items: { label: string; value: ReactNode }[] }) {
  const shown = items.filter((i) => i.value !== "" && i.value !== null);
  if (!shown.length) return null;
  return (
    <dl className="grid grid-cols-1 gap-x-8 gap-y-3.5 @min-[560px]:grid-cols-2">
      {shown.map((f) => (
        <div key={f.label} className="min-w-0">
          <dt className="text-[13px] font-bold tracking-wide text-(--ap-muted) uppercase">{f.label}</dt>
          <dd className="mt-0.5 text-[15px] leading-snug break-words text-(--ap-ink)">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function LiveProfile({ applicationId }: { applicationId: string }) {
  const [state, setState] = useState<{ status: "loading" | "ready" | "error"; p: Rec }>({ status: "loading", p: {} });
  useEffect(() => {
    let gone = false;
    fetch("/api/admin/applicant-profile", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ applicationId }) })
      .then((r) => r.json())
      .then((j) => !gone && setState(j?.ok === true ? { status: "ready", p: (j.profile ?? {}) as Rec } : { status: "error", p: {} }))
      .catch(() => !gone && setState({ status: "error", p: {} }));
    return () => {
      gone = true;
    };
  }, [applicationId]);

  const p = state.p;
  const ec = (p.emergencyContact ?? {}) as Rec;
  const history = (Array.isArray(p.employmentHistory) ? p.employmentHistory : []) as Rec[];
  const skills = Object.entries((p.skills ?? {}) as Record<string, unknown>).flatMap(([, list]) => strs(list));
  const empty = state.status === "ready" && Object.keys(p).length === 0;

  return (
    <FoldCard title="Profile">
      {state.status === "loading" ? <div className="ap-shimmer h-24 rounded-xl" role="status" aria-label="Loading profile" /> : null}
      {state.status === "error" ? <p className="text-[15px] text-(--ap-muted)">The profile could not be loaded. Reload the page to try again.</p> : null}
      {empty ? <p className="text-[15px] text-(--ap-muted)">The applicant hasn&apos;t filled in their profile yet.</p> : null}
      {state.status === "ready" && !empty ? (
        <div className="flex flex-col gap-5">
          <Facts items={[
            { label: "Preferred name", value: str(p.preferredName) },
            { label: "Gender", value: str(p.gender) },
            { label: "Date of birth", value: str(p.dateOfBirth) },
            { label: "Nationality", value: str(p.nationality) },
            { label: "Address", value: str(p.address) },
            { label: "State / LGA of origin", value: [str(p.state), str(p.lga)].filter(Boolean).join(", ") },
            { label: "WhatsApp", value: str(p.whatsapp) },
            { label: "Emergency contact", value: [str(ec.name), str(ec.relationship), str(ec.phone)].filter(Boolean).join(" · ") },
          ]} />
          <Facts items={[
            { label: "Professional title", value: str(p.title) },
            { label: "Availability", value: str(p.availability) },
            { label: "Expected salary", value: str(p.expectedSalary) },
            { label: "Preferred locations", value: strs(p.preferredLocations).join(", ") },
            { label: "Willing to work shifts", value: yesNo(p.willingShifts) },
            { label: "Weekends and holidays", value: yesNo(p.willingWeekendsHolidays) },
            { label: "Certifications", value: strs(p.certifications).join(", ") },
          ]} />
          {str(p.professionalSummary) ? <p className="text-[15px] leading-relaxed text-(--ap-ink-2)">{str(p.professionalSummary)}</p> : null}
          {history.length ? (
            <ul className="flex flex-col gap-3">
              {history.map((e, i) => (
                <li key={i} className="min-w-0 border-l-2 border-(--ap-tint-2) pl-3.5">
                  <b className="block text-[15px] break-words">{str(e.role)}</b>
                  <span className="text-[15px] break-words text-(--ap-muted)">{[str(e.company), str(e.period)].filter(Boolean).join(" · ")}</span>
                  {str(e.reasonForLeaving) ? <span className="block text-[14px] text-(--ap-muted)">Left: {str(e.reasonForLeaving)}</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
          {skills.length ? (
            <div className="flex flex-wrap gap-2">
              {skills.map((s) => (
                <Chip key={s} tone="violet">{s}</Chip>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </FoldCard>
  );
}
