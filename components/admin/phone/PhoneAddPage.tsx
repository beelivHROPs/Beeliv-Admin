"use client";

/**
 * Phone "Add" page (lead 2026-12-20: the + is its own page, not a drawer). Same items and role rules as the old
 * PA_Add drawer: each row only when the role may do it (route access from the shell + capability checks).
 */
import Link from "next/link";
import { useContext, useState, type ReactNode } from "react";
import { Can } from "@/components/admin/Can";
import { InviteSheet } from "@/components/admin/team-access/InviteSheets";
import { BulkStaffInvite } from "@/components/admin/team-access/BulkStaffInvite";
import { useCan } from "@/lib/admin/role-access";
import { useTeamCapabilities } from "@/lib/admin/team-access/hooks";
import { orgRecordsWritesAvailable } from "@/lib/admin/org-records/mode";
import "@/components/admin/phone/pa.css";
import { PhoneMoreContext } from "./PhoneMorePage";

const I = (d: ReactNode) => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const CHEVRON = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="flex-none text-(--ap-muted)"><path d="M9 6l6 6-6 6" /></svg>;

function Row({ href, onClick, icon, tile, title, sub }: { href?: string; onClick?: () => void; icon: ReactNode; tile: [string, string]; title: string; sub: string }) {
  const body = (
    <>
      <span className="pa-add-tile flex size-11 flex-none items-center justify-center rounded-[14px]" style={{ background: tile[0], color: tile[1] }}>{icon}</span>
      <span className="min-w-0 flex-1"><span className="pa-nm block">{title}</span><span className="pa-sub block">{sub}</span></span>
      {CHEVRON}
    </>
  );
  return href ? <Link href={href} className="pa-row">{body}</Link> : <button type="button" onClick={onClick} className="pa-row w-full text-left">{body}</button>;
}

const REC: [string, string] = ["#ebe6f7", "#4f3aa8"];
const CONTENT: [string, string] = ["#e0edf7", "#1f5f8b"];
const PEOPLE: [string, string] = ["#fcf1f5", "#8b2252"];
const CLIENTS: [string, string] = ["#f5ecd8", "#7a5d1e"];

export function PhoneAddPage() {
  const data = useContext(PhoneMoreContext);
  const can = data?.canOpen ?? (() => false);
  const [invite, setInvite] = useState<"staff" | "client" | "internal" | "many" | null>(null);
  // Lead 2026-12-22: Team & Access has no invite buttons on phone; inviting a team member lives here with the other invites.
  const canInternal = useTeamCapabilities().data?.canInviteInternal === true;
  // Same rule as the desktop "Invite many" button (StaffDirectory BulkInviteButton).
  const canBulk = useCan("staff.create") && orgRecordsWritesAvailable();
  const recruitment = [
    <Can key="job" cap="vacancy.create"><Row href="/admin/recruitment/vacancies/new" icon={I(<path d="M4 8h16v12H4zM9 8V5h6v3" />)} tile={REC} title="New job" sub="Post a vacancy" /></Can>,
    can("/admin/recruitment/interviews") ? <Row key="int" href="/admin/recruitment/interviews" icon={I(<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />)} tile={REC} title="Interview" sub="Schedule with an applicant" /> : null,
    can("/admin/recruitment/offers/new") ? <Row key="off" href="/admin/recruitment/offers/new" icon={I(<path d="M7 3h7l5 5v13H7zM14 3v5h5M10 14l2 2 4-4" />)} tile={REC} title="Offer" sub="For a selected applicant" /> : null,
  ].filter(Boolean);
  const content = [
    can("/admin/announcements/new") ? <Row key="ann" href="/admin/announcements/new" icon={I(<path d="M4 10v4h3l6 4V6L7 10zM17 9a4 4 0 0 1 0 6" />)} tile={CONTENT} title="Announcement" sub="To staff or clients" /> : null,
    can("/admin/sops-training/new") ? <Row key="sop" href="/admin/sops-training/new" icon={I(<path d="M5 4h14v16H5zM9 9h6M9 13h6M9 17h3" />)} tile={CONTENT} title="SOP or training" sub="PDF or video link" /> : null,
  ].filter(Boolean);
  return (
    <div className="pa pa-body" style={{ gap: 12 }}>
      {recruitment.length ? (<><p className="pa-cap" style={{ marginBottom: -6 }}>Recruitment</p><div className="pa-card overflow-hidden">{recruitment}</div></>) : null}
      {content.length ? (<><p className="pa-cap" style={{ marginBottom: -6 }}>Content</p><div className="pa-card overflow-hidden">{content}</div></>) : null}
      <Can cap="invitations.manage">
        <p className="pa-cap" style={{ marginBottom: -6 }}>Invite</p>
        <div className="pa-card overflow-hidden">
          <Row onClick={() => setInvite("staff")} icon={I(<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20a8 8 0 0 1 16 0" />)} tile={PEOPLE} title="Invite staff" sub="Existing staff join by invitation" />
          {canBulk ? <Row onClick={() => setInvite("many")} icon={I(<path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a6.5 6.5 0 0 1 3.5 6" />)} tile={PEOPLE} title="Invite many" sub="Several staff at once" /> : null}
          {canInternal ? <Row onClick={() => setInvite("internal")} icon={I(<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4" />)} tile={PEOPLE} title="Invite team member" sub="Someone on the Beeliv team" /> : null}
          <Row onClick={() => setInvite("client")} icon={I(<path d="M4 20V8l8-4 8 4v12M9 20v-6h6v6" />)} tile={CLIENTS} title="Invite client" sub="A business joins by invitation" />
        </div>
      </Can>
      {invite === "many" ? <BulkStaffInvite onClose={() => setInvite(null)} /> : invite ? <InviteSheet kind={invite} onClose={() => setInvite(null)} /> : null}
    </div>
  );
}
