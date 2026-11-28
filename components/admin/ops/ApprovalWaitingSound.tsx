"use client";

import { useOpsSummary } from "@/lib/admin/ops/hooks";
import { useIncreaseSound } from "@/lib/admin/use-increase-sound";
import { useAuthLive } from "@/lib/ui/auth-live";

/**
 * Sound-only helper (renders nothing), mounted by AdminShell only while the Operations identity is active.
 * Plays the door chime once each time the number of approvals waiting for Operations goes UP while mounted.
 * The first load only sets the baseline, so there is no sound on arrival. The Approvals nav, Ops Home and the
 * approvals list already show the waiting count, so the sound is never the only signal.
 *
 * Live deployments: the approvals summary still comes from sample data (lib/admin/ops/service.ts), so nothing is
 * loaded and nothing plays until a real approvals source exists. Previews keep the sample-driven chime.
 */
export function ApprovalWaitingSound() {
  return useAuthLive() ? null : <SampleApprovalWaitingSound />;
}

function SampleApprovalWaitingSound() {
  const { data } = useOpsSummary();
  useIncreaseSound(data ? data.waitingSelections + data.waitingOffers : null, "approvalWaiting");
  return null;
}
