"use client";

/**
 * Stage 3 phone Applicant, from the design sheet (PA_Applicant): photo, name, role · client, one stage chip; a facts
 * card; four rows that open their own pages (Application and answers, CV and documents, Interview and tests, Notes
 * and history; see PhoneApplicantSection); ONE floating primary action; the rest in the top bar "…" menu.
 * Lead 2026-12-20: documents live on the person's page. `?tab=documents` (from Documentation and Approvals) opens
 * the documents drawer straight away. Writes and permission flags are the desktop view's (passed in).
 */
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { TopbarMenu } from "@/components/admin/PhoneDetail";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import "@/components/admin/phone/pa.css";
import { formatDateShort } from "@/lib/applicant/time";
import type { ApplicantDetail, RecruitmentAction } from "@/lib/admin/applicants/types";
import { chipOf } from "./PhoneApplicants";
import { PhoneApplicantSection, type ApplicantSection } from "./PhoneApplicantSection";

type Section = "profile" | "application" | "test" | "documents" | "interviews" | "client-review" | "notes";
type Btn = { label: string; run: () => void } | null;
const CHEVRON = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="flex-none text-(--ap-muted)"><path d="M9 6l6 6-6 6" /></svg>;
const ICON: Record<Section, ReactNode> = {
  profile: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" />,
  application: <path d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6" />,
  test: <path d="M9 11l2 2 4-4M5 4h14v16H5z" />,
  documents: <path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />,
  interviews: <path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />,
  "client-review": <path d="M4 12h12M12 6l6 6-6 6M20 5v14" />,
  notes: <path d="M5 4h14v16H5zM9 9h6M9 13h6M9 17h3" />,
};
const TITLE: Record<Section, string> = { profile: "Profile", application: "Application and answers", test: "Test", documents: "CV and documents", interviews: "Interviews", "client-review": "Client review", notes: "Notes and history" };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function PhoneApplicant({ a, busy, error, primary, onAction, initialTab, onAddNote }: {
  a: ApplicantDetail;
  busy: boolean;
  error: string | null;
  primary: Btn;
  onAction: (x: RecruitmentAction) => void;
  initialTab: string;
  onAddNote: (body: string) => Promise<void>;
}) {
  // Each section is its own page (lead 2026-12-21: "should be made a page and not drawer"): `?tab=<section>`, pushed so
  // the top-bar back arrow (history back) returns here. Links from Documentation / Approvals (?tab=documents) land on it.
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = params.get("tab") ?? initialTab;
  const open: Section | null = tab === "profile" || tab === "documents" || tab === "application" || tab === "test" || tab === "notes" || tab === "interviews" || tab === "client-review" ? tab : tab === "history" ? "notes" : null;
  const go = (s: Section) => router.push(`${pathname}?tab=${s}`, { scroll: true });
  const [menu, setMenu] = useState(false);
  const c = a.capabilities;
  const approver = c.canApproveSelection;
  const items = [
    ...(c.canRequestInfo ? [{ label: "Request more information", run: () => onAction("request-info") }] : []),
    ...(c.canHold ? [{ label: "Put on hold", run: () => onAction("hold") }] : []),
    ...(c.canMoveToTalentPool ? [{ label: "Move to Talent Pool", run: () => onAction("talent-pool") }] : []),
    ...(c.canReject ? [{ label: approver ? "Decline" : "Reject", run: () => onAction("reject") }] : []),
  ];
  const chip = chipOf(a);
  // A listed document was received (its upload time is not sent); only "missing" means it is not there.
  const uploaded = a.documents.filter((d) => d.state !== "missing").length;
  const verified = a.documents.filter((d) => d.state === "verified").length;
  const done = a.interviews.filter((i) => i.state === "completed").length;
  const sub: Record<Section, string> = {
    profile: "Personal details, work experience, skills",
    application: a.screening.length ? plural(a.screening.length, "screening answer") : "Their application",
    test: "Their answers and your marks",
    documents: a.documents.length ? `${uploaded} of ${a.documents.length} received${verified ? ` · ${verified} verified` : ""}` : "None yet",
    interviews: a.interviews.length ? `${done} of ${a.interviews.length} done` : "Not yet",
    "client-review": a.client ? `Send to ${a.client} and see their answer` : "Send to the client and see their answer",
    notes: a.notes.length ? plural(a.notes.length, "note") : `${plural(a.activity.length, "update")}`,
  };
  const facts: [string, ReactNode][] = [
    ["Applied", formatDateShort(a.appliedAt)],
    ...(a.phone ? [["Phone", <a key="p" href={`tel:${a.phone.replace(/\s+/g, "")}`} className="pa-link">{a.phone}</a>] as [string, ReactNode]] : []),
    ...(a.email ? [["Email", <a key="e" href={`mailto:${a.email}`} className="pa-link break-all">{a.email}</a>] as [string, ReactNode]] : []),
    ...(a.experience[0] ? [["Experience", `${a.experience[0].role}${a.experience[0].employer ? `, ${a.experience[0].employer}` : ""}`] as [string, ReactNode]] : []),
    ["Next step", a.nextRequired.title],
    ["Recruiter", a.recruiter?.name ?? "Unassigned"],
    ...(a.expectedSalary.allowed && a.expectedSalary.value ? [["Expected pay", a.expectedSalary.value] as [string, ReactNode]] : []),
  ];

  if (open) return <PhoneApplicantSection a={a} section={open as ApplicantSection} onAddNote={onAddNote} next={primary} />;

  return (
    <div className="pa pa-body" style={{ gap: 12, paddingBottom: primary ? 96 : undefined }}>
      {items.length ? (
        <TopbarMenu>
          <button type="button" className="pa-dk-rb flex size-10 flex-none items-center justify-center rounded-full bg-white text-[#1f1a20] shadow-[0_1px_2px_rgba(28,18,40,.06),0_6px_14px_-6px_rgba(28,18,40,.18)]" aria-label="More actions" disabled={busy} onClick={() => setMenu(true)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="18" cy="12" r="1.6" /></svg>
          </button>
        </TopbarMenu>
      ) : null}
      <div className="flex flex-col items-center gap-1 text-center">
        <AdminAvatar name={a.name} placementId={a.id} size={84} />
        <h1 className="pa-h1 mt-2 text-[24px]!">{a.name}</h1>
        <span className="text-[14px] text-(--ap-muted)">{a.vacancy}{a.client ? ` · ${a.client}` : ""}</span>
        <span className="mt-1.5"><span className={`pa-chip ${chip.tone}`}><span className="pa-dot" aria-hidden="true" />{chip.text}</span></span>
      </div>
      {error ? <p role="alert" className="m-0 rounded-2xl bg-(--ap-rose-bg) px-4 py-3 text-[14px] font-semibold text-(--ap-rose)">{error}</p> : null}
      {a.staffRecord ? (
        <p role="status" className="m-0 rounded-2xl bg-(--admin-soft) px-4 py-3 text-[14.5px] leading-snug">
          <b>Approved.</b> Staff number <b className="tabular-nums">{a.staffRecord.reference}</b>. <Link href={`/admin/staff/directory/${a.staffRecord.id}`} className="font-bold text-[var(--ap-violet,var(--admin-primary))] underline">Open the staff record</Link> to send the Staff app invitation.
        </p>
      ) : null}
      <div className="pa-card">{facts.map(([k, v]) => <div key={k} className="pa-kv"><span>{k}</span><b>{v}</b></div>)}</div>
      <div className="pa-card">
        {(Object.keys(TITLE) as Section[]).filter((s) => (s !== "interviews" || a.interviews.length > 0 || !a.journeyKinds || a.journeyKinds.includes("interview")) && (s !== "test" || !a.journeyKinds || a.journeyKinds.includes("test-or-form"))).map((s) => (
          <button key={s} type="button" onClick={() => go(s)} className="pa-row w-full text-left">
            <span className="pa-tile-ic" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{ICON[s]}</svg></span>
            <span className="min-w-0 flex-1"><span className="pa-nm block text-[15px]!">{TITLE[s]}</span><span className="pa-sub block">{sub[s]}</span></span>
            {CHEVRON}
          </button>
        ))}
      </div>
      {primary ? <div className="pa-foot pa-foot-bare"><button type="button" className="pa-pbtn" disabled={busy} onClick={primary.run}>{primary.label}</button></div> : null}

      <PaSheet title="More actions" open={menu} onClose={() => setMenu(false)}>
        {items.map((i) => <PaSheetRow key={i.label} title={i.label} onClick={() => { setMenu(false); i.run(); }} />)}
      </PaSheet>
    </div>
  );
}
