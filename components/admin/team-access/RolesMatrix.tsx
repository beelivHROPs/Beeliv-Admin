"use client";

/**
 * Roles and capabilities view. The Head of Operations (live) can switch each row on or off for the HR Manager and
 * HR Officer (lead 2026-12-14); his own column stays fixed so nobody can lock Operations out. Everyone else reads it.
 * Read-only roles and capabilities view (spec 10, 28.1 "roles/capabilities").
 * Wide containers: a matrix. Narrow: one card per role. A cell the spec and
 * rbac.md do not define reads "Needs Beeliv confirmation", never a guess.
 */
import { EMPTY_CARD } from "@/components/admin/listKit";
import { Restricted } from "@/components/admin/offers/parts";
import { StatusChip } from "@/components/client/StatusChip";
import { ErrorPanel } from "@/components/staff/ErrorPanel";
import { useAccessMatrix } from "@/lib/admin/team-access/hooks";
import { teamAccessMode } from "@/lib/admin/team-access/mode";
import { getSession, teamRoleSetWire } from "@/lib/auth/service";
import { toast } from "@/components/ui/toast";
import { useEffect, useState } from "react";
import type { CapabilityLevel } from "@/lib/admin/team-access/types";
import { LEVEL_LABEL, LEVEL_SHORT, LEVEL_TONE } from "./meta";
import { EmptyState } from "@/components/applicant/primitives";
import { ShieldCheck } from "@/components/applicant/icons";

type Pending = { role: "hr_manager" | "hr_officer"; roleName: string; row: string; label: string; on: boolean };

/** Live only: true when the signed-in person is the Head of Operations (the server re-checks every change). */
/** Live only: the signed-in Admin role (the server re-checks every change). */
function useViewerRole(): string | null {
  const [yes, setYes] = useState<string | null>(null);
  useEffect(() => {
    if (teamAccessMode() !== "live") return;
    let on = true;
    void getSession("admin").then((s) => {
      const a = s && typeof s === "object" && "access" in s ? (s as { access?: { role?: unknown } }).access : null;
      if (on) setYes(typeof a?.role === "string" ? a.role : null);
    }).catch(() => {});
    return () => { on = false; };
  }, []);
  return yes;
}

function RoleSwitch({ level, label, onToggle, busy }: { level: CapabilityLevel; label: string; onToggle: () => void; busy: boolean }) {
  const on = level !== "no";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={busy}
      onClick={onToggle}
      className={`inline-flex items-center gap-2 rounded-full py-1 pr-2.5 pl-1 text-[12px] font-bold disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ap-violet) ${on ? "bg-(--admin-fill,var(--admin-primary))/15 text-(--ap-ink)" : "bg-(--ap-line-2) text-(--ap-muted)"}`}
    >
      <span className={`relative h-5 w-9 rounded-full transition-colors ${on ? "bg-(--admin-fill,var(--admin-primary))" : "bg-(--ap-line)"}`} aria-hidden="true">
        <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-[left] ${on ? "left-[18px]" : "left-0.5"}`} />
      </span>
      {LEVEL_SHORT[level]}
    </button>
  );
}

export function RolesMatrix() {
  const live = useAccessMatrix();
  const viewer = useViewerRole();
  // Head of Operations switches HR Manager and HR Officer; an HR Manager switches HR Officer (lead 2026-12-19: Godson is often away).
  const editable = (roleId: string) => viewer === "head_of_operations" ? roleId === "hr_manager" || roleId === "hr_officer" : viewer === "hr_manager" ? roleId === "hr_officer" : false;
  const canEdit = viewer === "head_of_operations" || viewer === "hr_manager";
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const ask = (roleId: string, roleName: string, row: string, label: string, level: CapabilityLevel) => {
    if (roleId !== "hr_manager" && roleId !== "hr_officer") return;
    setPending({ role: roleId, roleName, row, label, on: level === "no" });
  };
  const confirm = async () => {
    if (!pending) return;
    setBusy(true);
    const res = await teamRoleSetWire(pending.role, pending.row, pending.on).catch(() => ({ ok: false as const, reason: "unavailable" }));
    setBusy(false);
    if (res.ok) {
      toast.add({ title: `${pending.label}: ${pending.on ? "on" : "off"} for ${pending.roleName}`, description: "It applies straight away, everywhere." });
      setPending(null);
      live.retry();
    } else toast.add({ title: "That change didn't save", description: res.reason === "no_access" ? "You can't change that role." : "Please try again in a moment.", type: "error" });
  };
  if (live.status === "error") return <ErrorPanel title="We could not load roles and access" retry={live.retry} />;
  if (live.status === "restricted") return <Restricted what="Roles and access" />;
  if (live.status === "empty")
    return (
      <div className={EMPTY_CARD}>
        <EmptyState icon={ShieldCheck} title="No roles to show" description="Roles appear here once they are set up." />
      </div>
    );
  const m = live.data;
  if (!m) return <div role="status" aria-busy="true" aria-label="Loading roles" className="ap-shimmer h-[360px] rounded-2xl" />;
  const cols = { gridTemplateColumns: `minmax(220px,1.6fr) repeat(${m.roles.length},minmax(84px,1fr))` };
  return (
    <div className="@container">
      <div role="table" aria-label="Roles and capabilities" className="ap-card hidden rounded-[20px] @min-[980px]:block">
        <div role="row" style={cols} className={`grid items-end gap-x-3 rounded-t-[20px] border-b border-(--ap-line) bg-(--ap-tint-soft) px-4 py-3`}>
          <span role="columnheader" className="text-[12px] font-bold tracking-wide text-(--ap-muted) uppercase">Capability</span>
          {m.roles.map((r) => (
            <span key={r.id} role="columnheader" className="text-[12px] font-bold text-(--ap-ink-2)">
              {r.name}
            </span>
          ))}
        </div>
        {m.rows.map((row) => (
          <div key={row.key} role="row" style={cols} className={`grid items-center gap-x-3 border-b border-(--ap-line-2) px-4 py-3 last:border-b-0`}>
            <span role="rowheader" className="min-w-0 text-[14px] break-words">
              {row.label}
              <span className="block text-[12px] text-(--ap-muted)">{row.source}</span>
            </span>
            {m.roles.map((r) => (
              <span key={r.id} role="cell" title={LEVEL_LABEL[row.cells[r.id]]}>
                {editable(r.id) ? (
                  <RoleSwitch level={row.cells[r.id]} busy={busy} label={`${row.label}, ${r.name}`} onToggle={() => ask(r.id, r.name, row.key, row.label, row.cells[r.id])} />
                ) : (
                  <StatusChip tone={LEVEL_TONE[row.cells[r.id]]}>{LEVEL_SHORT[row.cells[r.id]]}</StatusChip>
                )}
              </span>
            ))}
          </div>
        ))}
      </div>
      <ul className="m-0 flex list-none flex-col gap-3 p-0 @min-[980px]:hidden">
        {m.roles.map((r) => (
          <li key={r.id} className="ap-card rounded-2xl p-4">
            <h3 className="text-[17px] leading-tight font-bold">{r.name}</h3>
            <p className="mt-1 text-[13px] leading-snug text-(--ap-muted)">{r.summary}</p>
            <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
              {m.rows.map((row) => (
                <li key={row.key} className="flex items-start justify-between gap-3 text-[14px]">
                  <span className="min-w-0 break-words text-(--ap-ink-2)">{row.label}</span>
                  {editable(r.id) ? (
                    <RoleSwitch level={row.cells[r.id]} busy={busy} label={`${row.label}, ${r.name}`} onToggle={() => ask(r.id, r.name, row.key, row.label, row.cells[r.id])} />
                  ) : (
                    <StatusChip tone={LEVEL_TONE[row.cells[r.id]]}>{LEVEL_SHORT[row.cells[r.id]]}</StatusChip>
                  )}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[13px] leading-snug text-(--ap-muted)">
        {canEdit
          ? viewer === "hr_manager" ? "Switch a right on or off for the HR Officer. Scoped = only within their assigned clients and outlets. Only the Head of Operations changes the HR Manager role. Each change is recorded." : "Switch a right on or off for the HR Manager or HR Officer. Scoped = only within their assigned clients and outlets. Head of Operations always keeps every right. Each change is recorded."
          : "Read-only. Yes = allowed; Scoped = only within assigned clients and outlets; No = not allowed. Only the Head of Operations and HR Managers can change these."}
      </p>
      {pending ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="role-confirm-title">
          <button type="button" aria-label="Cancel" onClick={() => !busy && setPending(null)} className="absolute inset-0 bg-black/40" />
          <div className="relative w-full max-w-[420px] rounded-2xl bg-(--ap-surface) p-5 text-(--ap-ink) shadow-2xl">
            <h2 id="role-confirm-title" className="m-0 text-[18px] font-extrabold">
              {pending.on ? "Turn on" : "Turn off"} for {pending.roleName}?
            </h2>
            <p className="mt-2 text-[14px] text-(--ap-ink-2)">
              <b>{pending.label}</b>. This changes what every {pending.roleName} can do, straight away.
            </p>
            {pending.row === "reveal" && pending.on ? (
              <p className="mt-3 rounded-xl border border-[#f0b4ae] bg-[#fff1f0] p-3 text-[13.5px] leading-snug text-[#8a1c12]">
                This lets every {pending.roleName} see staff NIN numbers in full. Each reveal is still recorded, but only turn this on if they truly need it.
              </p>
            ) : null}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setPending(null)} className="ap-btn ap-btn-s">
                Cancel
              </button>
              <button type="button" disabled={busy} onClick={() => void confirm()} className="ap-btn ap-btn-p">
                {busy ? "Saving..." : pending.on ? "Turn on" : "Turn off"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
