"use client";

/**
 * Admin Payroll (/admin/clients/payroll), the approved preview board "payroll-preview.html" section 1:
 * title + "New pay period", the Jobs-style search bar (client | search | Find), "Quick:" status chips with counts, four
 * stat cards, then the table. Every row opens Payroll details; each row has ONE quick action for its status.
 * Live: docs/contracts/payroll.sql via /api/admin/payroll/*. The local prototype shows the same screen over the
 * in-memory sample periods in lib/admin/payroll/mock.ts (chosen inside lib/admin/payroll/live.ts; never on live).
 */
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { ChevronRight, Plus, Search } from "@/components/applicant/icons";
import { BoardHeading } from "@/components/admin/BoardHeading";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { EmptyState, PageHeading } from "@/components/applicant/primitives";
import { SelectMenu } from "@/components/applicant/SelectMenu";
import { ClientAvatar } from "@/components/client/ClientAvatar";
import { Store, Wallet } from "@/components/client/icons";
import { ErrorPanel } from "@/components/staff/ErrorPanel";
import { RestrictedPanel } from "@/components/admin/interviews/ui";
import { ActiveChips, EMPTY_CARD, TH, NoResults, useBatch, type ActiveChip } from "@/components/admin/listKit";
import { rowOpenClick } from "@/components/admin/RowClick";
import { ShowMore } from "@/components/admin/ShowMore";
import { toast } from "@/components/ui/toast";
import { listPayroll, remindPayroll, setPayrollStatus, usePayrollLoad } from "@/lib/admin/payroll/live";
import { bucketOf, formatNaira, sumKobo, type PayrollBucket, type PayrollList as PayrollListData, type PayrollPeriod } from "@/lib/admin/payroll/types";
import { explainCaught } from "@/lib/shared/error-messages";
import { BUCKET_LABEL, lagosToday, PayrollChip, shortDay, subLine } from "./parts";
import { PaymentAccountCard } from "./PaymentAccount";
import { payrollDetailHref } from "./PayrollDetail";
import { PayrollDetailsSheet, PayrollEditSheet } from "./PayrollSheets";
import { ExportButtons } from "./PayrollSheet";
import { ADMIN_ROLE_CLASS } from "@/components/admin/nav";
import { ALL_RANGE, DateRangeSelector, type RangeValue } from "@/components/client/charts/DateRangeSelector";
import { downloadListCsv, printListPdf } from "@/lib/admin/payroll/export";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { PhonePayrollList } from "./PhonePayroll";
import { PaSkeleton } from "@/components/admin/phone/PaSkeleton";

const RANGE_PRESETS = [
  { key: "today" as const, label: "Today" },
  { key: "7d" as const, label: "Week" },
  { key: "30d" as const, label: "Month" },
];

type Quick = "all" | PayrollBucket;
const QUICK: Quick[] = ["all", "due", "overdue", "reported", "paid", "draft", "cancelled"];
const QUICK_LABEL: Record<Quick, string> = { all: "All", ...BUCKET_LABEL };
const ANY = "__any";
/** The Lagos month ("YYYY-MM") a period was confirmed paid in. */
const paidMonth = (p: PayrollPeriod) => (p.paidAt ? new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit" }).format(new Date(p.paidAt)).slice(0, 7) : "");

export function PayrollList() {
  return <LivePayroll />;
}

function NewButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="ad-jobs-new">
      New pay period
      <span className="ad-jobs-new-i" aria-hidden="true">
        <Plus className="size-5" />
      </span>
    </button>
  );
}

function LivePayroll() {
  const live = usePayrollLoad(listPayroll, "payroll-list");
  const phone = useIsPhone();
  const [shown, setShown] = useState<PayrollListData | null>(null);
  if (live.data && live.data !== shown) setShown(live.data);
  // Results of this session's writes, kept until a fresh list carries the same or a newer revision.
  const [patched, setPatched] = useState<Record<string, PayrollPeriod>>({});
  // Drafts deleted in this session (gone from the server; hidden until the next list no longer has them).
  const [removed, setRemoved] = useState<string[]>([]);
  const base = live.data ?? shown;

  const params = useSearchParams();
  const [openId, setOpenId] = useState<string | null>(() => params.get("open"));
  const [editing, setEditing] = useState<PayrollPeriod | "new" | null>(null);
  const [quick, setQuick] = useState<Quick>("all");
  // Date filter like Attendance (Today / Week / Month / Custom) plus All. A pay period matches when its dates overlap the range.
  const [range, setRange] = useState<RangeValue>(ALL_RANGE);
  const [clientFilter, setClientFilter] = useState(ANY);
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const batch = useBatch([quick, clientFilter, search, range.from, range.to].join("|"));

  const onSearch = (v: string) => {
    setSearchText(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSearch(v.trim()), 250);
  };
  const onFind = (e: React.FormEvent) => {
    e.preventDefault();
    if (timer.current) clearTimeout(timer.current);
    setSearch(searchText.trim());
  };
  const clearAll = () => {
    setSearchText("");
    setSearch("");
    setQuick("all");
    setClientFilter(ANY);
    setRange(ALL_RANGE);
  };

  if (live.status === "restricted" && !base) return <RestrictedPanel title="Payroll" what="Payroll" />;
  if (live.status === "error" && !base) {
    return (
      <div className="ad-jobs">
        <PageHeading title="Payroll" />
        <ErrorPanel title="We could not load payroll" retry={live.retry} />
      </div>
    );
  }
  if (!base) return phone ? <PaSkeleton label="Loading payroll" /> : <PayrollSkeleton />;

  const merged = base.items.map((p) => {
    const q = patched[p.id];
    return q && q.revision >= p.revision ? q : p;
  });
  const items = [...merged, ...Object.values(patched).filter((q) => !base.items.some((p) => p.id === q.id))].filter((p) => !removed.includes(p.id)).sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  const remember = (p: PayrollPeriod) => setPatched((m) => ({ ...m, [p.id]: p }));
  const { canManage, canRemind } = base;
  const open = items.find((p) => p.id === openId) ?? null;

  const month = lagosToday().slice(0, 7);
  const of = (b: PayrollBucket) => items.filter((p) => bucketOf(p) === b);
  const stats = [
    { label: "Due this month", list: of("due").filter((p) => p.dueDate.startsWith(month)), tone: "" },
    { label: "Overdue", list: of("overdue"), tone: "text-(--ap-rose)" },
    { label: "Reported, to confirm", list: of("reported"), tone: "" },
    { label: "Paid this month", list: of("paid").filter((p) => paidMonth(p) === month), tone: "text-(--ap-ok)" },
  ];
  const counts = Object.fromEntries(QUICK.map((q) => [q, q === "all" ? items.length : of(q).length])) as Record<Quick, number>;

  const clients = [...new Map(items.map((p) => [p.clientId, p.clientName])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const needle = search.toLowerCase();
  const rows = items.filter(
    (p) =>
      (quick === "all" || bucketOf(p) === quick) &&
      (clientFilter === ANY || p.clientId === clientFilter) &&
      p.periodStart <= range.to &&
      p.periodEnd >= range.from &&
      (!needle || [p.clientName, p.outletName ?? "", p.label, p.reference].some((t) => t.toLowerCase().includes(needle))),
  );
  const clientName = clients.find(([id]) => id === clientFilter)?.[1];
  const chips: ActiveChip[] = clientName ? [{ key: "client", label: "Client", text: clientName, onRemove: () => setClientFilter(ANY) }] : [];
  const narrowing = quick !== "all" || clientFilter !== ANY || !!search || range.preset !== "all";
  /** What the export covers, in words (goes at the top of the file). */
  const exportText = [
    range.preset === "all" ? "All dates" : `${range.from} to ${range.to}`,
    clientName ?? "All clients",
    quick !== "all" ? QUICK_LABEL[quick] : "All statuses",
    search ? `matching "${search}"` : "",
  ].filter(Boolean).join(" · ");

  async function quickAction(p: PayrollPeriod) {
    const b = bucketOf(p);
    if (b === "draft") {
      const ok = await confirmAction({
        tone: "neutral",
        title: `Send ${formatNaira(p.total)} to ${p.clientName}?`,
        description: `${p.label}, due ${shortDay(p.dueDate)}.`,
        points: ["The client sees the amount, the due date and the full breakdown.", "Reminders go out automatically before and after the due date."],
        confirmLabel: "Send to client",
      });
      if (!ok) return;
    }
    if (b === "reported") {
      const ok = await confirmAction({ tone: "neutral", title: `Confirm ${formatNaira(p.total)} as paid?`, description: `${p.clientName} · ${p.label}.`, points: ["The client sees it as paid.", "Your name and the time go in the history."], confirmLabel: "Confirm paid" });
      if (!ok) return;
    }
    setBusyId(p.id);
    try {
      if (b === "draft") {
        remember(await setPayrollStatus(p, "due"));
        toast.add({ title: "Sent to the client", description: `${p.clientName} · ${p.label}`, type: "success" });
      } else if (b === "reported") {
        remember(await setPayrollStatus(p, "paid"));
        toast.add({ title: "Payment confirmed", description: `${p.clientName} · ${p.label}`, type: "success" });
      } else {
        remember(await remindPayroll(p.id));
        toast.add({ title: "Reminder sent", description: `${p.clientName} sees it in their app.`, type: "success" });
      }
    } catch (e) {
      toast.add({ title: "That didn't go through", description: explainCaught(e, "Please try again."), type: "error" });
    } finally {
      setBusyId(null);
    }
  }

  const actionLabel = (p: PayrollPeriod): string | null => {
    const b = bucketOf(p);
    if ((b === "due" || b === "overdue") && canRemind) return "Send reminder";
    if (b === "reported" && canManage) return "Confirm paid";
    if (b === "draft" && canManage) return "Send to client";
    return null;
  };

  const editSheet = editing ? (
    <PayrollEditSheet
      period={editing === "new" ? null : editing}
      onClose={() => setEditing(null)}
      onSaved={(p) => {
        remember(p);
        setEditing(null);
        setOpenId(p.id);
        live.retry();
      }}
    />
  ) : null;
  // Stage 3 phone (sheet PA_Payroll): status pills, rows that open the pay period page, Payment account row. New pay
  // period and the account open as their own pages (?view=). Desktop below is untouched.
  if (phone) {
    return (
      <>
        <PhonePayrollList items={items} canManage={canManage} onSaved={(p) => { remember(p); live.retry(); }} />
      </>
    );
  }

  const newButton = canManage ? <NewButton onClick={() => setEditing("new")} /> : undefined;
  const refreshing = live.status === "loading";
  // Desktop board (DK_XPayroll): "Payment account" jumps to the account card at the bottom of the page.
  const accountButton = (
    <button type="button" onClick={() => document.getElementById("account")?.scrollIntoView({ behavior: "smooth", block: "center" })} className="ad-bbtn">
      <Wallet className="size-4" aria-hidden="true" /> Payment account
    </button>
  );

  return (
    <div className="ad-jobs">
      <BoardHeading title="Payroll" lead="What clients owe and what has been paid." phoneRight={newButton} right={<>{items.length > 0 ? <ExportButtons disabled={rows.length === 0} onCsv={() => downloadListCsv(rows, exportText)} onPdf={() => printListPdf(rows, exportText)} /> : null}{accountButton}{newButton}</>} />

      {items.length === 0 ? (
        <>
        <PaymentAccountCard />
        <div className={`${EMPTY_CARD} mt-5`}>
          <EmptyState icon={Wallet} title="No pay periods yet" description={canManage ? "Create a pay period for a client: their staff fill in from the placements, you add the pay and the Beeliv fee, then send it." : "Pay periods for the clients you look after show here once Beeliv creates them."} action={newButton} />
        </div>
        </>
      ) : (
        <section aria-label="Payroll" data-search-scope className="ad-pay min-w-0 min-[768px]:flex min-[768px]:flex-col">
          {/* Dates get their own line above the search / status / client bar (one control per line, nothing squeezed). */}
          <div className="mb-3 flex">
            <DateRangeSelector value={range} onChange={setRange} presets={RANGE_PRESETS} allLabel="All" customShowsDates themeClass={`admin-theme ${ADMIN_ROLE_CLASS}`} ariaLabel="Pay period dates" />
          </div>
          <div className="ad-pay-bar">
          <form role="search" aria-label="Find pay periods" onSubmit={onFind} className="ad-jobs-sbar">
            <div className="ad-jobs-loc">
              <SelectMenu
                variant="bare"
                label="Client"
                icon={<Store className="size-[18px] shrink-0 text-(--ap-violet)" aria-hidden="true" />}
                value={clientFilter}
                options={[{ value: ANY, label: "All clients" }, ...clients.map(([id, name]) => ({ value: id, label: name }))]}
                onChange={setClientFilter}
                className="font-medium text-(--ap-ink-2)!"
              />
            </div>
            <label className="ad-jobs-q">
              <Search className="size-[18px] shrink-0 text-(--ap-violet)" aria-hidden="true" />
              <span className="sr-only">Search pay periods</span>
              <input type="search" value={searchText} onChange={(e) => onSearch(e.target.value)} placeholder="Search client, outlet or period" autoComplete="off" />
            </label>
            <div className="ad-jobs-actions">
              <button type="submit" className="ad-jobs-find">
                Find
              </button>
            </div>
          </form>

          <div role="group" aria-label="Pay periods by status" className="ad-jobs-quick pill-row">
            <small>Quick:</small>
            {QUICK.map((q) => (
              <button key={q} type="button" aria-pressed={quick === q} onClick={() => setQuick(q)} className="ad-jobs-qc">
                {QUICK_LABEL[q]}
                <b>{counts[q]}</b>
              </button>
            ))}
          </div>
          </div>
          <ActiveChips chips={chips} onClearAll={clearAll} className="mt-3" />

          {/* Desktop: the payment account card moves to the end of the page (the header button jumps to it). */}
          <div className="min-[768px]:order-last">
            <PaymentAccountCard />
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 min-[768px]:order-[-1] min-[768px]:mt-0 min-[768px]:mb-6 min-[900px]:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="ap-card ad-bstat min-w-0 rounded-2xl p-4">
                <span className="block text-[13px] leading-tight font-semibold text-(--ap-muted)">{s.label}</span>
                <b className={`mt-1.5 block text-[24px] leading-none font-bold tracking-tight tabular-nums ${s.tone || "text-(--ap-ink)"}`}>{formatNaira(sumKobo(s.list.map((p) => p.total)))}</b>
                <span className="mt-1 block text-[12px] text-(--ap-faint)">
                  {s.list.length} {s.list.length === 1 ? "period" : "periods"}
                </span>
              </div>
            ))}
          </div>

          <div className={`@container mt-5 transition-opacity ${refreshing ? "bv-refreshing" : ""}`} aria-busy={refreshing}>
            {rows.length === 0 ? (
              narrowing ? (
                <NoResults
                  noun="pay periods"
                  filters={[]}
                  search={search}
                  onClearSearch={() => {
                    setSearchText("");
                    setSearch("");
                  }}
                  tab={quick !== "all" ? { label: "Status", text: QUICK_LABEL[quick], onRemove: () => setQuick("all") } : clientName ? { label: "Client", text: clientName, onRemove: () => setClientFilter(ANY) } : null}
                  onClear={clearAll}
                />
              ) : null
            ) : (
              <PayrollTable rows={rows.slice(0, batch.limit)} onOpen={setOpenId} actionLabel={actionLabel} onAction={quickAction} busyId={busyId} />
            )}
          </div>
          <ShowMore shown={Math.min(batch.limit, rows.length)} total={rows.length} onMore={batch.more} onClear={narrowing ? clearAll : null} />
        </section>
      )}

      {open && !editing ? (
        <PayrollDetailsSheet
          p={open}
          canManage={canManage}
          canRemind={canRemind}
          fullHref={payrollDetailHref(open.id)}
          onClose={() => setOpenId(null)}
          onEdit={() => setEditing(open)}
          onChanged={remember}
          onRemoved={(id) => {
            setRemoved((r) => [...r, id]);
            setOpenId(null);
          }}
        />
      ) : null}
      {editSheet}
    </div>
  );
}

const COLS = "min-[768px]:grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,1.1fr)_minmax(0,.7fr)_minmax(0,1.6fr)_176px]";

function PayrollTable({ rows, onOpen, actionLabel, onAction, busyId }: { rows: PayrollPeriod[]; onOpen: (id: string) => void; actionLabel: (p: PayrollPeriod) => string | null; onAction: (p: PayrollPeriod) => void; busyId: string | null }) {
  return (
    <div role="table" aria-label="Pay periods" className="rounded-xl border border-(--ap-line) bg-(--ap-surface) min-[768px]:overflow-clip min-[768px]:rounded-[20px]">
      <div role="row" className={`hidden ${COLS} items-end gap-x-4 rounded-t-xl border-b border-(--ap-line-2) px-4 py-3 min-[768px]:grid min-[768px]:bg-(--ap-tint-soft) min-[768px]:px-5`}>
        <span role="columnheader" className={TH}>Client</span>
        <span role="columnheader" className={TH}>Period</span>
        <span role="columnheader" className={TH}>Amount</span>
        <span role="columnheader" className={TH}>Due</span>
        <span role="columnheader" className={TH}>Status</span>
        <span role="columnheader" className="sr-only">Action</span>
      </div>
      {rows.map((p) => {
        const label = actionLabel(p);
        const sub = subLine(p);
        return (
          <div key={p.id} role="row" onClick={rowOpenClick(() => onOpen(p.id))} className={`ad-clickrow grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-t border-(--ap-line-2) px-4 py-3 first:border-t-0 hover:bg-(--ap-tint-soft) min-[768px]:min-h-[68px] min-[768px]:px-5 ${COLS}`}>
            <div role="cell" className="flex min-w-0 items-center gap-3">
              <ClientAvatar name={p.clientName} size={36} />
              <div className="min-w-0 leading-tight">
                <button type="button" onClick={() => onOpen(p.id)} aria-label={`Open ${p.clientName}, ${p.label}`} className="block max-w-full truncate rounded text-left text-[15px] font-bold text-(--ap-ink) hover:text-(--ap-violet) focus-visible:outline-2 focus-visible:outline-(--ap-violet)">
                  {p.clientName}
                </button>
                <span className="mt-0.5 block truncate text-[13px] text-(--ap-muted)">
                  {p.outletName ? `${p.outletName} · ` : ""}
                  {p.staffCount} staff
                </span>
              </div>
            </div>
            <div role="cell" className="min-w-0 text-[14px] text-(--ap-ink-2) max-[767px]:hidden">{p.label}</div>
            <div role="cell" className="text-[15px] font-extrabold tabular-nums max-[767px]:text-right">{formatNaira(p.total)}</div>
            <div role="cell" className="text-[14px] text-(--ap-ink-2) max-[767px]:hidden">{shortDay(p.dueDate)}</div>
            <div role="cell" className="min-w-0 leading-tight">
              <PayrollChip p={p} />
              {sub ? <span className="mt-1 block truncate text-[12.5px] text-(--ap-muted)">{sub}</span> : null}
              <span className="mt-0.5 block text-[12.5px] text-(--ap-muted) min-[768px]:hidden">
                {p.label} · due {shortDay(p.dueDate)}
              </span>
            </div>
            <div role="cell" className="flex items-center justify-end gap-2">
              {label ? (
                <button type="button" disabled={busyId === p.id} onClick={() => onAction(p)} className="ap-btn ap-btn-s ap-btn-sm h-9 whitespace-nowrap">
                  {busyId === p.id ? "Working..." : label}
                </button>
              ) : null}
              {/* Desktop: a chevron shows the row opens its details (phones unchanged). */}
              <ChevronRight className="size-[18px] shrink-0 text-(--ap-faint) max-[767px]:hidden" aria-hidden="true" />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PayrollSkeleton() {
  return (
    <div className="ad-jobs" role="status" aria-busy="true" aria-label="Loading payroll">
      <PageHeading title="Payroll" />
      <div className="ap-shimmer h-[60px] rounded-full" />
      <div className="mt-4 flex gap-2 overflow-hidden">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="ap-shimmer h-9 w-24 shrink-0 rounded-full" />
        ))}
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3 min-[900px]:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="ap-shimmer h-[92px] rounded-2xl" />
        ))}
      </div>
      <div className="mt-5 flex flex-col gap-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="ap-shimmer h-[64px] rounded-xl" />
        ))}
      </div>
    </div>
  );
}
