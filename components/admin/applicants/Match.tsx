"use client";

/**
 * "Good match" badge (lead 2026-12-28, pass mark 60%). Shown only while an applicant is being screened.
 * Submit is refused without a CV, valid ID and passport photo, so on live the test is the one thing that differs:
 *   Strong   = test marked and at or above the pass mark
 *   Possible = test sent but some answers still need marking
 *   Weak     = test marked and below the pass mark
 * A job with no test shows no badge. The badge only helps a person decide; it never moves anyone.
 */
import { useEffect, useState } from "react";
import { listTestScores, type TestScore } from "@/lib/admin/tests/service";
import type { ApplicantRow } from "@/lib/admin/applicants/types";

export const PASS_MARK = 60;

export type Match = { tone: "ok" | "wn" | "mu"; text: "Strong" | "Possible" | "Weak"; detail: string };

export function matchOf(s: TestScore | undefined): Match | null {
  if (!s) return null;
  if (s.waiting > 0 || s.percent === null) return { tone: "wn", text: "Possible", detail: "Needs marking" };
  if (s.percent >= PASS_MARK) return { tone: "ok", text: "Strong", detail: `Test ${s.percent}%` };
  return { tone: "mu", text: "Weak", detail: `Test ${s.percent}%` };
}

/** Screening = still at New or Review, active, not yet shortlisted. */
export const screening = (r: ApplicantRow) => r.status === "active" && r.stage <= 1 && !r.shortlisted;

/** Test results for the rows on screen, reloaded when the set of jobs changes. */
export function useMatches(rows: ApplicantRow[] | undefined): (r: ApplicantRow) => Match | null {
  const key = [...new Set((rows ?? []).filter(screening).map((r) => r.vacancyId))].sort().join(",");
  const [scores, setScores] = useState<{ key: string; map: Map<string, TestScore> }>({ key: "", map: new Map() });
  useEffect(() => {
    if (!key) return;
    let on = true;
    listTestScores(key.split(",")).then((map) => { if (on) setScores({ key, map }); }).catch(() => undefined);
    return () => { on = false; };
  }, [key]);
  return (r) => (screening(r) ? matchOf(scores.map.get(r.id)) : null);
}
