"use client";

/**
 * Invitations tab (docs/contracts/auth-and-invitations.md section 4). Two
 * SEPARATE chips per row: invitation status (pending / accepted / expired /
 * revoked) and delivery status (not sent / queued / sent / failed). Actions
 * follow the contract table:
 *   pending + not sent      -> Send invitation, Edit email, Revoke
 *   pending + sent          -> Resend (cooldown until retryAt), Revoke
 *   pending + failed        -> Retry sending (cooldown), Edit email, Revoke
 *   expired / revoked       -> Issue replacement
 *   accepted                -> Manage access
 * Invitations are never sent automatically. Nothing is emailed in the demo.
 */
import { AdminAvatar } from "@/components/admin/AdminAvatar";
import { PhoneStatusFilter } from "./PhoneStatusFilter";
import { teamAccessMode } from "@/lib/admin/team-access/mode";
import { playAdminSound } from "@/lib/admin/sound";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useIsPhone } from "@/components/admin/phone/useIsPhone";
import { PaArrow } from "@/components/admin/phone/PaList";
import { StatusChip } from "@/components/client/StatusChip";
import "@/components/admin/phone/pa.css";
import { EMPTY_CARD, ListCard, ListToolbar, useBatch } from "@/components/admin/listKit";
import { Restricted } from "@/components/admin/offers/parts";
import { CancelButton, FIELD_LABEL, PrimaryButton, ReasonSheet, SheetFrame } from "@/components/admin/offers/Sheet";
import { RowMenu } from "@/components/admin/overview/RowMenu";
import { ShowMore } from "@/components/admin/ShowMore";
import { confirmAction } from "@/components/applicant/ConfirmDialog";
import { Mail, Search, X } from "@/components/applicant/icons";
import { EmptyState } from "@/components/applicant/primitives";
import { ErrorPanel } from "@/components/staff/ErrorPanel";
import { invitationTiming } from "@/lib/admin/team-access/invitation-presentation";
import { emailTypoSuggestion, emailsMatch } from "@/lib/admin/team-access/email-check";
import { AccessLinkSheet } from "./AccessLinkSheet";
import { ClientsNotInvited } from "./ClientsNotInvited";
import { FilterTabs } from "@/components/applicant/FilterTabs";

/** Type filter as visible tabs (lead 2026-12-13): Admin = Beeliv team (internal), Client users, Staff. */
const TYPE_TABS: { key: InvitationKind | "all"; label: string }[] = [
  { key: "all", label: "All types" },
  { key: "internal", label: "Admin" },
  { key: "client", label: "Client" },
  { key: "staff", label: "Staff" },
];
import { InvitationDetailsSheet } from "./InvitationDetailsSheet";
import { getInvitationDetails, createAccessLink, replaceInvitation, resendInvitation, revokeInvitation, sendInvitation, updateInvitationEmail, useInvitations } from "@/lib/admin/team-access/hooks";
import type { AccessLink, Invitation, InvitationKind, InvitationStatus, TeamCapabilities } from "@/lib/admin/team-access/types";
import { INVITE_LABEL, INVITE_ORDER, INVITE_TONE, KIND_LABEL, TEAM_HREF } from "./meta";
import { explainCaught } from "@/lib/shared/error-messages";

const MANAGE_TAB: Record<InvitationKind, string> = { internal: "internal", client: "clients", staff: "accounts" };

/** Re-renders once a second while a cooldown is running, so Resend enables itself at retryAt. */
function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}
const LINK_UNKNOWN = "We could not confirm the link was created. Reload this page, then create a new link.";
/** Countdown text. Resend waits 6 hours after a sent email (lead 2026-12-27), so hours show too. */
const wait = (ms: number) => {
  if (ms < 60_000) return `${Math.max(1, Math.ceil(ms / 1000))} s`;
  const mins = Math.ceil(ms / 60_000);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60), m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
};

/** Redesign helpers (lead 2026-11-22). Status names stay the approved ones (Pending / Accepted / Expired / Revoked). */
const GROUPS: [InvitationStatus, string][] = [["pending", "Pending"], ["expired", "Expired"], ["accepted", "Accepted"], ["revoked", "Revoked"]];
const DOT: Record<InvitationStatus, string> = { pending: "#e3b341", accepted: "#3fb27f", expired: "#9a8a92", revoked: "#c4566f" };
const TAG: Record<InvitationKind, string> = {
  client: "bg-[rgba(63,178,127,.16)] text-[#1e7a52] dark:text-[#6fd3a4] [html[data-admin-theme=dark]_&]:text-[#6fd3a4]",
  internal: "bg-[rgba(120,140,255,.16)] text-[#3a4bc4] [html[data-admin-theme=dark]_&]:text-[#a9b6ff]",
  staff: "bg-[rgba(227,179,65,.18)] text-[#8a6510] [html[data-admin-theme=dark]_&]:text-[#f0c766]",
};

export function InvitationsList({ caps, onNotice, onInviteClient }: { caps: TeamCapabilities; onNotice: (n: { kind: "ok" | "error"; text: string }) => void; onInviteClient?: (clientId: string) => void }) {
  const liveMode = teamAccessMode() === "live";
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<InvitationStatus | "all">("all");
  const [kind, setKind] = useState<InvitationKind | "">("");
  // Load once (search / type only) and filter the status tab on screen, so switching tabs is instant (lead 2026-11-22).
  const live = useInvitations({ search, status: "", kind });
  const [last, setLast] = useState<typeof live.data>(null);
  if (live.data && live.data !== last) setLast(live.data);
  const page = live.data ?? last;
  const { limit, more } = useBatch(`${search}|${status}|${kind}`);
  const [revoking, setRevoking] = useState<Invitation | null>(null);
  const [editing, setEditing] = useState<Invitation | null>(null);
  const [details, setDetails] = useState<Invitation | null>(null);
  /** The draft just issued by "Issue replacement": opened straight away with "Send now" (lead 2026-12-27). */
  const [fresh, setFresh] = useState<Invitation | null>(null);
  const [checkFailed, setCheckFailed] = useState<string | null>(null);
  const [shownLink, setShownLink] = useState<{ name: string; link: AccessLink } | null>(null);
  const [busy, setBusy] = useState(false);
  const [unknownLinks, setUnknownLinks] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const phone = useIsPhone() === true;
  const sp = useSearchParams();
  const now = useNow(!!page?.rows.some((r) => r.delivery.retryAt));
  const narrowed = !!search || !!kind || status !== "all";
  const clear = () => {
    setSearch("");
    setKind("");
    setStatus("all");
  };

  if (live.status === "error") return <ErrorPanel title="We could not load the invitations" retry={live.retry} />;
  if (live.status === "restricted") return <Restricted what="Invitations" />;
  if (!page)
    return (
      <div role="status" aria-busy="true" aria-label="Loading invitations" className="flex flex-col gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="ap-shimmer h-[72px] rounded-2xl" />
        ))}
      </div>
    );
  if (page.workspaceEmpty) {
    return (
      <div className={EMPTY_CARD}>
        <EmptyState icon={Mail} title="No invitations yet" description={liveMode ? "Invitations you create appear here with their status and delivery." : "Invitations you create appear here with their status and delivery. Email delivery is connected later."} />
      </div>
    );
  }

  const canFor = (k: InvitationKind) => (k === "internal" ? caps.canInviteInternal : k === "client" ? caps.canInviteClient : caps.canInviteStaff);
  /** The reason when the server gave one (session ended, no access, too many attempts...); otherwise "check before retrying". */
  const fail = (e?: unknown) => onNotice({ kind: "error", text: explainCaught(e, "We could not confirm the change. Reload Invitations before trying again.", "invite") });

  async function send(i: Invitation) {
    if (busy) return;
    const ok = await confirmAction({
      tone: "neutral",
      title: `Send the invitation to ${i.name}?`,
      description: "It is sent now.",
      points: liveMode ? ["Email delivery must be enabled before this can be queued."] : ["Email delivery is connected later, so in the demo this is recorded only."],
      confirmLabel: "Send invitation",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await sendInvitation(i.id, i.revision);
      playAdminSound("saved");
      onNotice({ kind: "ok", text: liveMode ? `The invitation to ${i.name} was queued for delivery.` : `The invitation to ${i.name} was sent (recorded only).` });
    } catch (e) {
      fail(e);
    } finally { setBusy(false); }
  }
  async function resend(i: Invitation) {
    if (busy) return;
    const retry = i.delivery.status === "failed";
    const ok = await confirmAction({
      tone: "neutral",
      title: retry ? `Retry sending to ${i.name}?` : `Resend the invitation to ${i.name}?`,
      description: liveMode ? "This creates a new invitation link and queues an email. The previous link stops working." : "The same link is sent again. The button then stays disabled for a short cooldown.",
      points: liveMode ? ["Email delivery must be enabled. Queued does not mean delivered."] : ["Email delivery is connected later, so nothing is sent yet."],
      confirmLabel: retry ? "Retry sending" : "Resend",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await resendInvitation(i.id, i.revision);
      playAdminSound("saved");
      onNotice({ kind: "ok", text: liveMode ? `The invitation to ${i.name} was queued for delivery.` : `The invitation to ${i.name} was ${retry ? "sent again" : "resent"} (recorded only).` });
    } catch (e) {
      if (e instanceof Error && e.message === "cooldown") onNotice({ kind: "error", text: "You can resend once the wait shown on the button is over." });
      else fail(e);
    } finally { setBusy(false); }
  }
  async function makeLink(i: Invitation) {
    if (busy) return; // a double click cannot submit twice (discrete clicks re-render between taps)
    setBusy(true);
    try {
      if (unknownLinks.includes(i.id)) {
        onNotice({ kind: "error", text: LINK_UNKNOWN });
        return;
      }
      const again = i.delivery.status === "copied";
      const ok = await confirmAction({
        tone: "neutral",
        title: again ? `Create a new access link for ${i.name}?` : `Create an access link for ${i.name}?`,
        description: "It is shown once and works one time.",
        points: again ? ["The previous link stops working."] : undefined,
        confirmLabel: "Create access link",
      });
      if (!ok) return;
      try {
        const link = await createAccessLink(i.id, i.revision);
        playAdminSound("saved");
        setShownLink({ name: i.name, link });
      } catch (e) {
        const msg = e instanceof Error ? e.message : "";
        if (msg === "cooldown") onNotice({ kind: "error", text: "Please wait a moment before creating another link." });
        else if (msg === "outcome_unknown" || msg === "outcome-unknown") {
          // Never retried with the same request: the person must reload, then create a new link.
          setUnknownLinks((l) => [...l, i.id]);
          onNotice({ kind: "error", text: LINK_UNKNOWN });
        } else fail(e);
      }
    } finally {
      setBusy(false);
    }
  }
  async function replace(i: Invitation) {
    if (busy) return;
    const ok = await confirmAction({
      tone: "neutral",
      title: `Issue a replacement for ${i.name}?`,
      description: "It gets a new link. The new invitation opens next, ready to send.",
      confirmLabel: "Issue replacement",
    });
    if (!ok) return;
    setBusy(true);
    try {
      const made = await replaceInvitation(i.id, i.revision);
      const draft = { ...made, name: made.name && made.name !== made.email ? made.name : i.name };
      playAdminSound("saved");
      setFresh(draft);
      onNotice({ kind: "ok", text: `A replacement invitation for ${i.name} is ready. Choose Send now to email it.` });
      // Open the NEW draft instead of leaving the expired one on screen.
      if (phone) {
        const q = new URLSearchParams(window.location.search);
        q.set("invite", draft.id);
        window.history.replaceState(null, "", `${window.location.pathname}?${q}`);
      } else setDetails(draft);
    } catch (e) {
      fail(e);
    } finally { setBusy(false); }
  }
  async function revoke(reason: string) {
    if (!revoking) return;
    setBusy(true);
    setErr(null);
    try {
      await revokeInvitation(revoking.id, reason, revoking.revision);
      playAdminSound("rejected");
      onNotice({ kind: "ok", text: `The invitation to ${revoking.name} was revoked.` });
      setRevoking(null);
    } catch (e) {
      setErr(explainCaught(e, "We could not confirm the change. Reload Invitations before trying again.", "invite"));
    } finally {
      setBusy(false);
    }
  }
  async function saveEmail(email: string) {
    if (!editing) return;
    setBusy(true);
    setErr(null);
    try {
      await updateInvitationEmail(editing.id, email, editing.revision);
      onNotice({ kind: "ok", text: `The address for ${editing.name} was changed. The invitation has not been sent yet.` });
      setEditing(null);
    } catch (e) {
      setErr(explainCaught(e, "We could not confirm the change. Reload Invitations before trying again.", "invite"));
    } finally {
      setBusy(false);
    }
  }

  async function loadActions(i: Invitation) {
    if (busy || !page) return;
    setBusy(true);
    setCheckFailed(null);
    try {
      const updated = await getInvitationDetails(i.id, i.revision);
      live.setData({ ...page, rows: page.rows.map((row) => row.id === i.id ? updated : row) });
    } catch (e) {
      setCheckFailed(i.id);
      onNotice({ kind: "error", text: explainCaught(e, "We could not confirm the available actions. Reload Invitations and check again.", "invite") });
    } finally { setBusy(false); }
  }

  type Act = { label: string; run: () => void; disabled?: boolean };
  type MenuItem = { label: string; onSelect?: () => void; href?: string; tone?: "default" | "danger" };
  /** The actions an invitation allows: one primary (visible, so a cooldown can show) and the rest. Shared by desktop and phone. */
  const actionModel = (i: Invitation): { primary: Act | null; menu: MenuItem[]; needsCheck: boolean } => {
    const can = canFor(i.kind);
    const left = i.delivery.retryAt ? Date.parse(i.delivery.retryAt) - now : 0;
    const inCooldown = left > 0;
    const menu: MenuItem[] = [];
    let primary: Act | null = null;
    if (liveMode && can && i.status !== "accepted" && !i.actions) {
      return { primary: { label: busy ? "Checking..." : "Check actions", run: () => void loadActions(i), disabled: busy }, menu, needsCheck: true };
    } else if (i.status === "accepted" && !liveMode) {
      menu.push({ label: "Manage access", href: `${TEAM_HREF}?tab=${MANAGE_TAB[i.kind]}` });
    } else if (can && (!liveMode || i.actions?.replace === true) && (i.status === "expired" || i.status === "revoked")) {
      primary = { label: "Issue replacement", run: () => void replace(i), disabled: busy };
    } else if (can && i.status === "pending") {
      const edit = { label: "Edit email", onSelect: () => { setErr(null); setEditing(i); } };
      const revokeItem = { label: "Revoke", tone: "danger" as const, onSelect: () => { setErr(null); setRevoking(i); } };
      const linkItem = { label: i.delivery.status === "copied" ? "Create a new access link" : "Create access link", onSelect: () => void makeLink(i) };
      if (i.delivery.status === "not-sent") {
        primary = { label: fresh?.id === i.id ? "Send now" : "Send invitation", run: () => void send(i), disabled: busy || (liveMode && i.actions?.send !== true) };
        if (!liveMode || i.actions?.copyLink === true) menu.push(linkItem);
        if (!liveMode || i.actions?.edit === true) menu.push(edit);
        if (!liveMode || i.actions?.revoke === true) menu.push(revokeItem);
      } else {
        const label = i.delivery.status === "failed" ? "Retry sending" : "Resend";
        primary = i.delivery.status === "copied"
          ? { label: inCooldown ? `New link in ${wait(left)}` : "New access link", run: () => void makeLink(i), disabled: busy || inCooldown || (liveMode && i.actions?.copyLink !== true) }
          : { label: inCooldown ? `${label} in ${wait(left)}` : label, run: () => void resend(i), disabled: busy || inCooldown || (liveMode && i.actions?.resend !== true) };
        if (i.delivery.status !== "copied" && (!liveMode || i.actions?.copyLink === true)) menu.push(linkItem);
        if (i.delivery.status === "failed" && (!liveMode || i.actions?.edit === true)) menu.push(edit);
        if (!liveMode || i.actions?.revoke === true) menu.push(revokeItem);
      }
    }
    return { primary, menu, needsCheck: false };
  };
  /** Desktop rows and panel: primary button + menu (unchanged). */
  const actionsFor = (i: Invitation) => {
    const { primary, menu } = actionModel(i);
    // Redesign (lead 2026-11-22): the row opens the details; "View details" stays first in the menu for keyboards.
    const items = [{ label: "View details", onSelect: () => setDetails(i) }, ...menu];
    return (
      <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
        {primary ? <button type="button" className="ap-btn ap-btn-s ap-btn-sm whitespace-nowrap" disabled={primary.disabled} onClick={primary.run}>{primary.label}</button> : null}
        <RowMenu keep label={`More actions for the invitation to ${i.name}`} items={items} />
      </div>
    );
  };
  /** Phone invitation page (lead 2026-12-27): actions load by themselves, one full-width primary, the rest as plain buttons. No menu. */
  const phoneActionsFor = (i: Invitation) => {
    const { primary, menu, needsCheck } = actionModel(i);
    if (needsCheck) return <PhoneAutoCheck run={primary!.run} failed={checkFailed === i.id} />;
    if (!primary && !menu.length) return null;
    return (
      <div className="flex flex-col gap-2">
        {primary ? <button type="button" className="pa-pbtn" disabled={primary.disabled} onClick={primary.run}>{primary.label}</button> : null}
        {menu.map((m) =>
          m.href ? (
            <a key={m.label} href={m.href} className="pa-gbtn w-full">{m.label}</a>
          ) : (
            <button key={m.label} type="button" disabled={busy} onClick={m.onSelect} className={`pa-gbtn w-full ${m.tone === "danger" ? "text-(--ap-rose)!" : ""}`}>{m.label}</button>
          ),
        )}
      </div>
    );
  };
  const dates = invitationTiming;
  // The open panel follows the list, so it updates after Send now (it used to keep the old copy).
  const openDetails = details ? (page.rows.find((r) => r.id === details.id) ?? details) : null;
  // Lead 2026-12-27: one row per person. The newest invitation for an email shows; older ones move into its history.
  // Group only by a real email: two different people can share a name.
  const groupKey = (r: Invitation) => (r.email ? `${r.kind}|${r.email.trim().toLowerCase()}` : r.id);
  const byNewest = [...page.rows].sort((a, b) => (Date.parse(b.invitedAt) || 0) - (Date.parse(a.invitedAt) || 0));
  const earlierOf = new Map<string, Invitation[]>();
  const heads: Invitation[] = [];
  const headFor = new Map<string, Invitation>();
  for (const r of byNewest) {
    const k = groupKey(r);
    const head = headFor.get(k);
    if (!head) { headFor.set(k, r); heads.push(r); earlierOf.set(r.id, []); }
    else earlierOf.get(head.id)!.push(r);
  }
  const rowsInOrder = page.rows.filter((r) => earlierOf.has(r.id));
  const groupCounts = { all: rowsInOrder.length, pending: 0, accepted: 0, expired: 0, revoked: 0 } as typeof page.statusCounts;
  for (const r of rowsInOrder) groupCounts[r.status]++;
  const earlierCount = (r: Invitation) => earlierOf.get(r.id)?.length ?? 0;
  const earlierNote = (r: Invitation) => { const n = earlierCount(r); return n ? ` · ${n} earlier` : ""; };
  const tabRows = status === "all" ? rowsInOrder : rowsInOrder.filter((r) => r.status === status);
  const shown = tabRows.slice(0, limit);
  const sheets = (
    <>
      {shownLink ? <AccessLinkSheet name={shownLink.name} link={shownLink.link} onClose={() => setShownLink(null)} /> : null}
      {editing ? <EmailSheet inv={editing} busy={busy} error={err} onCancel={() => setEditing(null)} onSubmit={saveEmail} /> : null}
      {revoking ? (
        <ReasonSheet
          title={`Revoke the invitation to ${revoking.name}`}
          description="The link stops working. You can issue a replacement later."
          label="Reason for revoking"
          confirmLabel="Revoke invitation"
          danger
          busy={busy}
          error={err}
          onCancel={() => setRevoking(null)}
          onSubmit={revoke}
        />
      ) : null}
    </>
  );

  if (phone) {
    // Phone (Stage 3, PA_Team): rows with the status badge on the right; an invitation opens on its own page (?invite=).
    const inviteId = sp.get("invite");
    if (inviteId) {
      const inv = page.rows.find((x) => x.id === inviteId) ?? (fresh?.id === inviteId ? fresh : null);
      return (
        <>
          {inv ? <InvitationDetailsSheet inline key={`${inv.id}:${inv.revision}`} invitation={inv} earlier={earlierOf.get(inv.id)} onClose={() => window.history.back()} actions={phoneActionsFor(inv)} /> : <div className="pa-card"><p className="pa-empty">This invitation is no longer in the list.</p></div>}
          {sheets}
        </>
      );
    }
    const open = (id: string) => {
      const q = new URLSearchParams(window.location.search);
      q.set("invite", id);
      window.history.pushState(null, "", `${window.location.pathname}?${q}`);
    };
    return (
      <div className="flex flex-col gap-3">
        <div className="flex gap-2">
          <label className="pa-search min-w-0 flex-1">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search" aria-label="Search invitations" />
          </label>
          <PhoneStatusFilter value={status} order={INVITE_ORDER} label={(st) => (st === "all" ? "All" : INVITE_LABEL[st])} counts={groupCounts} onChange={(st) => setStatus(st as InvitationStatus | "all")} noun={["invitation", "invitations"]} />
        </div>
        {tabRows.length === 0 ? (
          <div className="pa-card"><p className="pa-empty">{narrowed ? "No invitations match." : "No invitations to show."}</p></div>
        ) : (
          <div className="pa-card overflow-hidden">
            {shown.map((i) => {
              const who = i.name && i.name !== i.email ? i.name : i.email;
              return (
                <button key={i.id} type="button" className="pa-row w-full text-left" onClick={() => open(i.id)}>
                  <AdminAvatar name={who} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="pa-nm block truncate">{who}</span>
                    <span className={`pa-sub block truncate ${i.delivery.status === "failed" ? "text-(--ap-rose)!" : ""}`}>{i.delivery.status === "failed" ? "Email not delivered" : `${KIND_LABEL[i.kind]} · ${dates(i)}`}</span>
                    {earlierCount(i) ? <span className="pa-sub block truncate">{earlierCount(i) === 1 ? "1 earlier invitation" : `${earlierCount(i)} earlier invitations`}</span> : null}
                  </span>
                  <StatusChip tone={INVITE_TONE[i.status]}>{INVITE_LABEL[i.status]}</StatusChip>
                  <PaArrow />
                </button>
              );
            })}
          </div>
        )}
        {tabRows.length > limit ? <button type="button" className="pa-gbtn w-full justify-center" onClick={more}>Show more</button> : null}
        {sheets}
      </div>
    );
  }

  return (
    <div>
      <ListCard flat title="Invitations" summary={`${tabRows.length} ${tabRows.length === 1 ? "invitation" : "invitations"}${narrowed ? " match your filters" : ""}`}>
      <ListToolbar
        tabsLabel="Filter invitations by status"
        tabs={INVITE_ORDER.map((st) => ({ key: st, label: st === "all" ? "All" : INVITE_LABEL[st], count: groupCounts[st] }))}
        tab={status}
        onTab={(k: InvitationStatus | "all") => setStatus(k)}
        search={{ value: search, onChange: setSearch, label: "Search invitations", placeholder: "Search name, email or role" }}
        before={
          <FilterTabs
            label="Invitations by type"
            options={TYPE_TABS.map((t) => ({ key: t.key, label: t.label }))}
            value={kind || "all"}
            onChange={(k: InvitationKind | "all") => setKind(k === "all" ? "" : k)}
          />
        }
        sort={null}
      />
      <div className={`@container transition-opacity ${live.status === "loading" ? "bv-refreshing" : ""}`}>
        {tabRows.length === 0 ? (
          <div className="py-6">
            <EmptyState
              icon={Search}
              title="No invitations match these filters"
              description="Check the spelling, or clear a filter."
              action={
                narrowed ? (
                  <button type="button" onClick={clear} className="ap-btn ap-btn-s ap-btn-sm">
                    <X className="size-4" aria-hidden="true" /> Clear search and filters
                  </button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            {/* Redesign (lead 2026-11-22): grouped by status, two-line rows, role tag, status dot, one action + menu.
                The row opens the details. Everything the old table showed is in the row or the details panel. */}
            <div className="flex flex-col gap-4">
              {GROUPS.map(([st, title]) => {
                const rows = shown.filter((i) => i.status === st);
                if (!rows.length) return null;
                return (
                  <section key={st} aria-label={`${title} invitations`} className="overflow-hidden rounded-[20px] border border-(--ap-line) bg-(--ap-surface)">
                    <h3 className="m-0 px-5 pt-3.5 pb-1.5 text-[12px] font-bold tracking-[0.08em] text-(--ap-muted) uppercase">{title} · {rows.length}</h3>
                    <ul className="ad-tlist m-0 list-none p-0">
                      {rows.map((i) => {
                        const who = i.name && i.name !== i.email ? i.name : i.email;
                        const soon = i.status === "pending" && i.expiresAt && Date.parse(i.expiresAt) - now < 2 * 86_400_000;
                        return (
                          <li key={i.id} className="border-t border-(--ap-line) first:border-t-0">
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={() => setDetails(i)}
                              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setDetails(i); } }}
                              aria-label={`Open the invitation to ${who}`}
                              className="group flex cursor-pointer items-center gap-4 px-5 py-3.5 hover:bg-(--ap-tint-soft) focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-(--ap-violet) max-[767px]:flex-wrap max-[767px]:gap-3 max-[767px]:px-4"
                            >
                              <AdminAvatar name={who} size={40} />
                              <div className="min-w-0 flex-1 leading-tight">
                                <span className="flex min-w-0 items-center gap-2">
                                  <b className="truncate text-[16px]" title={i.email}>{who}</b>
                                  <span className={`inline-flex h-[22px] shrink-0 items-center rounded-full px-2.5 text-[12px] font-bold ${TAG[i.kind]}`}>{KIND_LABEL[i.kind]}</span>
                                </span>
                                <span className="mt-1 block truncate text-[14px] text-(--ap-muted)" title={`${i.roleLabel} · ${i.scopeLabel}`}>
                                  {i.kind === "internal" ? `${i.roleLabel} · ` : ""}{i.scopeLabel} · <span className={soon ? "font-bold text-(--ap-warn)" : ""}>{dates(i)}</span>{earlierNote(i)}
                                </span>
                                {i.delivery.status === "failed" ? <span className="mt-1 block text-[13px] font-semibold text-(--ap-rose)">Email not delivered{i.delivery.failureReason ? `: ${i.delivery.failureReason}` : ""}</span> : null}
                              </div>
                              <span className="flex min-w-[120px] items-center gap-2 text-[14px] text-(--ap-ink-2) max-[767px]:min-w-0">
                                <span aria-hidden="true" className="size-2 rounded-full" style={{ background: DOT[i.status] }} />
                                {INVITE_LABEL[i.status]}
                              </span>
                              <div className="max-[767px]:w-full">{actionsFor(i)}</div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          </>
        )}
      </div>
      <ShowMore shown={limit} total={tabRows.length} onMore={more} onClear={narrowed ? clear : null} />
      <p className="mt-3 text-[13px] text-(--ap-muted)">{liveMode ? "Create an invitation, then choose email delivery or an access link. Queued email is not confirmation of delivery." : "Invitations are never sent automatically. Email delivery is connected later, so sending is recorded only."}</p>
      </ListCard>

      {openDetails ? <InvitationDetailsSheet key={`${openDetails.id}:${openDetails.revision}`} invitation={openDetails} earlier={earlierOf.get(openDetails.id)} onClose={() => setDetails(null)} actions={actionsFor(openDetails)} /> : null}
      {sheets}
      {/* Client type: businesses nobody has been invited for yet (same list as Client users), so a link can be created. */}
      {kind === "client" && onInviteClient ? <ClientsNotInvited canInvite={caps.canInviteClient} onInvite={onInviteClient} /> : null}
    </div>
  );
}

function EmailSheet({ inv, busy, error, onCancel, onSubmit }: { inv: Invitation; busy: boolean; error: string | null; onCancel: () => void; onSubmit: (email: string) => void }) {
  const [email, setEmail] = useState(inv.email);
  const [confirmEmail, setConfirmEmail] = useState("");
  const confirmOk = emailsMatch(email, confirmEmail);
  const suggestion = emailTypoSuggestion(email);
  const ok = /^\S+@\S+\.\S+$/.test(email.trim()) && email.trim().toLowerCase() !== inv.email && confirmOk;
  return (
    <SheetFrame
      title={`Edit the email for ${inv.name}`}
      description="The invitation goes back to Not sent. Choose Send invitation again once the address is right."
      onClose={onCancel}
      busy={busy}
      footer={
        <>
          <CancelButton onClick={onCancel} disabled={busy} />
          <PrimaryButton disabled={!ok || busy} onClick={() => onSubmit(email.trim())}>
            {busy ? "Working..." : "Save address"}
          </PrimaryButton>
        </>
      }
    >
      <label htmlFor="inv-email" className={FIELD_LABEL}>
        Email address
      </label>
      <input id="inv-email" type="email" className="ap-input mt-1.5" value={email} maxLength={120} onChange={(e) => setEmail(e.target.value)} />
      <div aria-live="polite">
        {suggestion ? (
          <p className="mt-1 text-[13px] text-(--ap-muted)">
            Did you mean{" "}
            <button type="button" aria-label={`Use ${suggestion}`} className="font-semibold text-(--ap-violet) underline underline-offset-2" onClick={() => { setEmail(suggestion); setConfirmEmail(suggestion); }}>
              {suggestion}
            </button>
            ?
          </p>
        ) : null}
      </div>
      <label htmlFor="inv-email-confirm" className={FIELD_LABEL}>
        Confirm email address
      </label>
      <input id="inv-email-confirm" type="email" className="ap-input mt-1.5" value={confirmEmail} maxLength={120} autoComplete="off" aria-invalid={!!confirmEmail && !confirmOk} aria-describedby={confirmEmail && !confirmOk ? "inv-email-confirm-err" : undefined} onChange={(e) => setConfirmEmail(e.target.value)} />
      {confirmEmail && !confirmOk ? <p id="inv-email-confirm-err" className="mt-1 text-[13px] font-semibold text-(--ap-rose)">The two emails don&apos;t match.</p> : null}
      {error ? (
        <p role="alert" className="mt-3 text-[14px] font-semibold text-(--ap-rose)">
          {error}
        </p>
      ) : null}
    </SheetFrame>
  );
}

/** Phone: asks the server which actions are allowed as soon as the page opens, instead of a "Check actions" button. */
function PhoneAutoCheck({ run, failed }: { run: () => void; failed: boolean }) {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    run();
  }, [run]);
  if (failed) return <button type="button" className="pa-gbtn w-full" onClick={run}>Try again</button>;
  return <p role="status" className="m-0 text-sm text-(--ap-muted)">Loading actions...</p>;
}
