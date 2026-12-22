"use client";

/**
 * LIVE: the applicant's saved profile (what they filled in on talent.beeliv.co, Profile), for HR who may already see this
 * application (docs/contracts/applicant-profile-views.sql). Read only. Grouped under the same headings as the Talent
 * profile (lead 2026-12-22: everything in the Talent profile shows to Admin, on every device).
 * Desktop/tablet: LiveProfile (live only, as before). Phone: PhoneProfileGroups (sample profile on localhost only).
 */
import { useEffect, useState, type ReactNode } from "react";
import { Chip } from "@/components/applicant/primitives";
import { FoldCard } from "@/components/admin/Fold";
import { teamAccessMode } from "@/lib/admin/team-access/mode";

type Rec = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const strs = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);
const yesNo = (v: unknown) => (v === true ? "Yes" : v === false ? "No" : "");

/** Localhost prototype only (never reached on live: teamAccessMode() === "live" always fetches). */
const SAMPLE: Rec = {
  gender: "Female", dateOfBirth: "1998-03-04", nationality: "Nigerian", address: "12 Sample Street, Abuja", state: "Kogi", lga: "Lokoja",
  whatsapp: "+234 800 000 0001", emergencyContact: { name: "Sample Contact", relationship: "Sister", phone: "+234 800 000 0002" },
  availability: "Immediately", expectedSalary: "₦120,000", preferredLocations: ["Abuja"], willingShifts: true, willingWeekendsHolidays: true,
  professionalSummary: "Front-of-house professional with three years in busy venues. (Sample text.)",
  employmentHistory: [{ role: "Waiter", company: "Sample Lounge", period: "Jan 2022 – Dec 2023", reasonForLeaving: "Relocated" }, { role: "Host", company: "Sample Grill", period: "2020 – 2021", reasonForLeaving: "" }],
  skills: { Floor: ["Table service", "Upselling"], Bar: ["Cocktails"] }, certifications: ["Food hygiene (sample)"],
};

export type ProfileLoad = { status: "loading" | "ready" | "error"; p: Rec };

export function useApplicantProfile(applicationId: string): ProfileLoad {
  const live = teamAccessMode() === "live";
  const [state, setState] = useState<ProfileLoad>(live ? { status: "loading", p: {} } : { status: "ready", p: SAMPLE });
  useEffect(() => {
    if (!live) return;
    let gone = false;
    fetch("/api/admin/applicant-profile", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ applicationId }) })
      .then((r) => r.json())
      .then((j) => !gone && setState(j?.ok === true ? { status: "ready", p: (j.profile ?? {}) as Rec } : { status: "error", p: {} }))
      .catch(() => !gone && setState({ status: "error", p: {} }));
    return () => {
      gone = true;
    };
  }, [applicationId, live]);
  return state;
}

type Row = { label: string; value: string };
type Job = { role: string; at: string; left: string };
export type ProfileView = { personal: Row[]; contact: Row[]; emergency: Row[]; prefs: Row[]; summary: string; jobs: Job[]; skills: string[]; certs: string[] };

/** The Talent profile's sections, in its order. Empty values are kept and shown as "Not added". */
export function profileView(p: Rec): ProfileView {
  const ec = (p.emergencyContact ?? {}) as Rec;
  return {
    personal: [
      { label: "Gender", value: str(p.gender) },
      { label: "Date of birth", value: str(p.dateOfBirth) },
      { label: "Nationality", value: str(p.nationality) },
      { label: "State of origin", value: str(p.state) },
      { label: "LGA", value: str(p.lga) },
    ],
    contact: [
      { label: "Address", value: str(p.address) },
      { label: "WhatsApp", value: str(p.whatsapp) },
    ],
    emergency: [
      { label: "Name", value: str(ec.name) },
      { label: "Relationship", value: str(ec.relationship) },
      { label: "Phone", value: str(ec.phone) },
    ],
    prefs: [
      { label: "Availability", value: str(p.availability) },
      { label: "Expected salary", value: str(p.expectedSalary) },
      { label: "Preferred locations", value: strs(p.preferredLocations).join(", ") },
      { label: "Willing to work shifts", value: yesNo(p.willingShifts) },
      { label: "Weekends and holidays", value: yesNo(p.willingWeekendsHolidays) },
    ],
    summary: str(p.professionalSummary),
    jobs: (Array.isArray(p.employmentHistory) ? (p.employmentHistory as Rec[]) : []).map((e) => ({
      role: str(e.role) || "Role not given",
      at: [str(e.company), str(e.period)].filter(Boolean).join(" · "),
      left: str(e.reasonForLeaving),
    })),
    skills: Object.values((p.skills ?? {}) as Record<string, unknown>).flatMap((list) => strs(list)),
    certs: strs(p.certifications),
  };
}

const NOT_ADDED = "Not added";

function Facts({ items }: { items: Row[] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-8 gap-y-3.5 @min-[560px]:grid-cols-2">
      {items.map((f) => (
        <div key={f.label} className="min-w-0">
          <dt className="text-[13px] font-bold tracking-wide text-(--ap-muted) uppercase">{f.label}</dt>
          <dd className={`mt-0.5 text-[15px] leading-snug break-words ${f.value ? "text-(--ap-ink)" : "text-(--ap-muted)"}`}>{f.value || NOT_ADDED}</dd>
        </div>
      ))}
    </dl>
  );
}

function Head({ children }: { children: ReactNode }) {
  return <h3 className="m-0 mb-2.5 text-[15px] font-bold text-(--ap-ink)">{children}</h3>;
}

export function LiveProfile({ applicationId }: { applicationId: string }) {
  const state = useApplicantProfile(applicationId);
  const empty = state.status === "ready" && Object.keys(state.p).length === 0;
  const v = profileView(state.p);

  return (
    <FoldCard title="Profile">
      {state.status === "loading" ? <div className="ap-shimmer h-24 rounded-xl" role="status" aria-label="Loading profile" /> : null}
      {state.status === "error" ? <p className="text-[15px] text-(--ap-muted)">The profile could not be loaded. Reload the page to try again.</p> : null}
      {empty ? <p className="text-[15px] text-(--ap-muted)">The applicant hasn&apos;t filled in their profile yet.</p> : null}
      {state.status === "ready" && !empty ? (
        <div className="flex flex-col gap-6">
          <section><Head>Personal information</Head><Facts items={v.personal} /></section>
          <section><Head>Contact</Head><Facts items={v.contact} /></section>
          <section><Head>Emergency contact</Head><Facts items={v.emergency} /></section>
          <section><Head>Job preferences</Head><Facts items={v.prefs} /></section>
          <section>
            <Head>About me</Head>
            <p className={`m-0 text-[15px] leading-relaxed ${v.summary ? "text-(--ap-ink-2)" : "text-(--ap-muted)"}`}>{v.summary || NOT_ADDED}</p>
          </section>
          <section>
            <Head>Work experience</Head>
            {v.jobs.length ? (
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {v.jobs.map((e, i) => (
                  <li key={i} className="min-w-0 border-l-2 border-(--ap-tint-2) pl-3.5">
                    <b className="block text-[15px] break-words">{e.role}</b>
                    {e.at ? <span className="text-[15px] break-words text-(--ap-muted)">{e.at}</span> : null}
                    {e.left ? <span className="block text-[14px] text-(--ap-muted)">Left: {e.left}</span> : null}
                  </li>
                ))}
              </ul>
            ) : <p className="m-0 text-[15px] text-(--ap-muted)">{NOT_ADDED}</p>}
          </section>
          <section>
            <Head>Skills and expertise</Head>
            {v.skills.length ? <div className="flex flex-wrap gap-2">{v.skills.map((s) => <Chip key={s} tone="violet">{s}</Chip>)}</div> : <p className="m-0 text-[15px] text-(--ap-muted)">{NOT_ADDED}</p>}
          </section>
          <section>
            <Head>Certifications</Head>
            {v.certs.length ? <div className="flex flex-wrap gap-2">{v.certs.map((s) => <Chip key={s} tone="violet">{s}</Chip>)}</div> : <p className="m-0 text-[15px] text-(--ap-muted)">{NOT_ADDED}</p>}
          </section>
        </div>
      ) : null}
    </FoldCard>
  );
}
