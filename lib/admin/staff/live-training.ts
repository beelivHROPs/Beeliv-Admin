"use client";

/**
 * Live "Training and SOPs" for one staff member (lead 2026-12-13: connect the empty tabs). No new backend: reads the
 * published SOPs and, for each, the people it applies to (the same "Who has read it" list as the SOP page), matched
 * on the staff reference. Acknowledged = read (or signed when acknowledgement is required). Null on sample data.
 */
import { useEffect, useState } from "react";
import { contentIsLive, getContent, listContent } from "@/lib/admin/sops-training/service";
import { opsInsights, rec, str } from "@/lib/admin/ops/insights-api";
import type { ActivityRecord, AgreementRecord, TrainingRecord } from "./types";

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

/**
 * Live Agreements for one staff member: the latest answer per agreement from their account setup
 * (org_staff_agreements via /api/admin/ops-insights/staff-agreements; same access rule as the staff record).
 */
export function useLiveAgreements(staffId: string): AgreementRecord[] | null | "loading" {
  const live = contentIsLive();
  const [got, setGot] = useState<{ id: string; rows: AgreementRecord[] } | null>(null);
  useEffect(() => {
    if (!live || !staffId) return;
    let on = true;
    opsInsights("staff-agreements", staffId)
      .then((j) => {
        const rows: AgreementRecord[] = (Array.isArray(j.items) ? j.items : []).map((raw) => {
          const r = rec(raw);
          const v = str(r.version);
          return { id: str(r.id) || str(r.code), name: str(r.title) || str(r.code), version: v ? `v${v.replace(/^v/i, "")}` : "–", state: r.accepted === true ? "Accepted" : "Pending", at: str(r.at) || null };
        });
        if (on) setGot({ id: staffId, rows });
      })
      .catch(() => on && setGot({ id: staffId, rows: [] }));
    return () => {
      on = false;
    };
  }, [live, staffId]);
  if (!live) return null;
  if (!got || got.id !== staffId) return "loading";
  return got.rows;
}

/** Live History updates for one staff member: document reviews and uploads, leave and offers (org_staff_activity). Null off live. */
export function useLiveStaffActivity(staffId: string): ActivityRecord[] | null | "loading" {
  const live = contentIsLive();
  const [got, setGot] = useState<{ id: string; rows: ActivityRecord[] } | null>(null);
  useEffect(() => {
    if (!live || !staffId) return;
    let on = true;
    opsInsights("staff-activity", staffId)
      .then((j) => {
        const rows: ActivityRecord[] = (Array.isArray(j.items) ? j.items : []).map((raw) => {
          const r = rec(raw);
          return { id: str(r.id), actor: str(r.actor) || "System", at: str(r.at), action: str(r.action), from: str(r.from) || null, to: str(r.to) || null };
        });
        if (on) setGot({ id: staffId, rows });
      })
      .catch(() => on && setGot({ id: staffId, rows: [] }));
    return () => {
      on = false;
    };
  }, [live, staffId]);
  if (!live) return null;
  if (!got || got.id !== staffId) return "loading";
  return got.rows;
}
