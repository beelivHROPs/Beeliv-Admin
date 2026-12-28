"use client";

/**
 * Stage 3 phone: an Applicant section as its OWN page (lead 2026-12-21: "should be made a page and not drawer").
 * Opened from the rows on PhoneApplicant via `?tab=<section>` (pushed, so the top-bar back arrow returns to the
 * applicant). Every section is drawn natively for phones: a small section heading over a card of rows (grey label,
 * dark value; status chip on the right). Data and writes are the desktop view's (live documents keep their own).
 */
import { TestPanel } from "./TestPanel";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AdminFileViewButton } from "@/components/admin/documentation/DemoFile";
import { teamAccessMode } from "@/lib/admin/team-access/mode";
import { adminFileKey } from "@/lib/demo-files/keys";
import { LiveDocuments } from "./LiveDocuments";
import { profileView, useApplicantProfile } from "./LiveProfile";
import { ApplicantClientReview } from "./PhoneClientReview";
import "@/components/admin/phone/pa.css";
import { formatDate, formatTime } from "@/lib/applicant/time";
import { formatDateTimeFull } from "@/lib/admin/sort";
import type { ApplicantDetail, DocState, SubmissionField, SubmissionSectionKind } from "@/lib/admin/applicants/types";
import { chipOf } from "./PhoneApplicants";

export type ApplicantSection = "profile" | "application" | "test" | "documents" | "interviews" | "client-review" | "notes";
export const SECTION_TITLE: Record<ApplicantSection, string> = { profile: "Profile", application: "Application and answers", test: "Test", documents: "CV and documents", interviews: "Interviews", "client-review": "Client review", notes: "Notes and history" };

/** Screening first: it is what HR reads; then the order the applicant filled them in. */
const ORDER: SubmissionSectionKind[] = ["screening", "personal", "experience", "education", "skills", "availability", "documents", "declarations"];

function Answer({ f }: { f: SubmissionField }) {
  if (f.restricted) return <span className="pa-ans-mute">Hidden for your access level</span>;
  if (f.value === null) return <span className="pa-ans-mute">Not answered</span>;
  if (f.items?.length) return <span className="flex flex-wrap gap-1.5">{f.items.map((s) => <span key={s} className="pa-chip mu">{s}</span>)}</span>;
  return <span className={f.masked ? "tracking-wider tabular-nums" : undefined}>{f.value}</span>;
}

function ApplicationPage({ a }: { a: ApplicantDetail }) {
  const chip = chipOf(a);
  const facts: [string, ReactNode][] = [
    ["Vacancy", a.vacancy],
    ["Client", [a.client, a.outlet].filter(Boolean).join(", ") || "Not set"],
    ["Applied", formatDate(a.appliedAt)],
    ["Stage", <em key="s" className={`pa-chip ${chip.tone} not-italic`}><i className="pa-dot" aria-hidden="true" />{chip.text}</em>],
    ["Employment", a.employmentType],
    ["Recruiter", a.recruiter?.name ?? "Unassigned"],
    ["Interview", a.interviewState],
    ["Assessment", a.assessmentState],
    ["Profile", `${a.profilePercent}% complete`],
    ["Documents", `${a.documentsPercent}% complete`],
    // Live rows carry the JOB's reference here (BLV-VAC-...), not an application reference: never show it as one.
    ["Application ref.", /^BLV-VAC-/i.test(a.applicationRef) ? "" : a.applicationRef],
    ["Applicant ref.", a.reference],
  ];
  // Nothing filled in = no row (lead 2026-12-23: what isn't added leaves no empty space).
  const shownFacts = facts.filter(([, v]) => v !== null && v !== undefined && v !== "");
  const sections = [...a.submission.sections].sort((x, y) => ORDER.indexOf(x.kind) - ORDER.indexOf(y.kind));
  return (
    <>
      <div className="pa-card">{shownFacts.map(([k, v]) => <div key={k} className="pa-kv"><span>{k}</span><b>{v}</b></div>)}</div>
      <p className="pa-sub m-0 px-1 whitespace-normal!">Submitted {formatDateTimeFull(a.submission.submittedAt)}. Read-only.</p>
      {sections.map((s) => {
        // Only what the applicant actually answered (or what this person may not see). A section with nothing left is not drawn.
        const fields = s.fields.filter((f) => f.value !== null || f.restricted);
        if (fields.length === 0) return null;
        return (
          <section key={s.id} aria-label={s.title} className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3 px-1 pt-2">
              <h2 className="pa-sec">{s.title}</h2>
            </div>
            <div className="pa-card">
              {fields.map((f) => (
                <div key={f.id} className="pa-qa">
                  <span className="pa-q">{f.label}</span>
                  <span className="pa-a"><Answer f={f} /></span>
                  {f.note ? <span className="pa-q-note">{f.note}</span> : null}
                  {f.acceptedAt ? <span className="pa-q-note">Accepted {f.acceptedVersion ? `version ${f.acceptedVersion}, ` : ""}{formatDateTimeFull(f.acceptedAt)}</span> : null}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

const TILE = (d: ReactNode) => <span className="pa-tile-ic soft" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{d}</svg></span>;
const FILE = <><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20z" /><path d="M14 3.5V8h4" /></>;
const DOC_CHIP: Record<DocState, [string, string]> = { missing: ["Missing", "ro"], uploaded: ["Uploaded", "in"], "needs-review": ["To review", "wn"], resubmitted: ["Resubmitted", "wn"], verified: ["Verified", "ok"], rejected: ["Rejected", "mu"] };
const DOC_GROUPS = [{ key: "cv", title: "CV" }, { key: "checklist", title: "Documentation checklist" }, { key: "guarantor-reference", title: "Guarantor and references" }] as const;
/** "18 Dec", or "18 Dec 2025" outside this year. */
const shortDay = (iso: string) => {
  const d = new Date(iso);
  return d.toLocaleDateString("en-GB", d.getFullYear() === new Date().getFullYear() ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
};
export const when = (iso: string) => `${formatDate(iso)}, ${formatTime(iso)}`;

export function Group({ title, count, children }: { title: string; count?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3 px-1 pt-2"><h2 className="pa-sec">{title}</h2>{count ? <span className="pa-sub flex-none">{count}</span> : null}</div>
      <div className="pa-card overflow-hidden">{children}</div>
    </section>
  );
}

function DocumentsPage({ a }: { a: ApplicantDetail }) {
  if (teamAccessMode() === "live") return <LiveDocuments applicationId={a.id} phone />;
  return (
    <>
      {DOC_GROUPS.map((g) => {
        const docs = a.documents.filter((d) => d.group === g.key);
        if (!docs.length) return null;
        return (
          <Group key={g.key} title={g.title} count={`${docs.filter((d) => d.uploadedAt).length} of ${docs.length}`}>
            {docs.map((d) => {
              const [label, tone] = DOC_CHIP[d.state];
              return (
                <AdminFileViewButton
                  key={d.id}
                  fileKey={adminFileKey(a.id, d.type, !!d.uploadedAt)} title={d.type} ownerName={a.name} sensitiveLabel={d.type === "Identity document" ? "NIN" : undefined} subject={{ kind: "applicant", inScope: true }}
                  row={{
                    className: "pa-row w-full text-left",
                    openMark: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="flex-none self-center text-(--ap-muted)"><path d="M9 6l6 6-6 6" /></svg>,
                    children: (
                      <>
                        {TILE(FILE)}
                        <span className="min-w-0 flex-1">
                          <span className="pa-nm block truncate">{d.type}</span>
                          <span className="pa-sub block truncate">{d.uploadedAt ? `Uploaded ${shortDay(d.uploadedAt)}` : "Not uploaded"}{d.reviewer ? ` · ${d.reviewer}` : ""}</span>
                        </span>
                        <span className={`pa-chip ${tone} flex-none`}><span className="pa-dot" aria-hidden="true" />{label}</span>
                      </>
                    ),
                  }}
                />
              );
            })}
          </Group>
        );
      })}
      <p className="pa-sub m-0 px-1 whitespace-normal!">Opening a document is recorded.</p>
    </>
  );
}

const IV: Record<string, [string, string]> = { scheduled: ["Scheduled", "in"], completed: ["Completed", "ok"], cancelled: ["Cancelled", "mu"], "not-scheduled": ["Not scheduled", "mu"] };

function InterviewsPage({ a }: { a: ApplicantDetail }) {
  return (
    <>
      {(["interview", "assessment"] as const).map((kind) => {
        const rows = a.interviews.filter((i) => i.kind === kind);
        return (
          <Group key={kind} title={kind === "interview" ? "Interviews" : "Tests and assessments"}>
            {rows.length === 0 ? <p className="pa-empty">{kind === "interview" ? "No interviews yet." : "No tests yet."}</p> : rows.map((i) => {
              const [label, tone] = IV[i.state];
              const body = (
                <>
                  {TILE(kind === "interview" ? <><path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" /></> : <><path d="M9 4h6v3H9zM7 5.5H5.5v15h13v-15H17" /><path d="M9 13l2 2 4-4" /></>)}
                  <span className="min-w-0 flex-1">
                    <span className="pa-nm block whitespace-normal!">{i.title}</span>
                    <span className="pa-sub block whitespace-normal!">{i.at ? when(i.at) : "No date set"}{i.interviewer ? ` · ${i.interviewer}` : ""}</span>
                    {i.recommendation ? <span className="pa-sub block whitespace-normal!">Recommendation: {i.recommendation}</span> : null}
                  </span>
                  <span className={`pa-chip ${tone} flex-none`}><span className="pa-dot" aria-hidden="true" />{label}</span>
                </>
              );
              return i.href ? <Link key={i.id} href={i.href} className="pa-row items-start!">{body}</Link> : <div key={i.id} className="pa-row items-start!">{body}</div>;
            })}
          </Group>
        );
      })}
      <p className="pa-sub m-0 px-1 whitespace-normal!">Scores and interviewer notes are seen by HR and Operations only.</p>
    </>
  );
}

function NotesPage({ a, onAddNote }: { a: ApplicantDetail; onAddNote: (body: string) => Promise<void> }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function add() {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setErr(null);
    try { await onAddNote(body); setText(""); } catch { setErr("The note wasn't saved. Please try again."); } finally { setBusy(false); }
  }
  return (
    <>
      <div className="pa-card flex flex-col gap-3 p-3.5">
        <label className="pa-q" htmlFor="pa-note">Add a note (only Beeliv staff see it)</label>
        <textarea id="pa-note" className="pa-input" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a note" />
        {err ? <p role="alert" className="m-0 text-[13px] font-semibold text-(--ap-rose)">{err}</p> : null}
        <button type="button" className="pa-pbtn" disabled={busy || !text.trim()} onClick={() => void add()}>{busy ? "Saving..." : "Add note"}</button>
      </div>
      <Group title="Notes" count={a.notes.length ? String(a.notes.length) : undefined}>
        {a.notes.length === 0 ? <p className="pa-empty">No notes yet.</p> : [...a.notes].reverse().map((n) => (
          <div key={n.id} className="pa-qa"><span className="pa-q">{n.author} · {when(n.at)}</span><span className="pa-a font-medium!">{n.body}</span></div>
        ))}
      </Group>
      <Group title="History">
        {a.activity.length === 0 ? <p className="pa-empty">Nothing has happened yet.</p> : [...a.activity].reverse().map((h) => (
          <div key={h.id} className="pa-qa"><span className="pa-a">{h.action}</span><span className="pa-q">{h.actor} · {when(h.at)}{h.from || h.to ? ` · ${h.from ?? "None"} to ${h.to ?? "None"}` : ""}</span></div>
        ))}
      </Group>
    </>
  );
}

/** Everything the applicant filled in on their Talent profile, under the same headings (lead 2026-12-22). */
function ProfilePage({ a }: { a: ApplicantDetail }) {
  const load = useApplicantProfile(a.id);
  if (load.status === "loading") return <div role="status" aria-label="Loading profile" className="flex flex-col gap-3"><div className="ap-shimmer h-40 rounded-2xl" /><div className="ap-shimmer h-40 rounded-2xl" /></div>;
  if (load.status === "error") return <div className="pa-card"><p className="pa-empty">The profile could not be loaded. Go back and open it again.</p></div>;
  if (Object.keys(load.p).length === 0) return <div className="pa-card"><p className="pa-empty">The applicant hasn&apos;t filled in their profile yet.</p></div>;
  const v = profileView(load.p);
  // Only filled-in rows; a group with nothing filled in is not drawn (lead 2026-12-23).
  const kvGroup = (title: string, rows: { label: string; value: string }[]) => {
    const filled = rows.filter((r) => r.value);
    return filled.length ? <Group title={title}>{filled.map((r) => <div key={r.label} className="pa-kv"><span>{r.label}</span><b>{r.value}</b></div>)}</Group> : null;
  };
  const chipGroup = (title: string, list: string[]) => (list.length ? <Group title={title}><div className="flex flex-wrap gap-1.5 p-3.5">{list.map((x) => <span key={x} className="pa-chip mu">{x}</span>)}</div></Group> : null);
  return (
    <>
      {kvGroup("Personal information", v.personal)}
      {kvGroup("Contact", v.contact)}
      {kvGroup("Emergency contact", v.emergency)}
      {kvGroup("Job preferences", v.prefs)}
      {v.summary ? <Group title="About me"><p className="m-0 p-3.5 text-[15px] leading-relaxed">{v.summary}</p></Group> : null}
      {v.jobs.length ? (
        <Group title="Work experience" count={`${v.jobs.length}`}>
          {v.jobs.map((j, i) => (
            <div key={i} className="pa-qa"><span className="pa-a">{j.role}</span>{j.at ? <span className="pa-q">{j.at}</span> : null}{j.left ? <span className="pa-q">Left: {j.left}</span> : null}</div>
          ))}
        </Group>
      ) : null}
      {chipGroup("Skills and expertise", v.skills)}
      {chipGroup("Certifications", v.certs)}
    </>
  );
}

export function PhoneApplicantSection({ a, section, onAddNote, next = null }: { a: ApplicantDetail; section: ApplicantSection; onAddNote: (body: string) => Promise<void>; next?: { label: string; run: () => void } | null }) {
  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <div className="px-1">
        <h1 className="pa-h1 text-[24px]!">{SECTION_TITLE[section]}</h1>
        <p className="pa-sub m-0 mt-1 whitespace-normal!">{a.name} · {a.vacancy}</p>
      </div>
      {section === "profile" ? <ProfilePage a={a} /> : section === "application" ? <ApplicationPage a={a} /> : section === "test" ? <TestPanel a={a} next={next} /> : section === "documents" ? <DocumentsPage a={a} /> : section === "interviews" ? <InterviewsPage a={a} /> : section === "client-review" ? <ApplicantClientReview a={a} /> : <NotesPage a={a} onAddNote={onAddNote} />}
    </div>
  );
}
