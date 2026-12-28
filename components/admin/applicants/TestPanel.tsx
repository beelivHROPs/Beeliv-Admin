"use client";

/**
 * The applicant's Test tab (lead 2026-12-28: everything an applicant sends sits on their own page). Finds the test on
 * this applicant's job (or a test for every applicant they took), then shows their answers with marking in place, the
 * same view as the old Tests results page, without the name header. Nothing sent yet: says so plainly.
 */
import { FileText } from "@/components/applicant/icons";
import { EmptyState } from "@/components/applicant/primitives";
import { ErrorPanel } from "@/components/staff/ErrorPanel";
import { SubmissionDetailView, type NextAction } from "@/components/admin/tests/SubmissionDetailView";
import { RECO_LABEL } from "@/components/admin/tests/parts";
import { useApplicantTest } from "@/lib/admin/tests/hooks";
import { StatCard } from "@/components/admin/detail/DetailKit";
import type { ApplicantDetail } from "@/lib/admin/applicants/types";

export function TestPanel({ a, next = null }: { a: ApplicantDetail; next?: NextAction }) {
  const t = useApplicantTest(a.id, a.vacancyId);
  if (t.status === "loading") return <div className="ap-shimmer h-[240px] rounded-2xl" role="status" aria-busy="true" aria-label="Loading the test" />;
  if (t.status === "error") return <ErrorPanel title="We could not load the test" retry={t.retry} />;
  if (t.status === "restricted") return <Empty title="Test answers are not shared with your account" text="Ask your Beeliv team if you need to see them." />;
  if (!t.data) return <Empty title="This job has no test" text="Add one from the job's Test step if you want applicants to take one." />;
  if (!t.data.submissionId) return <Empty title="Not taken yet" text={`${a.name.split(" ")[0]} has not sent "${t.data.title}" yet. Their answers will appear here.`} />;
  return <SubmissionDetailView formId={t.data.formId} submissionId={t.data.submissionId} embedded next={next} />;
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="ap-card rounded-[20px] p-6 min-[768px]:p-8">
      <EmptyState icon={FileText} title={title} description={text} />
    </div>
  );
}

/** Overview tile: the job test's real state (replaces the old "Service test" tile, which was never filled on live).
 *  Hidden when the job has no test; opens the Test tab. */
export function TestStat({ a }: { a: ApplicantDetail }) {
  const t = useApplicantTest(a.id, a.vacancyId);
  if (a.journeyKinds && !a.journeyKinds.includes("test-or-form")) return null;
  if (t.status === "loading") return <div className="ap-shimmer h-[120px] rounded-2xl" role="status" aria-busy="true" aria-label="Loading the test" />;
  if (t.status !== "ready" || !t.data) return null;
  const sent = !!t.data.submissionId;
  const reco = t.data.recommendation;
  return <StatCard label="Test" value={sent ? "Sent" : "Not yet"} caption={!sent ? "Not taken" : reco ? `You said: ${RECO_LABEL[reco]}` : "See answers"} href="?tab=test" />;
}
