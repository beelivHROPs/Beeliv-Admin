"use client";

/**
 * Live "Training and SOPs" for one staff member (lead 2026-12-13: connect the empty tabs). No new backend: reads the
 * published SOPs and, for each, the people it applies to (the same "Who has read it" list as the SOP page), matched
 * on the staff reference. Acknowledged = read (or signed when acknowledgement is required). Null on sample data.
 */
import { useEffect, useState } from "react";
import { contentIsLive, getContent, listContent } from "@/lib/admin/sops-training/service";
import type { TrainingRecord } from "./types";

export function useLiveTraining(reference: string): TrainingRecord[] | null | "loading" {
  const live = contentIsLive();
  const [got, setGot] = useState<{ ref: string; rows: TrainingRecord[] } | null>(null);
  useEffect(() => {
    if (!live || !reference) return;
    let on = true;
    (async () => {
      const page = await listContent({ kind: "sop", search: "", status: "published", category: "", limit: 60 });
      const details = await Promise.all(page.rows.map((r) => getContent(r.id).catch(() => null)));
      const rows: TrainingRecord[] = [];
      for (const d of details) {
        const me = d?.assignees.find((a) => a.staffId === reference);
        if (!d || !me) continue;
        rows.push({ id: d.id, title: d.title, kind: "SOP", state: me.doneAt ? "Acknowledged" : "Pending", at: me.doneAt });
      }
      if (on) setGot({ ref: reference, rows });
    })().catch(() => on && setGot({ ref: reference, rows: [] }));
    return () => {
      on = false;
    };
  }, [live, reference]);
  if (!live) return null;
  if (!got || got.ref !== reference) return "loading";
  return got.rows;
}
