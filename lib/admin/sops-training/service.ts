/**
 * ContentService: the single door the hooks use. Delegates to the active
 * adapter and adds NO business rules. To go live: change the one `adapter` line.
 */
import type { ContentAdapter } from "./adapter";
import { deleteSop, liveContentAdapter } from "./live";
import { mockContentAdapter } from "./mock";
import { teamAccessMode } from "../team-access/mode";

/** True on live deployments (real SOPs, links only; Training and Agreements have no backend yet). */
export const contentIsLive = () => teamAccessMode() === "live";
const adapter: ContentAdapter = new Proxy({} as ContentAdapter, {
  get: (_t, k) => ((contentIsLive() ? liveContentAdapter : mockContentAdapter) as unknown as Record<string | symbol, unknown>)[k],
});

export const subscribeContent: ContentAdapter["subscribe"] = (l) => adapter.subscribe(l);
export const getConfig: ContentAdapter["getConfig"] = () => adapter.getConfig();
export const listContent: ContentAdapter["list"] = (q) => adapter.list(q);
export const getContent: ContentAdapter["get"] = (id) => adapter.get(id);
export const createContent: ContentAdapter["create"] = (i, n) => adapter.create(i, n);
export const updateContent: ContentAdapter["update"] = (id, i, n) => adapter.update(id, i, n);
export const performContent: ContentAdapter["perform"] = (id, i) => adapter.perform(id, i);
/** Permanent delete: live SOPs only (the sample store has no delete; canDelete is never set there). */
export const deleteContentForever = (id: string): Promise<void> => (contentIsLive() ? deleteSop(id) : Promise.reject(new Error("not_live")));
