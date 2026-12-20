/**
 * The job card exactly as applicants see it in the Talent app's Find jobs (design sheet project/PT_Jobs.dc.html):
 * photo, title, business, place, pay / type / shift chips, "Posted · Closes" and View role. Used by Admin's read-only
 * "How applicants see this" previews on phones (lead 2026-12-20: the old card is not what applicants see any more).
 * Talent colours (purple), because it shows the Talent app. Read-only: the caller wraps it in an inert box.
 */
import type { ApplicantJob } from "@/lib/applicant/jobs";

const PURPLE = "#5b087b";

/** "₦150,000 - ₦220,000 / month" -> "₦150k/mo" (the sheet's short chip). Falls back to the full line. */
function shortPay(pay: string | null, min: number | null | undefined): string | null {
  if (!pay) return null;
  if (typeof min === "number" && min > 0 && /month/i.test(pay)) return `₦${Math.round(min / 1000)}k/mo`;
  return pay;
}

export function TalentJobCard({ job }: { job: ApplicantJob }) {
  const pay = shortPay(job.pay, job.salary?.min ?? null);
  const chips = [job.employmentType, job.shift].filter(Boolean) as string[];
  return (
    <article className="rounded-[20px] bg-white p-3.5 text-[#1f1a20] shadow-[0_1px_2px_rgba(28,18,40,.05),0_12px_26px_-14px_rgba(28,18,40,.2)] [html[data-admin-theme=dark]_&]:bg-(--ap-surface) [html[data-admin-theme=dark]_&]:text-(--ap-ink)" style={{ fontFamily: "var(--font-phone-sans), system-ui, sans-serif" }}>
      <div className="flex gap-3.5">
        {job.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- preview of a public job photo
          <img src={job.image.src} alt="" className="size-[76px] flex-none rounded-2xl object-cover" />
        ) : (
          <span className="size-[76px] flex-none rounded-2xl bg-[#f1eef3]" aria-hidden="true" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <b className="min-w-0 flex-1 text-[17px] leading-tight break-words">{job.role}</b>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#625a64" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 4h10v16l-5-3.5L7 20z" /></svg>
          </div>
          <span className="mt-0.5 block text-[14px] text-[#625a64]">{job.company}</span>
          {job.location ? (
            <span className="mt-0.5 flex items-center gap-1 text-[13.5px] text-[#625a64]">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
              {job.location}
            </span>
          ) : null}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {pay ? <span className="inline-flex h-7 items-center rounded-full px-3 text-[13px] font-bold" style={{ background: "#f3e6f8", color: PURPLE }}>{pay}</span> : null}
        {chips.map((c) => <span key={c} className="inline-flex h-7 items-center rounded-full bg-[#f1eef3] px-3 text-[13px] font-semibold text-[#4a434c]">{c}</span>)}
      </div>
      <div className="mt-3 flex items-center gap-2 border-t border-[#f1eef3] pt-2.5 text-[12.5px] text-[#625a64]">
        <span className="min-w-0 flex-1">{[job.postedLabel, job.closes].filter(Boolean).join(" · ")}</span>
        <span className="text-[13.5px] font-bold" style={{ color: PURPLE }}>View role</span>
      </div>
    </article>
  );
}
