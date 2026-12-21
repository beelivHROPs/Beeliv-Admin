"use client";

/**
 * Reports hub (spec 14 "Recruitment Reports", 28.1 Reports). Recruitment
 * reports first; Workforce / Attendance and Compliance are read-only entries
 * marked "later" (not built in this phase). Report list is adapter data.
 */
import Link from "next/link";
import { Restricted } from "@/components/admin/offers/parts";
import { Briefcase, CalendarCheck, ChevronRight, Clock3, FileText, ShieldCheck, Users } from "@/components/applicant/icons";
import type { LucideIcon } from "@/components/applicant/icons";
import { EmptyState } from "@/components/applicant/primitives";
import { BoardHeading } from "@/components/admin/BoardHeading";
import { BarChart3 } from "@/components/client/icons";
import { ErrorPanel } from "@/components/staff/ErrorPanel";
import { useReportList } from "@/lib/admin/reports/hooks";
import type { ReportEntry } from "@/lib/admin/reports/types";
import { reportHref } from "./meta";
import { StatusChip } from "@/components/client/StatusChip";
import { PA_ICON, PaRow, PaTile } from "@/components/admin/phone/PaList";

const PHONE_ICON: Record<string, string> = { vacancy: PA_ICON.doc, pipeline: PA_ICON.people, interview: PA_ICON.calendar, placement: PA_ICON.shield, history: PA_ICON.clock, workforce: PA_ICON.clock, compliance: PA_ICON.shield };

const ICON: Record<string, LucideIcon> = { vacancy: Briefcase, pipeline: Users, interview: CalendarCheck, placement: ShieldCheck, history: FileText, workforce: Clock3, compliance: ShieldCheck };

export function ReportsHub() {
  const live = useReportList();
  const LEAD = "Pick a report to see the detail.";
  const heading = <BoardHeading title="Reports" lead={LEAD} />;
  if (live.status === "error")
    return (
      <>
        {heading}
        <ErrorPanel title="We could not load the reports" retry={live.retry} />
      </>
    );
  if (live.status === "restricted")
    return (
      <>
        {heading}
        <Restricted what="Reports" />
      </>
    );
  if (live.status === "empty")
    return (
      <>
        {heading}
        <div className="ap-card rounded-[20px] p-6 min-[768px]:p-8">
          <EmptyState icon={BarChart3} title="No reports available" description="Reports appear here once your account has access to them." />
        </div>
      </>
    );
  if (!live.data)
    return (
      <div role="status" aria-busy="true" aria-label="Loading reports">
        {heading}
        <div className="grid grid-cols-1 gap-4 min-[768px]:grid-cols-2 min-[1280px]:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="ap-shimmer h-[132px] rounded-2xl" />
          ))}
        </div>
      </div>
    );
  const rec = live.data.filter((r) => r.group === "recruitment");
  const later = live.data.filter((r) => r.group !== "recruitment");
  return (
    <div>
      <BoardHeading
        title="Reports"
        lead={LEAD}
        right={
          <Link href="/admin/reports/glance" className="ad-bbtn">
            <BarChart3 className="size-4" aria-hidden="true" /> At a glance
          </Link>
        }
      />
      {/* Desktop board (DK_XReports): every report in one grid of tiles. Reports not built yet say "Later". */}
      <div className="ad-rgrid hidden min-[768px]:grid">
        {[...rec, ...later].map((r) => (
          <Tile key={r.id} r={r} />
        ))}
      </div>
      {/* Stage 3 phone (PA_Reports): ONE card of report rows (tile, title, grey line, arrow); reports not built yet sit under "Coming later" with a quiet badge. */}
      <div className="pa pa-body min-[768px]:hidden" style={{ gap: 12 }}>
        <div className="pa-card overflow-hidden">
          <PaRow href="/admin/reports/glance" lead={<PaTile d={PA_ICON.chart} />} title="Business at a glance" sub="Key numbers in one view" />
          {rec.map((r) => (r.availability === "available" && r.report ? <PaRow key={r.id} href={reportHref(r.report)} lead={<PaTile d={PHONE_ICON[r.id] ?? PA_ICON.chart} />} title={r.title} sub={r.description} /> : null))}
        </div>
        {later.length ? (
          <>
            <div className="pa-cap" style={{ marginBottom: -6 }}>Coming later</div>
            <div className="pa-card overflow-hidden">
              {later.map((r) => (
                <div key={r.id} className="pa-row">
                  <PaTile d={PHONE_ICON[r.id] ?? PA_ICON.chart} />
                  <span className="min-w-0 flex-1"><span className="pa-nm block truncate">{r.title}</span><span className="pa-sub block truncate">{r.description}</span></span>
                  <StatusChip tone="mute">Later</StatusChip>
                </div>
              ))}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

/** Desktop tile: icon square, title, one line, then the action row under a hairline. */
function Tile({ r }: { r: ReportEntry }) {
  const Icon = ICON[r.id] ?? BarChart3;
  const open = r.availability === "available" && r.report;
  const body = (
    <>
      <span className="ad-rtile-icon" aria-hidden="true"><Icon className="size-5" /></span>
      <b className="ad-rtile-title">{r.title}</b>
      <span className="ad-rtile-desc">{r.description}</span>
      <span className="ad-rtile-foot">
        {open ? "Open report" : "Later"}
        {open ? <ChevronRight className="size-4" aria-hidden="true" /> : null}
      </span>
    </>
  );
  return open ? (
    <Link href={reportHref(r.report!)} className="ad-rtile">{body}</Link>
  ) : (
    <div className="ad-rtile" data-later="" aria-disabled="true">{body}</div>
  );
}
