/** Operations Activity service: the single door the hooks use. No business rules. To go live: change the one `adapter` line. */
import { mockOpsActivityAdapter } from "./activity-mock";
import type { OpsActivityAdapter } from "./activity-types";
import { liveOpsActivityAdapter } from "./activity-live";
import { teamAccessMode } from "../team-access/mode";

/** Live sites: real history (./activity-live.ts). Localhost preview: the sample fixture. */
const adapter: OpsActivityAdapter = new Proxy({} as OpsActivityAdapter, {
  get: (_t, k) => ((teamAccessMode() === "live" ? liveOpsActivityAdapter : mockOpsActivityAdapter) as unknown as Record<string | symbol, unknown>)[k],
});

export const listActivity: OpsActivityAdapter["listActivity"] = (q) => adapter.listActivity(q);
