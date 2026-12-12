/** Labels, tones and links for Team & Access. Display only. */
import type { ChipTone } from "@/components/client/StatusChip";
import type { AccountStatus, CapabilityLevel, InvitationKind, InvitationStatus, TeamTab } from "@/lib/admin/team-access/types";

export const TEAM_HREF = "/admin/team-access";
export const INVITATIONS_HREF = `${TEAM_HREF}/invitations`;

export const TAB_ORDER: TeamTab[] = ["internal", "clients", "accounts", "invitations", "roles"];
export const TAB_LABEL: Record<TeamTab, string> = { internal: "Internal team", clients: "Client users", accounts: "Accounts", invitations: "Invitations", roles: "Roles and access" };
export const isTeamTab = (v: string): v is TeamTab => (TAB_ORDER as string[]).includes(v);

export const ACCOUNT_LABEL: Record<AccountStatus, string> = { invited: "Invited", active: "Active", suspended: "Suspended", deactivated: "Deactivated" };
export const ACCOUNT_TONE: Record<AccountStatus, ChipTone> = { invited: "warn", active: "ok", suspended: "bad", deactivated: "mute" };
export const ACCOUNT_ORDER: (AccountStatus | "all")[] = ["all", "invited", "active", "suspended", "deactivated"];

export const INVITE_LABEL: Record<InvitationStatus, string> = { pending: "Pending", accepted: "Accepted", expired: "Expired", revoked: "Revoked" };
export const INVITE_TONE: Record<InvitationStatus, ChipTone> = { pending: "warn", accepted: "ok", expired: "mute", revoked: "bad" };
export const INVITE_ORDER: (InvitationStatus | "all")[] = ["all", "pending", "accepted", "expired", "revoked"];
export const KIND_LABEL: Record<InvitationKind, string> = { internal: "Internal", client: "Client", staff: "Staff" };

export const LEVEL_LABEL: Record<CapabilityLevel, string> = { yes: "Yes", scoped: "Within scope", no: "No", tbc: "Not set" };
export const LEVEL_SHORT: Record<CapabilityLevel, string> = { yes: "Yes", scoped: "Scoped", no: "No", tbc: "TBC" };
export const LEVEL_TONE: Record<CapabilityLevel, ChipTone> = { yes: "ok", scoped: "info", no: "mute", tbc: "warn" };

export const DELIVERY_LABEL: Record<import("@/lib/admin/team-access/types").DeliveryStatus, string> = { "not-sent": "Not sent", queued: "Queued", sent: "Sent", failed: "Failed", copied: "Link created" };
export const DELIVERY_TONE: Record<import("@/lib/admin/team-access/types").DeliveryStatus, ChipTone> = { "not-sent": "mute", queued: "info", sent: "ok", failed: "bad", copied: "info" };

/* ---------- Status and last activity, worded the same everywhere (list, phone cards, details sheet) ---------- */
/** A session refreshes about every hour while someone uses the app, so activity within ~70 minutes means "using it now". */
const ACTIVE_NOW_MS = 70 * 60 * 1000;
type ActivityRow = { status: AccountStatus; setupPending?: boolean; lastActiveAt: string | null };
export const statusLabel = (r: ActivityRow): string => (r.status === "invited" && r.setupPending ? "Setup not finished" : ACCOUNT_LABEL[r.status]);
export const statusTone = (r: ActivityRow): ChipTone => ACCOUNT_TONE[r.status];
const DAY_KEY = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
/** "Active now", "Last active today at 2:32 pm", "Last active yesterday at 11:28 am", "Last active 19 Nov 2026 at 2:21 pm",
 *  or "Not signed in yet". Local time of the person viewing. */
/** Desktop board (DK_XTeam) wording: Today, Yesterday, 3 days ago, 2 weeks ago. Full text stays in the tooltip and on phones. */
export function lastSeenShort(r: ActivityRow): string {
  if (!r.lastActiveAt) return "Not signed in yet";
  const t = Date.parse(r.lastActiveAt);
  if (!Number.isFinite(t)) return "Not signed in yet";
  const now = new Date();
  if (now.getTime() - t < ACTIVE_NOW_MS) return "Active now";
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((start(now) - start(new Date(t))) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function lastActiveText(r: ActivityRow): string {
  if (!r.lastActiveAt) return "Not signed in yet";
  const t = Date.parse(r.lastActiveAt);
  if (!Number.isFinite(t)) return "Not signed in yet";
  const now = new Date();
  if (now.getTime() - t < ACTIVE_NOW_MS) return "Active now";
  const d = new Date(t);
  const time = d.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const day = DAY_KEY(d) === DAY_KEY(now) ? "today" : DAY_KEY(d) === DAY_KEY(yesterday) ? "yesterday" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return `Last active ${day} at ${time}`;
}
