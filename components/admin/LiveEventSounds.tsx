"use client";

/**
 * Event sounds on LIVE (renders nothing). The prototype's sounds are driven by sample notifications, which live hides,
 * so here the approved sound identity (lib/admin/sound.ts) listens to REAL data instead:
 *   - a new client staff request in the Inbox  -> service bell (ringtone, stops when Inbox is opened / Escape)
 *   - a new client Support message             -> wood block (message)
 *   - Operations only: an application newly waiting for Head of Operations approval -> door chime (approvalWaiting)
 * Checks once a minute while the tab is visible (and on returning to the tab). The first check only sets the
 * baseline, so there is never a sound on arrival. Every event also shows on screen (Inbox list, Approval tab).
 * All the usual sound rules apply (Sounds on, category on, quiet hours, after a user gesture).
 */
import { useEffect, useRef } from "react";
import { liveApplicantsAdapter } from "@/lib/admin/applicants/live";
import { getList } from "@/lib/admin/inbox/service";
import { playAdminSound } from "@/lib/admin/sound";
import { teamAccessMode } from "@/lib/admin/team-access/mode";

const EVERY_MS = 60_000;

export function LiveEventSounds({ ops }: { ops: boolean }) {
  const seen = useRef<Set<string> | null>(null);
  const waiting = useRef<number | null>(null);

  useEffect(() => {
    if (teamAccessMode() !== "live") return;
    let stopped = false;

    async function check() {
      if (stopped || document.visibilityState !== "visible") return;
      const [list, approvals] = await Promise.all([
        getList().catch(() => null),
        ops
          ? liveApplicantsAdapter
              .listApplicants({ search: "", tab: "approval", stage: "", vacancyId: "", clientId: "", recruiterId: "", sort: "newest", page: 1, pageSize: 1 })
              .then((p) => p.tabCounts.approval)
              .catch(() => null)
          : Promise.resolve(null),
      ]);
      if (stopped) return;
      if (list) {
        const fresh = seen.current ? list.cases.filter((c) => !seen.current!.has(c.id)) : [];
        seen.current = new Set(list.cases.map((c) => c.id));
        const onInbox = window.location.pathname.startsWith("/admin/inbox");
        if (fresh.some((c) => c.category === "workforce-request")) playAdminSound(onInbox ? "notify" : "ringtone");
        else if (fresh.length) playAdminSound("message");
      }
      if (approvals != null) {
        if (waiting.current != null && approvals > waiting.current) playAdminSound("approvalWaiting");
        waiting.current = approvals;
      }
    }

    void check();
    const timer = window.setInterval(() => void check(), EVERY_MS);
    const onVisible = () => document.visibilityState === "visible" && void check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [ops]);

  return null;
}
