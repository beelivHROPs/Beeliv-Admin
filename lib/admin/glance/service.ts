/** GlanceService: the single door the hooks use. Adds NO business rules. To go live: change the one `adapter` line. */
import type { GlanceAdapter } from "./adapter";
import { mockGlanceAdapter } from "./mock";
import { liveGlanceAdapter } from "./live";
import { teamAccessMode } from "../team-access/mode";

/** Live sites: counts over real records (./live.ts). Localhost preview: the sample fixture. */
const adapter: GlanceAdapter = new Proxy({} as GlanceAdapter, {
  get: (_t, k) => ((teamAccessMode() === "live" ? liveGlanceAdapter : mockGlanceAdapter) as unknown as Record<string | symbol, unknown>)[k],
});

export const subscribeGlance: GlanceAdapter["subscribe"] = (l) => adapter.subscribe(l);
export const getGlance: GlanceAdapter["getGlance"] = (s) => adapter.getGlance(s);
export { getPreviewScope, setPreviewScope, subscribePreviewScope } from "./mock";
