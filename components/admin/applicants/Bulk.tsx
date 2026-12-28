"use client";

/**
 * Bulk actions on the live Applicants list (lead 2026-12-28: "less manual"). Tick several people, then Shortlist,
 * Put on hold, Reject or Move to Talent Pool. Each person goes through the SAME single action (same server checks, same
 * history entry, same emails), one after another; anyone the action does not fit is skipped and counted, never forced.
 */
import { useEffect, useRef, useState } from "react";
import { performApplicantAction } from "@/lib/admin/applicants/hooks";
import type { ApplicantRow, RecruitmentAction } from "@/lib/admin/applicants/types";
import type { NoteSheetConfig } from "./NoteSheet";

export type BulkKind = Extract<RecruitmentAction, "shortlist" | "hold" | "reject" | "talent-pool">;

const DONE: Record<BulkKind, string> = { shortlist: "shortlisted", hold: "put on hold", reject: "rejected", "talent-pool": "moved to the Talent Pool" };

/** Who each action can apply to (the server checks again). */
export const fits = (k: BulkKind, r: ApplicantRow) =>
  k === "shortlist" ? r.status === "active" && r.stage <= 1 && !(r.stage === 1 && r.shortlisted)
  : k === "hold" ? r.status === "active"
  : k === "reject" ? r.status === "active" || r.status === "hold"
  : r.status !== "talent-pool" && !r.inTalentPool;

export const bulkSheet = (k: Exclude<BulkKind, "shortlist">, n: number): NoteSheetConfig => {
  const who = `${n} ${n === 1 ? "applicant" : "applicants"}`;
  return k === "hold" ? { title: `Put ${who} on hold`, description: "The applications are kept, not rejected. One note is saved in each person's history.", label: "Reason for the hold", confirmLabel: "Put on hold", tone: "neutral" }
    : k === "reject" ? { title: `Reject ${who}`, description: "Each person is told their application was not successful. The records are kept. One note is saved in each person's history.", label: "Reason for rejecting", confirmLabel: `Reject ${n}`, tone: "danger" }
    : { title: `Move ${who} to the Talent Pool`, description: "They stay on record and can be matched to future roles.", label: "Note (optional)", confirmLabel: "Move to Talent Pool", tone: "neutral", noteOptional: true };
};

export function useBulk(onDone: () => void) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const clear = () => setSelected(new Set());
  /** Desktop: Shift + click ticks (or unticks) everything from the last one clicked to this one, in the order shown. */
  const last = useRef<string | null>(null);
  const pick = (id: string, ids: string[], shift: boolean) => {
    const from = last.current ? ids.indexOf(last.current) : -1;
    const to = ids.indexOf(id);
    last.current = id;
    if (!shift || from < 0 || to < 0) return toggle(id);
    const range = ids.slice(Math.min(from, to), Math.max(from, to) + 1);
    setSelected((s) => { const n = new Set(s); const on = !s.has(id); for (const x of range) { if (on) n.add(x); else n.delete(x); } return n; });
  };
  // Esc clears the selection (only while something is selected and no dialog is open).
  const any = selected.size > 0;
  useEffect(() => {
    if (!any) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("[role=dialog]")) setSelected(new Set()); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [any]);

  async function run(k: BulkKind, rows: ApplicantRow[], note?: string) {
    const picked = rows.filter((r) => selected.has(r.id));
    const doable = picked.filter((r) => fits(k, r));
    setBusy(true);
    let ok = 0;
    let failed = 0;
    for (const r of doable) {
      try {
        await performApplicantAction(r.id, { action: k, note: note || undefined });
        ok++;
      } catch {
        failed++;
      }
    }
    setBusy(false);
    const skipped = picked.length - doable.length;
    const parts = [`${ok} ${ok === 1 ? "applicant was" : "applicants were"} ${DONE[k]}.`];
    if (skipped) parts.push(`${skipped} skipped (not at a step where this applies).`);
    if (failed) parts.push(`${failed} could not be changed. Try them one by one.`);
    setNotice({ ok: failed === 0 && ok > 0, text: parts.join(" ") });
    clear();
    onDone();
  }

  return { selected, setSelected, toggle, pick, clear, busy, notice, setNotice, run };
}
