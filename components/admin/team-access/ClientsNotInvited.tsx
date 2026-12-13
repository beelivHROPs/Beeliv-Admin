"use client";

/**
 * Client users tab: every client business shows, even before anyone is invited (lead 2026-12-13: "at least their
 * records should be there, so another link can be created"). Clients with no client user and no open invitation
 * (accounts that are not deactivated, or a pending invitation) are listed here with an Invite button that opens the existing-client invite form for that business.
 * Matching uses the invitation's scope line, which always starts with the client's name.
 */
import { Store } from "@/components/client/icons";
import { useAccessList, useInvitations, useTeamFacets } from "@/lib/admin/team-access/hooks";

export function ClientsNotInvited({ canInvite, onInvite }: { canInvite: boolean; onInvite: (clientId: string) => void }) {
  const facets = useTeamFacets();
  const invites = useInvitations({ search: "", status: "", kind: "client" });
  const users = useAccessList("clients", { search: "", status: "", facet: "" });
  if (!facets.data || !invites.data || !users.data) return null;
  // Scope lines start with the client's name ("Client / Outlet", "Client: Outlet", "Client (all outlets)").
  const named = (label: string, name: string) => label === name || [" /", ":", " ("].some((sep) => label.startsWith(name + sep));
  const covered = (name: string) =>
    users.data!.rows.some((u) => u.status !== "deactivated" && named(u.scopeLabel, name)) ||
    invites.data!.rows.some((i) => i.status === "pending" && named(i.scopeLabel, name));
  const waiting = facets.data.clients.filter((c) => !covered(c.name));
  if (waiting.length === 0) return null;
  return (
    <section aria-labelledby="not-invited-h" className="mt-6">
      <h2 id="not-invited-h" className="text-[15px] font-bold text-(--ap-ink)">
        Not invited yet <span className="font-semibold text-(--ap-muted)">· {waiting.length}</span>
      </h2>
      <p className="mt-0.5 text-[13.5px] text-(--ap-muted)">These clients are set up, but no one from the business has an account or an open invitation.</p>
      <ul className="ap-card mt-3 divide-y divide-(--ap-line-2) overflow-hidden rounded-2xl">
        {waiting.map((c) => (
          <li key={c.id} className="flex items-center gap-3.5 px-5 py-3.5">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-(--ap-line-2) text-(--ap-muted)">
              <Store className="size-[18px]" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <b className="block truncate font-bold text-(--ap-ink)">{c.name}</b>
              <span className="block text-[13px] text-(--ap-muted)">No client user yet</span>
            </span>
            {canInvite ? (
              <button type="button" onClick={() => onInvite(c.id)} className="ap-btn ap-btn-o h-10 px-4 text-[14px]">
                Invite
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
