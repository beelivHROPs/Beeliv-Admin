/** Operations Setup service: the single door the hooks use. No business rules here. To go live: change the one `adapter` line. */
import type { OpsSetupAdapter } from "./setup-adapter";
import { mockOpsSetupAdapter } from "./setup-mock";
import { liveOpsSetupAdapter } from "./setup-live";
import { teamAccessMode } from "../team-access/mode";

/** Live sites: real checklist facts (./setup-live.ts). Localhost preview: the sample fixture. */
const adapter: OpsSetupAdapter = new Proxy({} as OpsSetupAdapter, {
  get: (_t, k) => ((teamAccessMode() === "live" ? liveOpsSetupAdapter : mockOpsSetupAdapter) as unknown as Record<string | symbol, unknown>)[k],
});

export const subscribeSetup: OpsSetupAdapter["subscribe"] = (l) => adapter.subscribe(l);
export const getSetupOverview: OpsSetupAdapter["getOverview"] = () => adapter.getOverview();
export const getSetupSection: OpsSetupAdapter["getSection"] = (id) => adapter.getSection(id);
export const saveSetupSection: OpsSetupAdapter["saveSection"] = (id, v, rev) => adapter.saveSection(id, v, rev);
export const getSetupRoles: OpsSetupAdapter["getRoles"] = () => adapter.getRoles();
