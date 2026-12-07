/**
 * LIVE job templates (docs/contracts/job-templates.sql). Live starts empty (no samples). The database checks role
 * (HR Manager and Head of Operations write), shape, unique names and revision; the journey is also checked here first so
 * the editor shows the same field messages as the preview.
 */
import { RestrictedError, type AdapterEvent } from "../adapter";
import { validateJourney } from "@/lib/journeys/types";
import type { JourneyTemplatesAdapter } from "./adapter";
import { TemplateValidationError, type JourneyTemplate, type TemplateFieldErrors, type TemplateInput } from "./types";

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {});
const listeners = new Set<(e: AdapterEvent) => void>();
const emit = () => listeners.forEach((l) => l("reset"));
const revisions = new Map<string, number>();

async function call(action: string, body: Rec): Promise<Rec> {
  const res = await fetch(`/api/admin/job-templates/${action}`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {
    throw new Error("We couldn't reach Beeliv. Check your connection and try again.");
  });
  const j = rec(await res.json().catch(() => null));
  if (j.ok === true) return j;
  if (["no_access", "unauthenticated", "mfa_required"].includes(String(j.reason))) throw new RestrictedError("Only Operations and the HR Manager can manage job templates.");
  if (j.reason === "name_taken") throw new TemplateValidationError({ name: "Another template already has that name." });
  if (j.reason === "stale") throw new Error("Someone else changed this template. Reload the page and try again.");
  if (j.reason === "not_found") throw new Error("Template not found");
  if (j.reason === "invalid_request") throw new Error("Check the template and try again.");
  throw new Error("This could not be saved. Please try again.");
}

function toTemplate(v: unknown): JourneyTemplate {
  const t = rec(v);
  const id = String(t.id ?? "");
  if (Number.isSafeInteger(t.revision)) revisions.set(id, t.revision as number);
  const docs = rec(t.documents);
  return {
    id, name: String(t.name ?? ""), description: String(t.description ?? ""), archived: t.archived === true, sample: false,
    updatedAt: String(t.updatedAt ?? ""), updatedBy: String(t.updatedBy ?? ""),
    journey: (Array.isArray(t.journey) ? t.journey : []) as JourneyTemplate["journey"],
    documents: { atApplication: Array.isArray(docs.atApplication) ? (docs.atApplication as string[]) : [], afterSelection: Array.isArray(docs.afterSelection) ? (docs.afterSelection as string[]) : [] },
    screeningQuestions: (Array.isArray(t.screeningQuestions) ? t.screeningQuestions : []) as JourneyTemplate["screeningQuestions"],
    testFormId: typeof t.testFormId === "string" && t.testFormId ? t.testFormId : undefined,
    about: typeof t.about === "string" && t.about ? t.about : undefined,
  };
}

function check(input: TemplateInput) {
  const e: TemplateFieldErrors = {};
  const name = input.name.trim();
  if (!name) e.name = "Enter a name for the template.";
  else if (name.length > 60) e.name = "Keep the name under 60 characters.";
  Object.assign(e, validateJourney(input.journey));
  if (input.screeningQuestions.some((q) => !q.text.trim())) e.questions = "Write each screening question, or remove the empty one.";
  if (Object.keys(e).length) throw new TemplateValidationError(e);
}

const payload = (input: TemplateInput) => ({
  name: input.name.trim(), description: input.description.trim(),
  content: {
    journey: input.journey, documents: input.documents,
    screeningQuestions: input.screeningQuestions.filter((q) => q.text.trim()).map((q) => ({ ...q, text: q.text.trim() })),
    ...(input.testFormId ? { testFormId: input.testFormId } : {}), ...(input.about?.trim() ? { about: input.about.trim() } : {}),
  },
});

async function write(op: string, id: string | null, input: Rec | null): Promise<JourneyTemplate> {
  const j = await call("write", { op, id, revision: id ? (revisions.get(id) ?? null) : null, input });
  emit();
  return toTemplate(j.item);
}

export const liveJourneyTemplatesAdapter: JourneyTemplatesAdapter = {
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  async listTemplates() {
    const j = await call("list", {});
    return (Array.isArray(j.items) ? j.items : []).map(toTemplate);
  },
  async getTemplate(id) {
    return (await this.listTemplates()).find((t) => t.id === id) ?? null;
  },
  async createTemplate(input) {
    check(input);
    return write("create", null, payload(input));
  },
  async updateTemplate(id, input) {
    check(input);
    return write("update", id, payload(input));
  },
  duplicateTemplate: (id) => write("duplicate", id, null),
  setArchived: (id, archived) => write(archived ? "archive" : "restore", id, null),
};
