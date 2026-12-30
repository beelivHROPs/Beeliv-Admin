"use client";

/**
 * Phone Questions step of the test builder (PA_TestBuild, step 2), in the approved LIST -> DETAIL pattern:
 *   - one card of rows: number, the question, "Choose one · 1 point · Marked automatically"; "..." opens the row's
 *     actions (Move up / Move down / Duplicate / Delete) in a sheet.
 *   - tapping a row opens that question on its own full page (top bar back + "Question 3", the fields, Done).
 * Desktop never renders this: FormBuilder keeps the stacked editors there.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { PaSheet, PaSheetRow } from "@/components/admin/phone/Sheet";
import "@/components/admin/phone/pa.css";
import type { FormKind, FormQuestion } from "@/lib/forms/types";
import { QuestionEditor, type QuestionErrors } from "./QuestionEditor";
import { TYPE_LABEL, isChoice } from "./parts";

const BACK = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>;
const DOTS = <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>;

function lineOf(q: FormQuestion, kind: FormKind): string {
  const bits: string[] = [TYPE_LABEL[q.type]];
  if (kind === "test") {
    bits.push(`${q.points ?? 0} pt`);
    bits.push(isChoice(q.type) && q.marking === "auto" ? "Auto-marked" : "You mark it");
  }
  return bits.join(" · ");
}

export function PhoneQuestions({
  questions,
  kind,
  errors,
  listError,
  onAdd,
  onChange,
  onMove,
  onDuplicate,
  onDelete,
}: {
  questions: FormQuestion[];
  kind: FormKind;
  errors: Record<string, QuestionErrors>;
  listError?: string;
  /** Adds a blank question and returns its id. */
  onAdd: () => string;
  onChange: (q: FormQuestion) => void;
  onMove: (i: number, dir: -1 | 1) => void;
  onDuplicate: (i: number) => void;
  onDelete: (i: number) => Promise<boolean>;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [menuAt, setMenuAt] = useState<number | null>(null);
  const openIndex = openId ? questions.findIndex((q) => q.id === openId) : -1;
  const open = openIndex >= 0 ? questions[openIndex] : null;

  // The question page is a real step back: the phone back gesture closes it, not the whole builder.
  useEffect(() => {
    if (!openId) return;
    window.history.pushState({ paQuestion: openId }, "");
    const onPop = () => setOpenId(null);
    window.addEventListener("popstate", onPop);
    const html = document.documentElement;
    const was = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      window.removeEventListener("popstate", onPop);
      html.style.overflow = was;
    };
  }, [openId]);
  const close = () => {
    if (window.history.state?.paQuestion) window.history.back();
    else setOpenId(null);
  };

  const menuQ = menuAt !== null ? questions[menuAt] : null;

  return (
    <div className="pa flex min-w-0 flex-col gap-3">
      {questions.length === 0 ? (
        <div className="pa-card"><p className="pa-empty">No questions yet. Add your first one, then choose how it is answered{kind === "test" ? " and how many points it is worth" : ""}.</p></div>
      ) : (
        <div className="pa-card overflow-hidden">
          {questions.map((q, i) => {
            const bad = !!errors[q.id];
            return (
              <div key={q.id} className="pa-row" style={{ paddingRight: 6 }}>
                <button type="button" onClick={() => setOpenId(q.id)} className="flex min-w-0 flex-1 items-center gap-3 border-0 bg-transparent p-0 text-left font-[inherit] text-inherit">
                  <span className="flex size-8 flex-none items-center justify-center rounded-full bg-(--ap-tint-soft) text-[13px] font-bold text-[var(--ap-violet,var(--admin-primary))]" aria-hidden="true">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="pa-nm block">{q.prompt.trim() || <span className="text-(--ap-muted)">Untitled question</span>}</span>
                    <span className="pa-sub block" style={bad ? { color: "#b4233c", fontWeight: 700 } : undefined}>{bad ? "Needs a fix" : lineOf(q, kind)}</span>
                  </span>
                </button>
                <button type="button" className="flex size-10 flex-none items-center justify-center rounded-full border-0 bg-transparent text-(--ap-muted)" aria-label={`Actions for question ${i + 1}`} onClick={() => setMenuAt(i)}>{DOTS}</button>
              </div>
            );
          })}
        </div>
      )}
      {listError ? <p role="alert" className="m-0 text-[13px] font-semibold text-(--ap-rose)">{listError}</p> : null}
      <button type="button" className="pa-gbtn self-start" onClick={() => setOpenId(onAdd())}>Add a question</button>

      <PaSheet title={menuAt !== null ? `Question ${menuAt + 1}` : ""} open={menuQ !== null} onClose={() => setMenuAt(null)}>
        {menuAt !== null && menuQ ? (
          <>
            {menuAt > 0 ? <PaSheetRow title="Move up" onClick={() => { onMove(menuAt, -1); setMenuAt(null); }} trailing={<span />} /> : null}
            {menuAt < questions.length - 1 ? <PaSheetRow title="Move down" onClick={() => { onMove(menuAt, 1); setMenuAt(null); }} trailing={<span />} /> : null}
            <PaSheetRow title="Duplicate" sub="Adds a copy under it" onClick={() => { onDuplicate(menuAt); setMenuAt(null); }} trailing={<span />} />
            <PaSheetRow title={<span className="text-[#b4233c]">Delete</span>} onClick={() => { const i = menuAt; setMenuAt(null); void onDelete(i); }} trailing={<span />} />
          </>
        ) : null}
      </PaSheet>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div className="pa fixed inset-0 z-[120] flex flex-col bg-[#f8f7fa] min-[768px]:hidden [html[data-admin-theme=dark]_&]:bg-(--ap-bg)" role="dialog" aria-modal="true" aria-label={`Question ${openIndex + 1}`}>
              <div className="pa-top">
                <button type="button" className="pa-rb" aria-label="Back to questions" onClick={close}>{BACK}</button>
                <span className="pa-tt">Question {openIndex + 1} of {questions.length}</span>
                <span className="w-10 flex-none" aria-hidden="true" />
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-1 pb-6">
                <ol className="m-0 list-none p-0">
                  <QuestionEditor
                    phone
                    q={open}
                    index={openIndex}
                    total={questions.length}
                    kind={kind}
                    errors={errors[open.id]}
                    onChange={onChange}
                    onMove={(dir) => onMove(openIndex, dir)}
                    onDuplicate={() => onDuplicate(openIndex)}
                    onDelete={() => { void onDelete(openIndex).then((gone) => { if (gone) close(); }); }}
                  />
                </ol>
              </div>
              <div className="pa-foot">
                <button type="button" className="pa-pbtn w-full" onClick={close}>Done</button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
