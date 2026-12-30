"use client";

/**
 * Stage 3 phone job page, translated from the design sheet (project/PA_Job.dc.html). Same data and actions as the
 * desktop page (useVacancy + useVacancyActions); only the phone layout is new.
 *   heading ........ job title (serif, sheet .pa-h1), client · outlet, status chip (+ "closes" chip when closing soon)
 *   3 tiles ........ Applicants / Shortlisted / Interview, each opening that list for this job. The sheet's third tile is
 *                    "Offer"; the job read has no offer count, so it shows the real interview count instead.
 *   Details ........ the sheet's 4 rows: Pay, Hours, Positions, Closing date
 *   open rows ...... sheet: About the role, Edit job. Desktop parity adds Requirements, Questions & test, Activity and
 *                    All details; each opens a sub-page (?view=) in the same sheet style.
 *   "..." .......... every other allowed action (pause, close, mark filled, cancel...), each through the confirmation sheet
 *   bottom button .. the first main action (Publish / Submit for approval / Resume), else "Review applicants"
 */
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ActionsMenu } from "@/components/admin/applicants/ActionsMenu";
import { COVER_ROUND, TopbarMenu } from "@/components/admin/PhoneDetail";
import "@/components/admin/phone/pa.css";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { useUrlParams } from "@/components/admin/applicants/url";
import { getForm as getAdminForm } from "@/lib/admin/tests/store";
import { useVacancy } from "@/lib/admin/vacancies/hooks";
import type { JobStop, VacancyAction, VacancyDetail, VacancyStatus } from "@/lib/admin/vacancies/types";
import { useVacancyActions } from "./actions";
import { ACTION_LABEL, CARD_STATUS_LABEL, COMPETITIVE_PAY, formatYmd, internalSalaryText, jobCardDateText, postedText, publicSalaryText, STATUS_TONE } from "./meta";
import { vacancyApplicantsHref, vacancyEditHref } from "./VacanciesList";

/** Where a stop tile opens: shortlisting and interview have their own lists; the rest open this job's applicants. */
const stopHref = (id: string, key: JobStop["key"]) =>
  key === "shortlisted" ? `/admin/recruitment/shortlisting?vacancy=${id}` : key === "interview" ? `${vacancyApplicantsHref(id)}&stage=interview` : vacancyApplicantsHref(id);

const PRIMARY: VacancyAction[] = ["submit-for-approval", "publish", "resume"];
const TONE: Record<string, string> = { ok: "ok", warn: "wn", info: "in", mute: "mu", danger: "ro" };
const SAVED_TEXT: Record<string, string> = {
  draft: "The job was saved as a draft.",
  updated: "Your changes were saved.",
  submitted: "The job was submitted for approval.",
  published: "The job was published.",
};
type View = "about" | "requirements" | "questions" | "activity" | "details";
const VIEWS: Record<View, string> = { about: "About the role", requirements: "Requirements", questions: "Questions & test", activity: "Activity", details: "All details" };

const Ic = ({ d }: { d: ReactNode }) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const CHEVRON = <Ic d={<path d="M9 6l6 6-6 6" />} />;
const ICONS = {
  doc: <Ic d={<><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v4h4" /></>} />,
  check: <Ic d={<><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" /></>} />,
  quiz: <Ic d={<><circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.5 2.5 0 0 1 4.8 1c0 1.7-2.3 2-2.3 3.5M12 17h.01" /></>} />,
  clock: <Ic d={<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>} />,
  list: <Ic d={<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />} />,
  gear: <Ic d={<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>} />,
};

function Chip({ status }: { status: VacancyStatus }) {
  return <span className={`pa-chip ${TONE[STATUS_TONE[status]] ?? "mu"}`}><span className="pa-dot" aria-hidden="true" />{CARD_STATUS_LABEL[status]}</span>;
}

function OpenRow({ href, icon, title, sub }: { href: string; icon: ReactNode; title: string; sub?: string }) {
  return (
    <Link href={href} className="pa-row" style={{ minHeight: 64 }} scroll>
      <span className="flex size-9 flex-none items-center justify-center rounded-xl bg-[#f3f0f5] text-[#4a434c]">{icon}</span>
      <span className="min-w-0 flex-1"><span className="pa-nm">{title}</span>{sub ? <span className="pa-sub">{sub}</span> : null}</span>
      <span className="text-[#625a64]">{CHEVRON}</span>
    </Link>
  );
}

function Kv({ rows }: { rows: [string, ReactNode][] }) {
  return <div className="pa-card">{rows.map(([k, v]) => <div key={k} className="pa-kv"><span>{k}</span><b>{v}</b></div>)}</div>;
}

function Bullets({ items, empty }: { items: string[]; empty: string }) {
  if (items.length === 0) return <p className="pa-empty">{empty}</p>;
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {items.map((t, i) => <li key={`${i}-${t}`} className="flex gap-3 border-t border-[#f1eef3] px-3.5 py-3 text-[14.5px] leading-snug first:border-t-0"><span className="mt-[7px] size-1.5 flex-none rounded-full bg-(--admin-primary)" aria-hidden="true" />{t}</li>)}
    </ul>
  );
}

const Cap = ({ children }: { children: ReactNode }) => <p className="pa-cap" style={{ margin: "4px 0 -4px" }}>{children}</p>;

export function PhoneJob({ id }: { id: string }) {
  const live = useVacancy(id);
  const url = useUrlParams();
  const view = (Object.keys(VIEWS) as View[]).find((k) => k === url.get("view")) ?? null;
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(() => {
    const t = SAVED_TEXT[url.get("saved")];
    return t ? { kind: "ok", text: t } : null;
  });
  const actions = useVacancyActions({
    onDone: (d, text) => { live.setData(d); setNotice({ kind: "ok", text }); },
    onError: (text) => setNotice({ kind: "error", text }),
  });

  if (live.status === "error") return <div className="pa pa-body"><div className="pa-card"><p className="pa-empty">We could not load this job. Check your connection and try again.</p><div className="px-3.5 pb-3.5"><button type="button" className="pa-gbtn" onClick={live.retry}>Try again</button></div></div></div>;
  if (live.status === "restricted") return <div className="pa pa-body"><div className="pa-card"><p className="pa-empty">Your role cannot open this job.</p></div></div>;
  if (live.status === "empty") return <div className="pa pa-body"><div className="pa-card"><p className="pa-empty">This job does not exist or is outside your assigned clients and outlets.</p></div></div>;
  const v = live.data;
  if (!v) return <div className="pa pa-body" role="status" aria-label="Loading job"><div className="ap-shimmer h-16 rounded-2xl" /><div className="ap-shimmer h-20 rounded-2xl" /><div className="ap-shimmer h-60 rounded-2xl" /></div>;

  if (view) return <SubPage v={v} view={view} />;

  const target = { id: v.id, title: v.title };
  const primary = v.allowedActions.find((a) => PRIMARY.includes(a)) ?? null;
  const menu = v.allowedActions.filter((a) => a !== primary);
  const c = v.counts;
  const closing = v.status === "closing-soon";
  const base = `/admin/recruitment/vacancies/${v.id}`;

  return (
    <div className="pa pa-body" style={{ gap: 12, paddingBottom: 96 }}>
      {menu.length > 0 ? (
        <TopbarMenu>
          <ActionsMenu quiet alignEnd label={`More actions for ${v.title}`} disabled={actions.busy} triggerClassName={COVER_ROUND} items={menu.map((a) => ({ label: ACTION_LABEL[a], tone: a === "cancel" || a === "close" ? ("danger" as const) : ("default" as const), onSelect: () => actions.start(target, a) }))} />
        </TopbarMenu>
      ) : null}

      <div>
        <h1 className="pa-h1 ph-serif">{v.title}</h1>
        <span className="pa-sub" style={{ marginTop: 4, fontSize: 14, whiteSpace: "normal" }}>{v.client.name}{v.outlet ? ` · ${v.outlet.name}` : ""}</span>
        <span className="mt-2 flex flex-wrap gap-1.5">
          <Chip status={v.status} />
          {closing ? <span className="pa-chip wn"><span className="pa-dot" aria-hidden="true" />{jobCardDateText(v)}</span> : null}
        </span>
      </div>

      {notice ? (
        <div role={notice.kind === "error" ? "alert" : "status"} className="pa-card flex items-center gap-3 p-3.5">
          <span className={`pa-chip ${notice.kind === "ok" ? "ok" : "ro"}`}><span className="pa-dot" aria-hidden="true" />{notice.kind === "ok" ? "Done" : "Not saved"}</span>
          <p className="m-0 min-w-0 flex-1 text-[14px] font-semibold">{notice.text}</p>
          <button type="button" aria-label="Dismiss message" onClick={() => setNotice(null)} className="flex size-9 items-center justify-center text-[#625a64]"><Ic d={<path d="M6 6l12 12M18 6L6 18" />} /></button>
        </div>
      ) : null}

      <div className="grid grid-cols-3 gap-2">
        {(v.stops
          ? v.stops.map((st) => ({ n: c ? st.count : undefined, label: st.key === "applied" ? "Applicants" : st.label, href: stopHref(v.id, st.key) }))
          : [
              { n: c?.applications, label: "Applicants", href: vacancyApplicantsHref(v.id) },
              { n: c?.shortlisted, label: "Shortlisted", href: stopHref(v.id, "shortlisted") },
              { n: c?.interviewed, label: "Interview", href: stopHref(v.id, "interview") },
            ]
        ).map((t) => (
          <Link key={t.label} href={t.href} className="pa-card p-3 text-center text-[#1f1a20]">
            <b className="block text-[22px] leading-tight text-[#1f1a20]">{t.n ?? "–"}</b>
            <span className="pa-sub" style={{ whiteSpace: "normal" }}>{t.label}</span>
          </Link>
        ))}
      </div>

      <Cap>Details</Cap>
      <Kv
        rows={[
          ["Pay", internalSalaryText(v.salary)],
          ["Hours", v.conditions.hours || v.conditions.workingDays || "Not set"],
          ["Positions", String(v.openings)],
          ["Closing date", formatYmd(v.closesOn)],
        ]}
      />

      <div className="pa-card overflow-hidden [&>a:first-child]:border-t-0">
        <OpenRow href={`${base}?view=about`} icon={ICONS.doc} title="About the role" sub="Responsibilities, hours and benefits" />
        <OpenRow href={`${base}?view=requirements`} icon={ICONS.check} title="Requirements" sub={`${v.essential.length} essential · documents`} />
        <OpenRow href={`${base}?view=questions`} icon={ICONS.quiz} title="Questions & test" sub={v.screeningQuestions.length ? `${v.screeningQuestions.length} ${v.screeningQuestions.length === 1 ? "question" : "questions"}${v.testFormId ? " · test" : ""}` : v.testFormId ? "Test attached" : "None yet"} />
        <OpenRow href={`${base}?view=activity`} icon={ICONS.clock} title="Activity" sub={v.activity[0]?.action} />
        <OpenRow href={`${base}?view=details`} icon={ICONS.list} title="All details" sub="Recruiter, location, interview, salary" />
        {v.canEdit ? <OpenRow href={vacancyEditHref(v.id)} icon={ICONS.gear} title="Edit job" /> : null}
      </div>

      <div className="pa-foot pa-foot-bare fixed inset-x-0 bottom-0 z-30">
        {primary ? (
          <button type="button" className="pa-pbtn" disabled={actions.busy} onClick={() => actions.start(target, primary)}>{ACTION_LABEL[primary]}</button>
        ) : (
          <Link href={vacancyApplicantsHref(v.id)} className="pa-pbtn flex items-center justify-center text-white">Review applicants</Link>
        )}
      </div>
      {actions.dialog}
    </div>
  );
}

/** One section of the job on its own screen (sheet sub-page). The phone top bar's back button returns to the job. */
function SubPage({ v, view }: { v: VacancyDetail; view: View }) {
  const internal = v.salary.visibility === "internal";
  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      <div>
        <h1 className="pa-h2" style={{ fontSize: 20 }}>{VIEWS[view]}</h1>
        <span className="pa-sub" style={{ whiteSpace: "normal" }}>{v.title} · {v.client.name}</span>
      </div>

      {view === "about" ? (
        <>
          <div className="pa-card p-3.5 text-[15px] leading-relaxed break-words">{v.about || <span className="text-[#625a64]">Nothing added.</span>}</div>
          <Cap>Key responsibilities</Cap>
          <div className="pa-card"><Bullets items={v.responsibilities} empty="No responsibilities listed." /></div>
          <Cap>Working conditions</Cap>
          <Kv rows={[["Working days", v.conditions.workingDays || "Not set"], ["Shift system", v.conditions.shiftSystem || "Not set"], ["Hours", v.conditions.hours || "Not set"], ["Weekends", v.conditions.weekends || "Not set"], ["Public holidays", v.conditions.publicHolidays || "Not set"]]} />
          <Cap>Benefits</Cap>
          <div className="pa-card">
            {v.benefits.length === 0 ? <p className="pa-empty">No benefits listed.</p> : v.benefits.map((b) => (
              <div key={b.id} className="pa-kv"><span><b className="block text-[14.5px] text-[#1f1a20]">{b.kind}</b>{b.detail}</span><span className={`pa-chip ${b.visibility === "public" ? "ok" : "wn"}`} style={{ flex: "none" }}>{b.visibility === "public" ? "Public" : "Internal only"}</span></div>
            ))}
          </div>
        </>
      ) : view === "requirements" ? (
        <>
          <Cap>Essential</Cap>
          <div className="pa-card"><Bullets items={v.essential} empty="No essential requirements." /></div>
          <Cap>Preferred</Cap>
          <div className="pa-card"><Bullets items={v.preferred} empty="No preferred requirements." /></div>
          <p className="m-0 text-[13px] text-[#625a64]">Nice to have. HR does not reject for a missing preferred item.</p>
          <Cap>Experience and skills</Cap>
          <Kv rows={[["Experience", `${v.experience.minYears}${v.experience.maxYears ? `–${v.experience.maxYears}` : "+"} years`], ["Summary", v.experience.summary || "Not set"], ["Skills", v.skills.length ? v.skills.join(", ") : "None listed"]]} />
          <Cap>Documents to apply</Cap>
          <div className="pa-card"><Bullets items={v.requiredDocuments.atApplication} empty="None." /></div>
          <Cap>Documents after selection</Cap>
          <div className="pa-card"><Bullets items={v.requiredDocuments.afterSelection} empty="None." /></div>
        </>
      ) : view === "questions" ? (
        <>
          <Cap>Screening questions</Cap>
          <div className="pa-card">
            {v.screeningQuestions.length === 0 ? <p className="pa-empty">No screening questions. Add them when you edit the job.</p> : v.screeningQuestions.map((q, i) => (
              <div key={q.id} className="border-t border-[#f1eef3] px-3.5 py-3 first:border-t-0">
                <p className="m-0 text-[14.5px] font-semibold break-words">{i + 1}. {q.text}</p>
                <span className="mt-1.5 flex gap-1.5"><span className="pa-chip mu">{q.answerType === "yes-no" ? "Yes / No" : "Short answer"}</span><span className={`pa-chip ${q.required ? "wn" : "mu"}`}>{q.required ? "Required" : "Optional"}</span></span>
              </div>
            ))}
          </div>
          <Cap>Test</Cap>
          <Kv rows={[["Test", v.testFormId ? getAdminForm(v.testFormId)?.title ?? "Attached test" : "None"]]} />
          <Cap>Steps applicants see</Cap>
          <div className="pa-card">
            {v.recruitmentProcess.length === 0 ? <p className="pa-empty">No steps yet.</p> : v.recruitmentProcess.map((s, i) => (
              <div key={`${i}-${s}`} className="pa-kv" style={{ minHeight: 52 }}><b className="flex size-7 flex-none items-center justify-center rounded-full bg-(--admin-tint) text-[13px] text-[var(--ap-violet,var(--admin-primary))]">{i + 1}</b><span className="text-[14.5px]! text-[#1f1a20]!">{s}</span></div>
            ))}
          </div>
          <p className="m-0 text-[13px] text-[#625a64]">This job keeps its own copy of the steps. Editing a template does not change it.</p>
        </>
      ) : view === "activity" ? (
        <div className="pa-card">
          {v.activity.length === 0 ? <p className="pa-empty">Nothing yet.</p> : [...v.activity].reverse().map((a) => (
            <div key={a.id} className="border-t border-[#f1eef3] px-3.5 py-3 first:border-t-0">
              <p className="m-0 text-[14.5px] font-semibold">{a.action}{a.from && a.to ? ` (${a.from} → ${a.to})` : ""}</p>
              <p className="m-0 mt-0.5 text-[13px] text-[#625a64]">{a.actor} · {new Date(a.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).replace(/\s?(AM|PM)$/i, (m) => m.toLowerCase())}</p>
              {a.reason ? <p className="m-0 mt-1 text-[13.5px] break-words">{a.reason}</p> : null}
            </div>
          ))}
        </div>
      ) : (
        <>
          <Kv
            rows={[
              ["Reference", v.reference.replace(/^(BLV-VAC-[0-9A-F]{8})[0-9A-F]{24}$/i, "$1")],
              ["Department", v.department],
              ["Client", v.client.name],
              ["Outlet", v.outlet?.name ?? "Not set"],
              ["Location", v.location],
              ["Employment type", v.employmentType],
              ["Openings", String(v.openings)],
              ["Recruiter", v.recruiter?.name ?? "Unassigned"],
              ["Posted", postedText(v)],
              ["Closing date", formatYmd(v.closesOn)],
              ["Expected resumption", v.expectedResumption ? formatYmd(v.expectedResumption) : "Not set"],
              ["Interview method", v.interview.method || "Not set"],
              ["Interview location", v.interview.location || "Not set"],
            ]}
          />
          <Cap>Salary</Cap>
          <Kv rows={[["Salary", internalSalaryText(v.salary)], ["Shown to applicants", publicSalaryText(v.salary)], ["Visibility", internal ? "Internal only" : "Public"]]} />
          {internal ? <p className="m-0 text-[13px] text-[#625a64]">Salary is internal only, so applicants see &ldquo;{COMPETITIVE_PAY}&rdquo;.</p> : null}
        </>
      )}
    </div>
  );
}

/** /admin/recruitment/vacancies/[id]: the sheet job page on phones, the desktop page otherwise. */
export function JobEntry({ id, desktop }: { id: string; desktop: ReactNode }) {
  const phone = useIsPhone();
  if (phone === null) return null;
  return phone ? <PhoneJob id={id} /> : <>{desktop}</>;
}
