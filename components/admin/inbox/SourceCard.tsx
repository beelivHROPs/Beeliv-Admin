"use client";

/**
 * The first message of a website enquiry or staff request, laid out as labelled details (lead 2026-12-01): who to contact,
 * where (state, capital / city, local government), what they need, and their own words. Empty fields are left out.
 */
import type { ReactNode } from "react";
import { toast } from "@/components/ui/toast";
import type { CaseSource } from "@/lib/admin/inbox/cases";

export const NEEDS: Record<string, string> = { recruitment: "Recruitment", training: "Training", audit: "Audit", systems: "Systems", unsure: "Not sure yet" };
export const PROGRESS: Record<string, string> = { submitted: "Submitted", "under-review": "Under review", "in-recruitment": "In recruitment", "candidates-submitted": "Candidates submitted", closed: "Closed" };
export const sourceDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso.slice(0, 10)}T00:00:00Z`)) : iso);

/** The website sends "Capital / city, Local government, State". Anything else is shown whole rather than guessed at. */
export function splitLocation(v: string): { state: string; city: string; lga: string } | null {
  const parts = v.split(",").map((x) => x.trim());
  return parts.length === 3 && parts.every(Boolean) ? { city: parts[0], lga: parts[1], state: parts[2] } : null;
}

type Item = [label: string, value: ReactNode];
const has = (i: Item) => i[1] !== "" && i[1] !== null && i[1] !== undefined;

function place(v: string): Item[] {
  const p = splitLocation(v);
  return p ? [["State", p.state], ["Capital / city", p.city], ["Local government", p.lga]] : [["Location", v]];
}

function Contact({ href, value }: { href: string; value: string }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      toast.add({ title: "Copied", type: "success" });
    } catch {
      toast.add({ title: "Couldn't copy", description: "Select the text and copy it.", type: "error" });
    }
  }
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <a href={href} className="font-bold break-all text-(--ap-violet) hover:underline">
        {value}
      </a>
      <button type="button" onClick={() => void copy()} className="rounded-full border border-(--ap-line) px-2.5 py-0.5 text-[12px] font-bold text-(--ap-ink-2) hover:bg-(--ap-line-2)">
        Copy
      </button>
    </span>
  );
}

function Group({ title, items }: { title: string; items: Item[] }) {
  const shown = items.filter(has);
  if (shown.length === 0) return null;
  return (
    <section className="border-t border-(--ap-line-2) px-5 py-4 first:border-t-0">
      <h3 className="m-0 mb-2.5 text-[12px] font-bold tracking-[.07em] text-(--ap-violet) uppercase">{title}</h3>
      <dl className="m-0 grid grid-cols-2 gap-x-6 gap-y-3 max-[480px]:grid-cols-1">
        {shown.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-[12.5px] text-(--ap-muted)">{k}</dt>
            <dd className="m-0 mt-0.5 text-[15px] leading-snug font-semibold break-words text-(--ap-ink)">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function SourceCard({ s, footer }: { s: CaseSource; footer: ReactNode }) {
  const enquiry = s.kind === "enquiry";
  // The start place is only repeated when it differs from the business's own.
  const otherPlace = s.recruitment?.location && s.recruitment.location !== s.location ? s.recruitment.location : "";
  return (
    <article className="w-full max-w-[680px] self-start overflow-hidden rounded-2xl rounded-tl-md border border-(--ap-line) bg-(--ap-surface) text-(--ap-ink)">
      {enquiry ? (
        <>
          <Group title="Contact" items={[["Name", s.name], ["Job title", s.jobTitle], ["Phone", s.phone ? <Contact key="p" href={`tel:${s.phone}`} value={s.phone} /> : ""], ["Email", s.email ? <Contact key="e" href={`mailto:${s.email}`} value={s.email} /> : ""], ["Best time to call", s.bestTime]]} />
          <Group title="Business" items={[["Business name", s.business], ["Outlet", s.outlet], ...(s.location ? place(s.location) : [])]} />
          <Group title="What they need" items={[["Services", s.needs.map((n) => NEEDS[n] ?? n).join(", ")]]} />
          {s.recruitment ? <Group title="Recruitment" items={[["Roles", s.recruitment.roles], ["Number needed", s.recruitment.headcount], ["Start date", sourceDate(s.recruitment.startDate)], ...(otherPlace ? place(otherPlace) : [])]} /> : null}
          {s.training ? <Group title="Training" items={[["Topics", s.training.topics], ["Team size", s.training.teamSize]]} /> : null}
        </>
      ) : (
        <Group title="Staff request" items={[["Role", s.role], ["Number needed", s.headcount], ["Department", s.department], ["Needed from", sourceDate(s.startDate)], ["Reason", s.reason], ["Progress", PROGRESS[s.progress] ?? s.progress]]} />
      )}
      {s.message ? (
        <section className="border-t border-(--ap-line-2) px-5 py-4">
          <h3 className="m-0 mb-1.5 text-[12px] font-bold tracking-[.07em] text-(--ap-violet) uppercase">{enquiry ? "Their message" : "Notes"}</h3>
          <p className="m-0 text-[15px] leading-snug break-words whitespace-pre-wrap">{s.message}</p>
        </section>
      ) : null}
      <p className="m-0 border-t border-(--ap-line-2) px-5 py-2.5 text-[12px] text-(--ap-muted)">{footer}</p>
    </article>
  );
}
