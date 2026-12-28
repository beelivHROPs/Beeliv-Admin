"use client";

/**
 * The job's Test step: the test lives in the application steps (lead 2026-12-28). A test is linked to a job from the
 * test's side (form_items.vacancy_id), so this lists the tests on this job, opens the builder to create one for it
 * (it comes back here), or moves a test you already made onto this job. Applicants of the job take it after the
 * screening questions. A score only helps a person decide; it never rejects anyone.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { newsreader } from "@/components/applicant/fonts";
import { FormBuilder } from "@/components/admin/tests/FormBuilder";
import { SelectMenu } from "@/components/applicant/SelectMenu";
import { toast } from "@/components/ui/toast";
import { duplicateForm, listForms, saveForm, setFormStatus, subscribeTests } from "@/lib/admin/tests/service";
import type { FormRow } from "@/lib/admin/tests/adapter";
import { explainCaught } from "@/lib/shared/error-messages";

const STATUS: Record<string, string> = { published: "Applicants take it", draft: "Draft: publish it so applicants take it", archived: "Archived" };

export function JobTestStep({ vacancyId }: { vacancyId: string | null }) {
  const [rows, setRows] = useState<FormRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  /** "new", or the id of the test being edited on top of the job. */
  const [building, setBuilding] = useState<string | null>(null);
  const load = useCallback(() => {
    listForms({ search: "", tab: "tests", status: "", sort: "updated", pageSize: 500 }).then(
      (p) => { setFailed(false); setRows(p.rows.filter((r) => r.kind === "test" && r.audience === "applicants" && r.status !== "archived")); },
      () => setFailed(true),
    );
  }, []);
  useEffect(() => {
    if (!vacancyId) return;
    load();
    return subscribeTests(() => load());
  }, [vacancyId, load]);

  if (!vacancyId) return <p className="text-[14px] text-(--ap-muted)">Save the job first. Then create its test here, or use one you already made.</p>;
  if (failed && !rows)
    return (
      <p className="flex flex-wrap items-center gap-3 text-[14px]">
        The tests couldn&apos;t be loaded. <button type="button" onClick={load} className="ap-btn ap-btn-s ap-btn-sm">Try again</button>
      </p>
    );
  if (!rows) return <div className="ap-shimmer h-14 rounded-xl" role="status" aria-label="Loading the job's test" />;

  const job = vacancyId;
  const mine = rows.filter((r) => r.vacancyId === job);
  const others = rows.filter((r) => r.vacancyId !== job);

  async function attachTest(id: string) {
    const r = others.find((x) => x.id === id);
    if (!r || busy) return;
    setBusy(true);
    try {
      // Reuse = a copy for this job. The original stays on its own job, so one test can serve many jobs.
      const copy = await duplicateForm(id);
      const { version: _v, updatedAt: _u, updatedBy: _b, status: _s, vacancyTitle: _t, ...rest } = copy;
      void _v; void _u; void _b; void _s; void _t;
      const saved = await saveForm({ ...rest, title: r.title, vacancyId: job });
      if (r.status === "published") await setFormStatus(saved.id, "published");
      toast.add({ title: `"${r.title}" is now this job's test`, type: "success" });
      load();
    } catch (e) {
      toast.add({ title: "That wasn't saved", description: explainCaught(e, "Please try again."), type: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex max-w-[560px] flex-col gap-3">
      {mine.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {mine.map((t) => (
            <li key={t.id} className="flex items-center gap-3 rounded-2xl border border-(--ap-line) px-3.5 py-3">
              <span className="min-w-0 flex-1">
                <b className="block truncate text-[15px]">{t.title}</b>
                <span className={`block text-[13px] ${t.status === "published" ? "text-(--ap-muted)" : "font-semibold text-(--ap-rose)"}`}>
                  {t.questionCount} {t.questionCount === 1 ? "question" : "questions"} · {STATUS[t.status] ?? t.status}
                </span>
              </span>
              <button type="button" onClick={() => setBuilding(t.id)} className="ap-btn ap-btn-s ap-btn-sm">Edit</button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-[14px] text-(--ap-muted)">No test yet. Applicants take it after the screening questions.</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setBuilding("new")} className="ap-btn ap-btn-p ap-btn-sm text-white! max-[767px]:h-12 max-[767px]:w-full">{mine.length ? "Create another test" : "Create a test"}</button>
      </div>
      {others.length ? (
        <div>
          <span className="mb-1 block text-[13px] font-bold text-(--ap-ink-2)">Or reuse a test you made</span>
          <SelectMenu
            label="Reuse a test you made"
            placeholder="Choose a test"
            value=""
            onChange={(v) => void attachTest(v)}
            options={others.map((t) => ({ value: t.id, label: t.vacancyTitle ? `${t.title} (${t.vacancyTitle})` : t.title }))}
          />
          <p className="mt-1 mb-0 text-[13px] text-(--ap-muted)">This job gets its own copy. The original stays where it is.</p>
        </div>
      ) : null}
      {building ? <BuilderLayer key={building} id={building === "new" ? null : building} job={job} onClose={() => setBuilding(null)} onPublished={() => { setBuilding(null); load(); }} /> : null}
    </div>
  );
}

/** The test builder on top of the job: the job page stays as it is underneath (nothing to save first). */
function BuilderLayer({ id, job, onClose, onPublished }: { id: string | null; job: string; onClose: () => void; onPublished: () => void }) {
  // The phone's back button closes the builder instead of leaving the job. Closing from a button steps back the same
  // way, so the history stays clean; the action to run waits in `after` until that back step lands.
  const after = useRef<() => void>(onClose);
  useEffect(() => {
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    if (!history.state?.jobTest) history.pushState({ ...(history.state ?? {}), jobTest: true }, "");
    const pop = () => after.current();
    window.addEventListener("popstate", pop);
    return () => {
      html.style.overflow = prev;
      window.removeEventListener("popstate", pop);
    };
  }, []);
  const leave = useCallback((fn: () => void) => {
    if (history.state?.jobTest) {
      after.current = fn;
      history.back();
    } else fn();
  }, []);
  const embed = useMemo(() => ({ job, onClose: () => leave(onClose), onPublished: () => leave(onPublished) }), [job, leave, onClose, onPublished]);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Test for this job" className={`applicant-shell ${newsreader.variable} fixed inset-0 z-[125] overflow-y-auto bg-(--admin-bg,#f8f7fa)`}>
      <div className="mx-auto max-w-[1100px] px-4 pb-44 min-[768px]:px-8 min-[768px]:pb-10">
        <FormBuilder id={id} embed={embed} />
      </div>
    </div>,
    document.body,
  );
}
