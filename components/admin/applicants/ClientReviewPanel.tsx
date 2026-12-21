"use client";

/**
 * Desktop "Client review" tab on the applicant page (lead 2026-12-21: sharing with the client gets its own tab instead
 * of sitting at the bottom of Interviews). Live: the share card (LiveClientReview). Localhost sample mode: where this
 * applicant's sample review stands, with a link to it.
 */
import Link from "next/link";
import { FoldCard } from "@/components/admin/Fold";
import { teamAccessMode } from "@/lib/admin/team-access/mode";
import { useClientReviews } from "@/lib/admin/client-review/hooks";
import { clientReviewHref, ReviewChip, submittedOn } from "@/components/admin/client-review/meta";
import type { ApplicantDetail } from "@/lib/admin/applicants/types";
import { LiveClientReview } from "./LiveClientReview";

export function ClientReviewPanel({ a }: { a: ApplicantDetail }) {
  return teamAccessMode() === "live" ? <LiveClientReview applicationId={a.id} clientName={a.client || "the client"} /> : <Sample a={a} />;
}

function Sample({ a }: { a: ApplicantDetail }) {
  const list = useClientReviews({ search: "", tab: "all", clientId: "", vacancyId: "", limit: 500 });
  const row = list.data?.rows.find((r) => r.applicantId === a.id) ?? null;
  return (
    <FoldCard title="Client review">
      {!list.data ? (
        <div className="ap-shimmer h-16 rounded-xl" role="status" aria-label="Loading the client review" />
      ) : !row ? (
        <p className="m-0 text-[15px] text-(--ap-muted)">Not shared with {a.client || "the client"} yet.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3 text-[15px]">
          <ReviewChip status={row.status} decision={row.decision} />
          <span className="text-(--ap-muted)">{row.status === "ready" ? "Ready to send" : `Sent ${submittedOn(row.submittedAt)}`}</span>
          <Link href={clientReviewHref(row.id)} className="ap-btn ap-btn-s ap-btn-sm ml-auto">{row.status === "ready" ? "Send to client" : "Open the review"}</Link>
        </div>
      )}
    </FoldCard>
  );
}
