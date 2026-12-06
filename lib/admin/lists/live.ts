/**
 * LIVE Lists & Rules: Beeliv's own lists, kept in the database (docs/contracts/admin-lists.sql) instead of the browser.
 * Live starts empty (no samples). One revision for the whole set: a stale save is refused so nobody overwrites a colleague.
 * Editing is checked by the database (HR Manager and Head of Operations).
 */
import { RestrictedError } from "../adapter";
import type { ListsAdapter } from "./adapter";
import { replaceLists } from "./store";
import type { ListsData } from "./types";

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
let revision = 0;

async function call(action: string, body: Rec): Promise<Rec> {
  const res = await fetch(`/api/admin/lists/${action}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {
    throw new Error("We couldn't reach Beeliv. Check your connection and try again.");
  });
  const j = rec(await res.json().catch(() => null));
  if (j.ok === true) return j;
  if (["no_access", "unauthenticated", "mfa_required"].includes(String(j.reason))) throw new RestrictedError();
  if (j.reason === "stale") throw new Error("Someone else changed these lists. Reload the page to see their changes, then try again.");
  throw new Error("This could not be saved. Please try again.");
}

export const liveListsAdapter: ListsAdapter = {
  async load() {
    const j = await call("get", {});
    revision = Number.isSafeInteger(j.revision) ? (j.revision as number) : 0;
    replaceLists(rec(j.data) as Partial<ListsData>);
  },
  async save(next: ListsData) {
    const j = await call("save", { data: next, revision });
    revision = Number.isSafeInteger(j.revision) ? (j.revision as number) : revision + 1;
  },
};
