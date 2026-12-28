"use client";

/**
 * The job's Test step: the test lives in the application steps (lead 2026-12-28). A test is linked to a job from the
 * test's side (form_items.vacancy_id), so this lists the tests on this job, opens the builder to create one for it
 * (it comes back here), or moves a test you already made onto this job. Applicants of the job take it after the
 * screening questions. A score only helps a person decide; it never rejects anyone.
 */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { SelectMenu } from "@/components/applicant/SelectMenu";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { toast } from "@/components/ui/toast";
import { getForm, listForms, saveForm, subscribeTests } from "@/lib/admin/tests/service";
import type { FormRow } from "@/lib/admin/tests/adapter";
import { explainCaught } from "@/lib/shared/error-messages";
import { NEW_FORM_HREF, formHref } from "@/components/admin/tests/parts";

const STATUS: Record<string, string> = { published: "Applicants take it", draft: "Draft: publish it so applicants take it", archived: "Archived" };

export function JobTestStep({ vacancyId }: { vacancyId: string | null }) {
  const [rows, setRows] = useState<FormRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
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
    if (r.vacancyTitle) {
      const ok = await confirmAction({ tone: "caution", title: `Move "${r.title}" to this job?`, description: `It is on ${r.vacancyTitle} now. Its applicants will stop seeing it.`, confirmLabel: "Move it here" });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const got = await getForm(id);
      if (!got) throw new Error("not_found");
      const { version: _v, updatedAt: _u, updatedBy: _b, status: _s, vacancyTitle: _t, ...rest } = got.form;
      void _v; void _u; void _b; void _s; void _t;
      await saveForm({ ...rest, vacancyId: job });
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
              <Link href={`${formHref(t.id)}?job=${job}`} className="ap-btn ap-btn-s ap-btn-sm">Edit</Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-[14px] text-(--ap-muted)">No test yet. Applicants take it after the screening questions.</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`${NEW_FORM_HREF}?job=${job}`} className="ap-btn ap-btn-p ap-btn-sm text-white! max-[767px]:h-12 max-[767px]:w-full">{mine.length ? "Create another test" : "Create a test"}</Link>
      </div>
      {others.length ? (
        <div>
          <span className="mb-1 block text-[13px] font-bold text-(--ap-ink-2)">Or use a test you made</span>
          <SelectMenu
            label="Use a test you made"
            placeholder="Choose a test"
            value=""
            onChange={(v) => void attachTest(v)}
            options={others.map((t) => ({ value: t.id, label: t.vacancyTitle ? `${t.title} (on ${t.vacancyTitle})` : t.title }))}
          />
        </div>
      ) : null}
      <p className="m-0 text-[13px] text-(--ap-muted)">Save your changes to this job before you leave to create a test.</p>
    </div>
  );
}
