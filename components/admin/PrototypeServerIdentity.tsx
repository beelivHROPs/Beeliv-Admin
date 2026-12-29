"use client";

import type { ReactNode } from "react";
import { ServerAdminIdentity, type AdminIdentityId } from "@/lib/admin/ops/identity";

/**
 * LOCALHOST PROTOTYPE ONLY: the identity picked in the prototype switch (read from its cookie by the server), handed to
 * the server render and hydration so the first paint already has that role's colours, menu and skeleton (like live).
 * It does not seed the live identity, so the prototype switch keeps working. Never rendered on a live deployment.
 */
export function PrototypeServerIdentity({ id, children }: { id: AdminIdentityId; children: ReactNode }) {
  return <ServerAdminIdentity.Provider value={id}>{children}</ServerAdminIdentity.Provider>;
}
