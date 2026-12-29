"use client";

/**
 * Head of Operations Home (ops-home-v2 board, project lead 2026-11-29). Built from the approved HR and Client Home
 * pieces in the Ops colours (the `admin-role-ops` tokens): the HR greeting card with "Needs you today", the number strip,
 * "Requires your attention", the Client banner, donuts (components/client/charts), the payroll card and compliance tiles.
 * Ops-only parts: the approvals queue and HR coverage with Assign HR (ClientCoverageSheet).
 * Every figure and row links to its page (filtered where that page reads a filter from the address).
 * Data: ./ops-home-data.ts (live sources on live, sample sources in the prototype; a missing source = calm empty state).
 */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CircleAlert, ChevronRight } from "@/components/applicant/icons";
import { RelativeTime } from "@/components/applicant/RelativeTime";
import { StatusChip } from "@/components/client/StatusChip";
import { ChartLegend, DonutChart, type DonutSegment } from "@/components/client/charts";
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { Flat, FLAT_BOX, FlatEmpty, rowLine } from "@/components/admin/overview/Flat";
import { BannerButton, HeroBanner, useHasBanner } from "@/components/admin/overview/BannerControl";
import { PipelineFlat } from "@/components/admin/overview/HomeDesktop";
import { approvalHref, approvalsListHref, APPROVALS_HREF } from "@/components/admin/ops/meta";
import { greeting } from "@/lib/admin/format";
import { formatNaira } from "@/lib/admin/payroll/types";
import { OPS_USER, useLiveAdminProfile } from "@/lib/admin/ops/identity";
import { useHrCoverage, type CoverageClient, type HrCoverage } from "@/lib/admin/ops/hr-coverage";
import { ClientCoverageSheet, requestsChip } from "../coverage/ClientCoverageSheet";
import { teamAccessMode } from "@/lib/admin/team-access/mode";
import { loadOpsHome, type OpsHomeData } from "./ops-home-data";
import "@/components/admin/overview/calm.css";

const COVERAGE_HREF = "/admin/ops/hr-coverage";
const NO_HR_HREF = `${COVERAGE_HREF}?quick=no-hr`;
const LATE_HREF = `${COVERAGE_HREF}?quick=late`;
const PAYROLL_HREF = "/admin/clients/payroll";
const ATTENDANCE_HREF = "/admin/workforce/attendance";
const KIND_LABEL = { selection: "Selection", offer: "Offer" } as const;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Short money for the strip: ₦4.85m, ₦900k. */
function shortNaira(n: number): string {
  if (n >= 1_000_000) return `₦${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}m`;
  if (n >= 1_000) return `₦${Math.round(n / 1_000)}k`;
  return formatNaira(n);
}
const DASH = "—";

type Need = { key: string; count: number; label: string; action: string; href: string; urgent?: boolean };

function buildNeeds(d: OpsHomeData | null, cov: HrCoverage | null): Need[] {
  const noHr = cov ? cov.clients.filter((c) => !c.inCharge).length : 0;
  const late = cov ? cov.clients.reduce((n, c) => n + c.lateRequests, 0) : 0;
  const all: Need[] = [
    { key: "approvals", count: d?.approvals?.length ?? 0, label: "Approvals waiting", action: "Review", href: approvalsListHref({ tab: "waiting" }), urgent: true },
    { key: "nohr", count: noHr, label: noHr === 1 ? "Client with no HR assigned" : "Clients with no HR assigned", action: "Assign", href: NO_HR_HREF, urgent: true },
    { key: "overdue", count: d?.payroll?.overdueClients ?? 0, label: "Payroll overdue", action: "Open", href: PAYROLL_HREF },
    { key: "late", count: late, label: late === 1 ? "Request waiting over 4 hours" : "Requests waiting over 4 hours", action: "Open", href: LATE_HREF },
    { key: "shifts", count: d?.attendance?.incomplete ?? 0, label: (d?.attendance?.incomplete ?? 0) === 1 ? "Incomplete shift" : "Incomplete shifts", action: "Fix", href: ATTENDANCE_HREF },
    { key: "reported", count: d?.payroll?.reportedPeriods.length ?? 0, label: "Payment reported, to confirm", action: "Confirm", href: PAYROLL_HREF },
  ];
  return all.filter((n) => n.count > 0);
}

export function OpsCommandHome() {
  const [data, setData] = useState<OpsHomeData | null>(null);
  useEffect(() => {
    let off = false;
    void loadOpsHome().then((d) => {
      if (!off) setData(d);
    });
    return () => {
      off = true;
    };
  }, []);
  const coverage = useHrCoverage(true);
  const cov = coverage.data;
  const profile = useLiveAdminProfile();
  // Live is known from the first render (never the prototype's sample name while the page loads).
  const live = data ? data.live : teamAccessMode() === "live";
  const firstName = live ? profile?.fullName.trim().split(/\s+/)[0] || "" : OPS_USER.firstName;
  const [sheet, setSheet] = useState<{ clientId: string; assign: boolean } | null>(null);
  const sheetClient = sheet && cov ? cov.clients.find((c) => c.clientId === sheet.clientId) ?? null : null;
  const needs = useMemo(() => buildNeeds(data, cov), [data, cov]);
  const openAssign = (c: CoverageClient, assign: boolean) => setSheet({ clientId: c.clientId, assign });
  const firstNoHr = cov?.clients.find((c) => !c.inCharge) ?? null;

  return (
    <div className="ops-calm calm-home flex flex-col gap-5 pb-24">
      <h1 className="sr-only">Operations Home</h1>
      <UrgentBanner data={data} cov={cov} onAssign={firstNoHr && cov?.canAssign ? () => openAssign(firstNoHr, true) : null} />

      <div className="grid grid-cols-1 gap-5 min-[1100px]:grid-cols-12">
        <Greeting
          className="min-[1100px]:col-span-7"
          firstName={firstName}
          needs={needs}
          data={data}
          cov={cov}
          onAssign={cov?.canAssign && firstNoHr ? () => openAssign(firstNoHr, true) : null}
        />
        <NeedsToday needs={needs} loading={!data} className="min-[1100px]:col-span-5" />
      </div>

      <Strip data={data} cov={cov} />
      <SummaryLine data={data} cov={cov} />

      <div className="grid grid-cols-1 gap-5 min-[1100px]:grid-cols-12">
        <CoverageCard cov={cov} status={coverage.status} onOpen={openAssign} className="min-[1100px]:col-span-7" />
        <Attention data={data} cov={cov} className="min-[1100px]:col-span-5" />
      </div>

      <div className="grid grid-cols-1 gap-5 min-[768px]:grid-cols-2 min-[1100px]:grid-cols-3">
        <AttendanceDonut data={data} />
        <StaffByClient cov={cov} />
        <PayrollCard data={data} className="min-[768px]:col-span-2 min-[1100px]:col-span-1" />
      </div>

      <div className="grid grid-cols-1 gap-5 min-[1100px]:grid-cols-12">
        <div className="min-w-0 min-[1100px]:col-span-7">
          {data?.pipeline ? <PipelineFlat pipeline={data.pipeline} /> : <Flat title="Recruitment pipeline"><FlatEmpty title={data ? "No applicants in the pipeline" : "Loading"} description={data ? "Applicants appear here by stage." : "Please wait."} /></Flat>}
        </div>
        <ComplianceCard data={data} className="min-[1100px]:col-span-5" />
      </div>

      <div className="grid grid-cols-1 gap-5 min-[1100px]:grid-cols-12">
        <ActivityCard data={data} className="min-[1100px]:col-span-7" />
        <HrTeamToday cov={cov} className="min-[1100px]:col-span-5" />
      </div>

      {sheet && sheetClient && cov ? <ClientCoverageSheet key={`${sheet.clientId}:${sheet.assign}`} client={sheetClient} coverage={cov} startAssigning={sheet.assign} onClose={() => setSheet(null)} /> : null}
    </div>
  );
}

/* ---------- urgent banner (Client Home pattern): only when payroll is overdue or a client has no HR ---------- */

function UrgentBanner({ data, cov, onAssign }: { data: OpsHomeData | null; cov: HrCoverage | null; onAssign: (() => void) | null }) {
  const worst = data?.payroll?.worstOverdue ?? null;
  const noHr = cov?.clients.filter((c) => !c.inCharge) ?? [];
  if (!worst && noHr.length === 0) return null;
  const title = worst
    ? `${formatNaira(worst.total)} payroll is ${plural(worst.daysLate, "day")} overdue at ${worst.clientName}`
    : noHr.length === 1
      ? `${noHr[0].name} has no HR in charge`
      : `${noHr.length} clients have no HR in charge`;
  const sub = worst ? `${worst.label}${worst.lastReminderAt ? " · reminder sent" : ""}` : "Their requests go unanswered until an HR officer is assigned.";
  const btn = "inline-flex h-10 shrink-0 items-center rounded-full border border-(--ap-line) bg-(--ap-surface) px-4 text-[13px] font-bold whitespace-nowrap text-(--ap-violet) hover:bg-(--ap-tint-soft)";
  return (
    <section role="status" className="flex items-center gap-3.5 rounded-[14px] border border-(--ap-rose-bg) bg-(--ap-rose-bg) px-4 py-3 max-[560px]:flex-wrap">
      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-(--ap-surface) text-(--ap-rose)" aria-hidden="true">
        <CircleAlert className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1 leading-tight">
        <b className="block text-[14.5px] text-(--ap-ink)">{title}</b>
        <span className="mt-0.5 block text-[12.5px] text-(--ap-muted)">{sub}</span>
      </div>
      {worst ? (
        <Link href={`${PAYROLL_HREF}?open=${encodeURIComponent(worst.id)}`} className={btn}>Open payroll</Link>
      ) : onAssign ? (
        <button type="button" onClick={onAssign} className={btn}>Assign HR</button>
      ) : (
        <Link href={NO_HR_HREF} className={btn}>Open HR coverage</Link>
      )}
    </section>
  );
}

/* ---------- greeting card (HR Home) with the approvals queue ---------- */

function Greeting({ firstName, needs, data, cov, onAssign, className = "" }: { firstName: string; needs: Need[]; data: OpsHomeData | null; cov: HrCoverage | null; onAssign: (() => void) | null; className?: string }) {
  const hasBanner = useHasBanner(null);
  const onPhoto = hasBanner
    ? ({ "--ap-ink": "white", "--ap-ink-2": "rgba(255,255,255,.9)", "--ap-muted": "rgba(255,255,255,.76)", "--ap-line": "rgba(255,255,255,.24)" } as React.CSSProperties)
    : undefined;
  const total = needs.reduce((n, x) => n + x.count, 0);
  const first = needs[0];
  const att = data?.attendance;
  const scheduled = att ? att.present + att.late + att.absent + att.onLeave : 0;
  const onShift = att ? att.present + att.late : 0;
  const waiting = data?.approvals ?? null;
  const now = new Date();
  return (
    <section style={onPhoto} className={`relative flex min-w-0 flex-col overflow-hidden rounded-[10px] border border-(--ap-line) bg-(--ap-tint) ${className}`}>
      <HeroBanner fallbackUrl={null} />
      <div className="relative flex min-w-0 flex-1 flex-col p-5 min-[768px]:p-6">
        <p className="flex items-center gap-2 text-[11.5px] font-semibold tracking-[.14em] text-(--ap-muted) uppercase">
          <span aria-hidden="true" className="h-0.5 w-5 rounded-full bg-(--ap-gold)" />
          {now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} · All clients
        </p>
        <h2 className="ap-serif mt-3 text-[28px] leading-[1.1] text-(--ap-ink) min-[768px]:text-[32px]">
          {greeting(now)}{firstName ? `, ${firstName}` : ""}.
        </h2>
        <p className="mt-2 max-w-[56ch] text-[14.5px] leading-[1.5] text-(--ap-ink-2)">
          {total > 0 ? (
            <>
              <b className="font-semibold text-(--ap-ink)">{plural(total, "thing")} need{total === 1 ? "s" : ""} you.</b>
              {first ? ` Start with ${first.count} ${first.label.toLowerCase()}.` : ""}
            </>
          ) : data ? (
            "Nothing needs you right now."
          ) : (
            "Loading your day."
          )}
          {att && scheduled > 0 ? ` ${onShift} of ${scheduled} staff are on shift${cov ? ` across ${plural(cov.clients.length, "client")}` : ""}.` : ""}
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Link href={approvalsListHref({ tab: "waiting" })} className="ap-btn ap-btn-p h-10 rounded-full px-5 text-[14px] text-white!">Review approvals</Link>
          {onAssign ? (
            <button type="button" onClick={onAssign} className="ap-btn ap-btn-o h-10 rounded-full px-5 text-[14px]">Assign HR</button>
          ) : (
            <Link href={COVERAGE_HREF} className="ap-btn ap-btn-o h-10 rounded-full px-5 text-[14px]">Assign HR</Link>
          )}
          <BannerButton />
        </div>
        <div className="mt-5 border-t border-(--ap-line) pt-3.5">
          <div className="mb-1 flex items-center justify-between gap-3">
            <h3 className="text-[14px] leading-tight font-semibold text-(--ap-ink)">Waiting for your decision</h3>
            <Link href={APPROVALS_HREF} className="text-[12.5px] font-semibold text-(--ap-violet) hover:text-(--ap-violet-2)">Approvals</Link>
          </div>
          {!data ? (
            <p className="py-2 text-[13px] text-(--ap-muted)">Loading approvals.</p>
          ) : !waiting ? (
            <FlatEmpty title="No approvals waiting" description="Selections and offers HR sends you appear here." />
          ) : waiting.length === 0 ? (
            <FlatEmpty title="No approvals waiting" description="You are up to date." />
          ) : (
            <ul className="m-0 flex list-none flex-col p-0">
              {waiting.slice(0, 3).map((r, i) => (
                <li key={r.id} className={rowLine(i)}>
                  <div className="flex min-h-12 items-center gap-3 py-1.5">
                    <b className="w-[74px] shrink-0 text-[13.5px] font-semibold text-(--ap-ink)">{KIND_LABEL[r.kind]}</b>
                    <span className="min-w-0 flex-1 truncate text-[13.5px] text-(--ap-ink-2)">
                      {r.applicant.name} · {r.role} · {r.client}
                    </span>
                    <Link href={approvalHref(r.id)} className="ap-btn ap-btn-p h-8 shrink-0 rounded-full px-4 text-[12.5px] text-white!">Review</Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

function NeedsToday({ needs, loading, className = "" }: { needs: Need[]; loading: boolean; className?: string }) {
  return (
    <Flat title="Needs you today" className={className}>
      {needs.length === 0 ? (
        <FlatEmpty title={loading ? "Loading" : "Nothing needs you right now"} description={loading ? "Please wait." : "Urgent work shows here as it comes in."} />
      ) : (
        <ul className="m-0 list-none p-0">
          {needs.map((n, i) => (
            <li key={n.key} className={rowLine(i)}>
              <Link href={n.href} className="flex min-h-12 items-center gap-3">
                <b className="w-7 shrink-0 text-right text-[18px] font-semibold text-(--ap-ink) tabular-nums">{n.count}</b>
                <span className="min-w-0 flex-1 text-[14px] text-(--ap-ink)">
                  {n.label}
                  {n.urgent ? <span aria-hidden="true" className="ml-1.5 inline-block size-1.5 rounded-full bg-(--ap-rose) align-middle" /> : null}
                </span>
                <span className="shrink-0 text-[12.5px] text-(--ap-muted)">{n.action}</span>
                <ChevronRight className="size-4 shrink-0 text-(--ap-faint)" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Flat>
  );
}

/* ---------- the 7-number strip + summary line ---------- */

function Strip({ data, cov }: { data: OpsHomeData | null; cov: HrCoverage | null }) {
  const att = data?.attendance;
  const scheduled = att ? att.present + att.late + att.absent + att.onLeave : 0;
  const onShift = att ? att.present + att.late : 0;
  const pay = data?.payroll;
  const placed = cov ? cov.clients.reduce((n, c) => n + c.staff, 0) : null;
  const na = data ? "Not available" : "Loading";
  const cells: { label: string; value: string; note: string; href: string; tone?: "ok" | "rose" }[] = [
    { label: "Clients", value: cov ? String(cov.clients.length) : DASH, note: cov ? plural(cov.clients.reduce((n, c) => n + c.outlets.length, 0), "outlet") : cov === null ? "Loading" : "Not available", href: "/admin/clients" },
    { label: "Staff placed", value: placed === null ? DASH : String(placed), note: data?.staffUnplaced != null ? `${data.staffUnplaced} not yet placed` : "Current records", href: "/admin/staff/directory" },
    { label: "On shift now", value: att ? String(onShift) : DASH, note: att && scheduled ? `${Math.round((onShift / scheduled) * 100)}% attendance` : na, href: ATTENDANCE_HREF },
    { label: "Open jobs", value: data?.openJobs != null ? String(data.openJobs) : DASH, note: data?.applicants != null ? plural(data.applicants, "applicant") : na, href: "/admin/jobs?tab=open" },
    { label: "Payroll due", value: pay ? shortNaira(pay.due) : DASH, note: "this month", href: PAYROLL_HREF },
    { label: "Paid", value: pay ? shortNaira(pay.paid) : DASH, note: pay && pay.due ? `${Math.round((pay.paid / pay.due) * 100)}% collected` : "this month", href: PAYROLL_HREF, tone: "ok" },
    { label: "Overdue", value: pay ? shortNaira(pay.overdue) : DASH, note: pay ? plural(pay.overdueClients, "client") : na, href: PAYROLL_HREF, tone: pay && pay.overdue > 0 ? "rose" : undefined },
  ];
  return (
    <section aria-label="All clients in numbers" className={`${FLAT_BOX} grid min-w-0 grid-cols-2 overflow-hidden min-[640px]:grid-cols-4 min-[1240px]:grid-cols-7 min-[768px]:p-0`}>
      {cells.map((c) => (
        <Link key={c.label} href={c.href} className="flex min-h-[92px] min-w-0 flex-col justify-center gap-0.5 border-r border-b border-(--ap-line-2) px-4 py-3 hover:bg-(--ap-tint-soft)">
          <span className="text-[12px] leading-tight text-(--ap-muted)">{c.label}</span>
          <b className={`text-[22px] leading-tight font-semibold tabular-nums ${c.tone === "ok" && c.value !== DASH ? "text-(--ap-ok)" : c.tone === "rose" ? "text-(--ap-rose)" : "text-(--ap-ink)"}`}>{c.value}</b>
          <span className="truncate text-[11.5px] text-(--ap-muted)">{c.note}</span>
        </Link>
      ))}
    </section>
  );
}

function SummaryLine({ data, cov }: { data: OpsHomeData | null; cov: HrCoverage | null }) {
  const waiting = cov ? cov.clients.filter((c) => c.openRequests > 0).length : null;
  const late = cov ? cov.clients.reduce((n, c) => n + c.lateRequests, 0) : 0;
  const comp = data?.compliance;
  return (
    <p className="-mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 px-1 text-[13.5px] text-(--ap-ink-2)">
      {waiting !== null ? (
        <Link href={LATE_HREF} className="hover:underline">
          <b className="text-(--ap-ink)">{waiting}</b> {waiting === 1 ? "client" : "clients"} waiting on HR replies
          {late > 0 ? <span className="text-[12.5px] text-(--ap-rose)"> · {late} over 4 hours</span> : null}
        </Link>
      ) : null}
      {comp && comp.total > 0 ? (
        <Link href="/admin/staff/documents" className="hover:underline">
          <b className="text-(--ap-ink)">{Math.round((comp.verified / comp.total) * 100)}%</b> documents verified
        </Link>
      ) : null}
      <Link href="/admin/reports" className="ml-auto text-[12.5px] font-bold text-(--ap-violet)">All numbers</Link>
    </p>
  );
}

/* ---------- HR coverage (Ops) ---------- */

function CoverageCard({ cov, status, onOpen, className = "" }: { cov: HrCoverage | null; status: string; onOpen: (c: CoverageClient, assign: boolean) => void; className?: string }) {
  // Clients with no HR first, then by name.
  const rows = cov ? [...cov.clients].sort((a, b) => Number(!!a.inCharge) - Number(!!b.inCharge) || a.name.localeCompare(b.name)).slice(0, 5) : [];
  return (
    <Flat title="HR coverage" href={COVERAGE_HREF} hrefLabel="Manage" className={className}>
      {!cov ? (
        <FlatEmpty title={status === "loading" ? "Loading" : "HR coverage is unavailable"} description={status === "loading" ? "Please wait." : "Open HR coverage to try again."} />
      ) : rows.length === 0 ? (
        <FlatEmpty title="No clients yet" description="Clients and their HR officer appear here." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] table-fixed border-collapse text-[13.5px]">
            <thead>
              <tr className="text-left text-[11px] tracking-[.06em] text-(--ap-muted) uppercase">
                <th className="w-[34%] border-b border-(--ap-line) py-2 font-bold">Client</th>
                <th className="w-[10%] border-b border-(--ap-line) py-2 text-center font-bold">Outlets</th>
                <th className="w-[26%] border-b border-(--ap-line) py-2 pl-3 font-bold">HR in charge</th>
                <th className="w-[14%] border-b border-(--ap-line) py-2 font-bold">Requests</th>
                <th className="w-[16%] border-b border-(--ap-line) py-2" aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.clientId} onClick={() => onOpen(c, false)} className="cursor-pointer hover:bg-(--ap-tint-soft)">
                  <td className="border-b border-(--ap-line-2) py-2.5">
                    <span className="flex min-w-0 items-center gap-2">
                      <AdminAvatar name={c.name} size={30} />
                      <b className="truncate font-semibold">{c.name}</b>
                    </span>
                  </td>
                  <td className="border-b border-(--ap-line-2) py-2.5 text-center tabular-nums">{c.outlets.length}</td>
                  <td className="border-b border-(--ap-line-2) py-2.5 pl-3">
                    {c.inCharge ? (
                      <span className="flex min-w-0 items-center gap-2">
                        <AdminAvatar name={c.inCharge.name} personId={c.inCharge.personId} size={30} />
                        <span className="truncate">{c.inCharge.name}</span>
                      </span>
                    ) : (
                      <StatusChip tone="warn">Not assigned</StatusChip>
                    )}
                  </td>
                  <td className="border-b border-(--ap-line-2) py-2.5">{requestsChip(c)}</td>
                  <td className="border-b border-(--ap-line-2) py-2.5 text-right">
                    {cov.canAssign ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpen(c, true);
                        }}
                        className={`ap-btn h-8 min-w-[86px] rounded-full px-3 text-[12.5px] ${c.inCharge ? "ap-btn-o" : "ap-btn-p text-white!"}`}
                      >
                        {c.inCharge ? "Change" : "Assign HR"}
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Flat>
  );
}

/* ---------- requires your attention ---------- */

function Attention({ data, cov, className = "" }: { data: OpsHomeData | null; cov: HrCoverage | null; className?: string }) {
  type Item = { key: string; tone: "rose" | "warn" | "mute"; title: string; sub: string; href: string };
  const items: Item[] = [];
  const approvals = data?.approvals ?? [];
  if (approvals.length) {
    const sel = approvals.filter((a) => a.kind === "selection").length;
    const off = approvals.length - sel;
    items.push({ key: "ap", tone: "rose", title: `${plural(approvals.length, "approval")} waiting for you`, sub: [off ? plural(off, "offer") : "", sel ? plural(sel, "selection") : ""].filter(Boolean).join(" · "), href: approvalsListHref({ tab: "waiting" }) });
  }
  const noHr = cov?.clients.filter((c) => !c.inCharge) ?? [];
  if (noHr.length) items.push({ key: "hr", tone: "rose", title: `${noHr.map((c) => c.name).slice(0, 2).join(" and ")}${noHr.length > 2 ? ` and ${noHr.length - 2} more` : ""} ${noHr.length === 1 ? "has" : "have"} no HR`, sub: "Their requests go unanswered", href: NO_HR_HREF });
  for (const p of (data?.payroll?.reportedPeriods ?? []).slice(0, 2)) items.push({ key: `rp-${p.id}`, tone: "warn", title: `${p.clientName} says it paid ${formatNaira(p.total)}`, sub: "Confirm the payment arrived", href: `${PAYROLL_HREF}?open=${encodeURIComponent(p.id)}` });
  const att = data?.attendance;
  if (att && att.incomplete) items.push({ key: "sh", tone: "warn", title: `${plural(att.incomplete, "shift")} ${att.incomplete === 1 ? "has" : "have"} no check-out`, sub: att.incompleteClients.slice(0, 3).join(" · "), href: ATTENDANCE_HREF });
  for (const c of (cov?.clients ?? []).filter((x) => x.lateRequests > 0).slice(0, 2)) items.push({ key: `lr-${c.clientId}`, tone: "mute", title: `${c.inCharge ? c.inCharge.name.split(/\s+/)[0] : c.name} has ${plural(c.lateRequests, "request")} over 4 hours`, sub: c.name, href: LATE_HREF });
  const dot = { rose: "bg-(--ap-rose)", warn: "bg-(--ap-warn)", mute: "bg-(--ap-muted)" };
  return (
    <Flat title="Requires your attention" className={className}>
      {items.length === 0 ? (
        <FlatEmpty title={data ? "Nothing needs attention" : "Loading"} description={data ? "Items that need your action show here." : "Please wait."} />
      ) : (
        <ul className="m-0 list-none p-0">
          {items.slice(0, 6).map((it, i) => (
            <li key={it.key} className={rowLine(i)}>
              <Link href={it.href} className="flex min-h-12 items-start gap-2.5 py-2">
                <span aria-hidden="true" className={`mt-1.5 size-[7px] shrink-0 rounded-full ${dot[it.tone]}`} />
                <span className="min-w-0 flex-1 text-[13.5px] leading-snug text-(--ap-ink)">
                  {it.title}
                  {it.sub ? <span className="block text-[12px] text-(--ap-muted)">{it.sub}</span> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Flat>
  );
}

/* ---------- donuts (Client charts) ---------- */

function DonutCard({ title, href, hrefLabel, segments, center, centerLabel, aria, empty }: { title: string; href: string; hrefLabel: string; segments: DonutSegment[] | null; center: string; centerLabel: string; aria: string; empty: [string, string] }) {
  const [active, setActive] = useState<string | null>(null);
  const total = segments?.reduce((n, s) => n + s.value, 0) ?? 0;
  return (
    <Flat title={title} href={href} hrefLabel={hrefLabel}>
      {!segments || total === 0 ? (
        <FlatEmpty title={empty[0]} description={empty[1]} />
      ) : (
        <div className="flex flex-col items-center gap-3">
          <DonutChart segments={segments} size={150} thickness={16} centerValue={center} centerLabel={centerLabel} ariaLabel={aria} activeKey={active} onActiveChange={setActive} />
          <ChartLegend className="w-full" ariaLabel={title} activeKey={active} onHover={setActive} items={segments.map((s) => ({ key: s.key, label: s.label, value: s.value, color: s.color, href: s.href }))} />
        </div>
      )}
    </Flat>
  );
}

function AttendanceDonut({ data }: { data: OpsHomeData | null }) {
  const a = data?.attendance;
  const total = a ? a.present + a.late + a.absent + a.onLeave : 0;
  const segments: DonutSegment[] | null = a
    ? [
        { key: "present", label: "Present", value: a.present, color: "var(--ap-ok)", href: ATTENDANCE_HREF },
        { key: "late", label: "Late", value: a.late, color: "var(--ap-warn)", href: ATTENDANCE_HREF },
        { key: "absent", label: "Absent", value: a.absent, color: "var(--ap-rose)", href: ATTENDANCE_HREF },
        { key: "on-leave", label: "On leave", value: a.onLeave, color: "var(--admin-accent)", href: ATTENDANCE_HREF },
      ]
    : null;
  const pct = total && a ? `${Math.round(((a.present + a.late) / total) * 100)}%` : DASH;
  return (
    <DonutCard
      title="Attendance today"
      href={ATTENDANCE_HREF}
      hrefLabel="View details"
      segments={segments}
      center={pct}
      centerLabel="Present"
      aria={a ? `${a.present + a.late} of ${total} scheduled staff present today` : "Attendance today"}
      empty={data ? ["No shifts today", "Today's attendance shows here once shifts are scheduled."] : ["Loading", "Please wait."]}
    />
  );
}

const CLIENT_COLORS = ["var(--admin-chart-1)", "var(--admin-chart-2)", "var(--admin-chart-3)", "var(--admin-chart-4)", "var(--ap-gold)"];
function StaffByClient({ cov }: { cov: HrCoverage | null }) {
  const sorted = cov ? [...cov.clients].filter((c) => c.staff > 0).sort((a, b) => b.staff - a.staff) : [];
  const top = sorted.slice(0, 4);
  const rest = sorted.slice(4).reduce((n, c) => n + c.staff, 0);
  const segments: DonutSegment[] | null = cov
    ? [
        ...top.map((c, i) => ({ key: c.clientId, label: c.name, value: c.staff, color: CLIENT_COLORS[i], href: `/admin/staff/directory?client=${encodeURIComponent(c.clientId)}` })),
        ...(rest ? [{ key: "others", label: "Others", value: rest, color: CLIENT_COLORS[4], href: "/admin/staff/directory" }] : []),
      ]
    : null;
  const total = sorted.reduce((n, c) => n + c.staff, 0);
  return (
    <DonutCard
      title="Staff by client"
      href="/admin/staff/directory"
      hrefLabel="View all"
      segments={segments}
      center={String(total)}
      centerLabel="Placed staff"
      aria={`${total} placed staff across ${plural(sorted.length, "client")}`}
      empty={cov ? ["No placed staff yet", "Staff placed with clients show here."] : ["Loading", "Please wait."]}
    />
  );
}

/* ---------- payroll this month (Client payroll card) ---------- */

function PayrollCard({ data, className = "" }: { data: OpsHomeData | null; className?: string }) {
  const p = data?.payroll;
  const pct = p && p.due ? Math.min(100, Math.round((p.paid / p.due) * 100)) : 0;
  const row = (label: string, value: number, tone?: string) => (
    <div className="flex items-center justify-between border-t border-(--ap-line-2) py-2 text-[13.5px]">
      <span className="text-(--ap-ink-2)">{label}</span>
      <b className={`font-semibold tabular-nums ${tone ?? "text-(--ap-ink)"}`}>{formatNaira(value)}</b>
    </div>
  );
  return (
    <Flat title="Payroll this month" href={PAYROLL_HREF} hrefLabel="Payroll" className={className}>
      {!p ? (
        <FlatEmpty title={data ? "Payroll is unavailable" : "Loading"} description={data ? "Open Payroll to see every pay period." : "Please wait."} />
      ) : (
        <>
          <p className="ap-serif mb-2 text-[22px] leading-tight text-(--ap-ink)">{p.label}</p>
          {row("Due", p.due)}
          {row("Paid", p.paid, "text-(--ap-ok)")}
          {row("Overdue", p.overdue, p.overdue > 0 ? "text-(--ap-rose)" : undefined)}
          {row("Reported, to confirm", p.reported)}
          <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-(--admin-track)" aria-hidden="true">
            <span className="block h-full rounded-full bg-(--ap-violet)" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1.5 text-[12.5px] text-(--ap-muted)">
            {pct}% collected{p.stillDue ? ` · ${plural(p.stillDue, "period")} still due` : ""}
          </p>
        </>
      )}
    </Flat>
  );
}

/* ---------- documents & compliance (Client compliance tiles) ---------- */

function ComplianceCard({ data, className = "" }: { data: OpsHomeData | null; className?: string }) {
  const c = data?.compliance;
  const pct = c && c.total ? Math.round((c.verified / c.total) * 100) : null;
  const need = c ? c.review + c.missing + c.expired : 0;
  const tile = (label: string, value: number, href: string, tone?: string) => (
    <Link href={href} className="flex items-center justify-between rounded-[10px] border border-(--ap-line) px-3 py-2.5 text-[13px] hover:bg-(--ap-tint-soft)">
      <span className="text-(--ap-ink-2)">{label}</span>
      <b className={`tabular-nums ${tone ?? "text-(--ap-violet)"}`}>{value}</b>
    </Link>
  );
  return (
    <Flat title="Documents & compliance" href="/admin/staff/documents" hrefLabel="View details" className={className}>
      {!c ? (
        <FlatEmpty title={data ? "Documents are unavailable" : "Loading"} description={data ? "Open Documents to review staff files." : "Please wait."} />
      ) : (
        <>
          <p className="m-0 flex items-baseline gap-2">
            <b className="text-[26px] font-extrabold text-(--ap-ok) tabular-nums">{pct === null ? DASH : `${pct}%`}</b>
            <span className="text-[14px] font-semibold text-(--ap-ink)">{need ? `${plural(need, "document")} need attention` : "Nothing needs attention"}</span>
          </p>
          <div className="mt-2.5 grid grid-cols-2 gap-2.5">
            {tile("Verified", c.verified, "/admin/staff/documents")}
            {tile("To review", c.review, "/admin/staff/documents", "text-(--ap-warn)")}
            {tile("Missing", c.missing, "/admin/staff/documents", "text-(--ap-rose)")}
            {tile("Expired", c.expired, "/admin/staff/documents")}
          </div>
          {c.worst.length ? <p className="mt-2.5 text-[12.5px] text-(--ap-muted)">Worst first: {c.worst.map((w) => `${w.name} ${w.pct}%`).join(" · ")}</p> : null}
        </>
      )}
    </Flat>
  );
}

/* ---------- recent activity + HR team today ---------- */

const ACTION_TEXT: Record<string, string> = { approved: "approved", "sent-back": "sent back", rejected: "rejected", invited: "invited", assigned: "assigned", published: "published", verified: "verified", revealed: "revealed", viewed: "viewed" };
function ActivityCard({ data, className = "" }: { data: OpsHomeData | null; className?: string }) {
  const rows = data?.activity ?? null;
  return (
    <Flat title="Recent activity" href="/admin/ops/activity" className={className}>
      {!rows || rows.length === 0 ? (
        <FlatEmpty title={data ? "No recent activity" : "Loading"} description={data ? "Decisions, invitations and assignments show here as they happen." : "Please wait."} />
      ) : (
        <ul className="m-0 list-none p-0">
          {rows.map((e, i) => {
            const inner = (
              <>
                <AdminAvatar name={e.actorName} personId={e.actorId} size={30} />
                <span className="min-w-0 flex-1 text-[13.5px] text-(--ap-ink)">
                  <b className="font-semibold">{e.actorName.split(/\s+/)[0]}</b> {ACTION_TEXT[e.action] ?? e.action} <b className="font-semibold">{e.entityLabel}</b>
                </span>
                <RelativeTime iso={e.at} className="shrink-0 text-[12px] text-(--ap-muted)" />
              </>
            );
            return (
              <li key={e.id} className={rowLine(i)}>
                {e.entityHref ? <Link href={e.entityHref} className="flex min-h-12 items-center gap-2.5 py-1.5">{inner}</Link> : <div className="flex min-h-12 items-center gap-2.5 py-1.5">{inner}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </Flat>
  );
}

function HrTeamToday({ cov, className = "" }: { cov: HrCoverage | null; className?: string }) {
  const team = (cov?.officers ?? []).map((o) => {
    const covered = cov!.clients.filter((c) => c.officers.some((x) => x.personId === o.personId));
    const lead = cov!.clients.filter((c) => c.inCharge?.personId === o.personId);
    return { ...o, open: lead.reduce((n, c) => n + c.openRequests, 0), late: lead.reduce((n, c) => n + c.lateRequests, 0), covered: covered.length };
  });
  return (
    <Flat title="HR team today" href={COVERAGE_HREF} hrefLabel="HR coverage" className={className}>
      {team.length === 0 ? (
        <FlatEmpty title={cov ? "No HR Officers yet" : "Loading"} description={cov ? "Invite HR Officers in Team & Access, then assign them clients." : "Please wait."} />
      ) : (
        <ul className="m-0 list-none p-0">
          {team.map((o, i) => (
            <li key={o.personId} className={rowLine(i)}>
              <Link href={COVERAGE_HREF} className="flex min-h-12 items-center gap-2.5 py-1.5">
                <AdminAvatar name={o.name} size={30} />
                <span className="min-w-0 flex-1 leading-tight">
                  <b className="block truncate text-[13.5px] font-semibold text-(--ap-ink)">{o.name}</b>
                  <span className="text-[12px] text-(--ap-muted)">
                    {plural(o.covered, "client")} · {o.open} open{o.late ? ` · ${o.late} waiting 4h+` : ""}
                  </span>
                </span>
                {o.late ? <StatusChip tone="bad">{`${o.late} waiting 4h+`}</StatusChip> : <StatusChip tone="ok">Up to date</StatusChip>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Flat>
  );
}
