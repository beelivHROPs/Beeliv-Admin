/**
 * LIVE Ops Activity: "who did what", newest first, from the history the apps already record (ops_activity_list; Head of
 * Operations only). Read only. Filters, search and date range run here over the last 90 days (at most 500 events).
 */
import type { ActivityAction, ActivityEntityType, ActivityEvent, ActivityPage, OpsActivityAdapter } from "./activity-types";
import { opsInsights, rec, str } from "./insights-api";

const ENTITY: Record<string, ActivityEntityType> = { application: "application", offer: "offer", vacancy: "vacancy", org: "client", hr: "hr", request: "request", leave: "leave", sop: "sop", staffdoc: "document", payroll: "payroll", schedule: "schedule" };
function actionOf(raw: string): ActivityAction {
  const a = raw.toLowerCase();
  if (/sent_back|sent-back|return|resubmission|new_copy/.test(a)) return "sent-back";
  if (/declin|reject|not_selected|not-selected|not_suitable|refus/.test(a)) return "rejected";
  if (/approv|accept/.test(a)) return "approved";
  if (/verif/.test(a)) return "verified";
  if (/invit/.test(a)) return "invited";
  if (/assign|place|confirm/.test(a)) return "assigned";
  if (/publish/.test(a)) return "published";
  if (/sent|send|share|resend|message/.test(a)) return "sent";
  if (/withdraw|cancel|clos|archiv|end|remov|delet/.test(a)) return "closed";
  if (/creat|submit|request|apply|upload|add|insert|new/.test(a)) return "created";
  return "updated";
}
const human = (v: unknown) => (str(v) ? str(v).replace(/[_-]+/g, " ") : null);

let cache: { at: number; rows: ActivityEvent[] } | null = null;
async function load(): Promise<ActivityEvent[]> {
  if (cache && Date.now() - cache.at < 15_000) return cache.rows;
  const j = await opsInsights("activity");
  const rows = (Array.isArray(j.items) ? j.items : []).map((raw): ActivityEvent => {
    const r = rec(raw);
    const action = str(r.action).split(":")[0];
    return {
      id: str(r.id), reference: "", at: str(r.at), actorId: str(r.actorId), actorName: str(r.actorName) || "System", actorRole: str(r.actorRole) || "Beeliv",
      action: actionOf(action), entityType: ENTITY[str(r.source)] ?? "client", entityLabel: str(r.label), entityHref: str(r.href) || null,
      before: human(r.before), after: human(r.after), note: str(r.note) || null, sensitive: r.sensitive === true,
    };
  });
  cache = { at: Date.now(), rows };
  return rows;
}

export const liveOpsActivityAdapter: OpsActivityAdapter = {
  async listActivity(q): Promise<ActivityPage> {
    const all = await load();
    const since = q.range === "today" ? new Date(new Date().setHours(0, 0, 0, 0)).getTime() : q.range === "7d" ? Date.now() - 7 * 86_400_000 : q.range === "30d" ? Date.now() - 30 * 86_400_000 : 0;
    const s = q.search.trim().toLowerCase();
    const rows = all.filter((e) => (!q.action || e.action === q.action) && (!q.actorId || e.actorId === q.actorId) && (!q.entityType || e.entityType === q.entityType)
      && (!since || Date.parse(e.at) >= since) && (!s || [e.actorName, e.entityLabel, e.note ?? ""].some((v) => v.toLowerCase().includes(s))));
    const actors = [...new Map(all.filter((e) => e.actorId).map((e) => [e.actorId, e.actorName])).entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
    return { rows, total: rows.length, facets: { actors }, workspaceEmpty: all.length === 0 };
  },
};
