/** ClientRequestsService: the single door the hooks use. Adds NO business rules. To go live: change the one `adapter` line. */
import type { ClientRequestsAdapter } from "./adapter";
import type { RequestsPage } from "./types";
import { mockClientRequestsAdapter } from "./mock";
import { teamAccessMode } from "../team-access/mode";

/**
 * No backend yet: real client staff requests live in the Inbox ("workforce-request" cases). On a live site this
 * sample fixture must never be reached, so every read returns nothing and every write is refused.
 */
const empty = (): RequestsPage => ({ rows: [], total: 0, tabCounts: { new: 0, "in-progress": 0, fulfilled: 0, closed: 0 }, facets: { clients: [] }, workspaceEmpty: true });
const refuse = () => Promise.reject(new Error("Client requests are handled in the Inbox."));
const liveEmpty: ClientRequestsAdapter = {
  subscribe: () => () => {},
  listRequests: () => Promise.resolve(empty()),
  getRequest: () => Promise.resolve(null),
  assignRequest: refuse,
  acknowledgeRequest: refuse,
  markFulfilled: refuse,
  declineRequest: refuse,
};
const adapter: ClientRequestsAdapter = new Proxy({} as ClientRequestsAdapter, {
  get: (_t, k) => ((teamAccessMode() === "live" ? liveEmpty : mockClientRequestsAdapter) as unknown as Record<string | symbol, unknown>)[k],
});

export const subscribeClientRequests: ClientRequestsAdapter["subscribe"] = (l) => adapter.subscribe(l);
export const listRequests: ClientRequestsAdapter["listRequests"] = (q) => adapter.listRequests(q);
export const getRequest: ClientRequestsAdapter["getRequest"] = (id) => adapter.getRequest(id);
export const assignRequest: ClientRequestsAdapter["assignRequest"] = (id, i) => adapter.assignRequest(id, i);
export const acknowledgeRequest: ClientRequestsAdapter["acknowledgeRequest"] = (id) => adapter.acknowledgeRequest(id);
export const markFulfilled: ClientRequestsAdapter["markFulfilled"] = (id, i) => adapter.markFulfilled(id, i);
export const declineRequest: ClientRequestsAdapter["declineRequest"] = (id, i) => adapter.declineRequest(id, i);
