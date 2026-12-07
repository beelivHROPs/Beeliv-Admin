/**
 * LIVE Ops Setup checklist: each step's done / needs-attention comes from real records (ops_setup_status; Head of Operations
 * only). Same eight sections as the approved design; each links to the page where it is done. Steps with nothing to decide
 * on live (roles are fixed by the access design) are plain links marked done. Setup sub-forms are preview-only: on live
 * their routes forward to the real page (app/admin/(business)/ops/setup/[section]/page.tsx).
 */
import type { OpsSetupAdapter } from "./setup-adapter";
import type { SetupOverview, SetupSectionSummary } from "./setup-types";
import { opsInsights } from "./insights-api";

const notHere = async (): Promise<never> => {
  throw new Error("This is set on its own page.");
};
const n = (v: unknown) => (typeof v === "number" ? v : 0);
const plural = (c: number, one: string, many = `${one}s`) => `${c} ${c === 1 ? one : many}`;

export const liveOpsSetupAdapter: OpsSetupAdapter = {
  subscribe: () => () => {},
  async getOverview(): Promise<SetupOverview> {
    const f = await opsInsights("setup");
    const without = n(f.clientsWithoutHr), team = n(f.adminTeam);
    const sections: SetupSectionSummary[] = [
      { id: "company", title: "Company profile", description: "The office address and RC number on offer letters.", status: f.letterAddress === true ? "done" : "attention",
        note: f.letterAddress === true ? "Office address set for offer letters." : "Add the office address in Settings, Offer letter details.", href: "/admin/settings", unconfirmed: false, group: "company" },
      { id: "branding", title: "Your signature", description: "Drawn once and printed on every offer letter you send.", status: f.mySignature === true ? "done" : "attention",
        note: f.mySignature === true ? "Your signature is saved." : "Draw your signature in Settings, My signature.", href: "/admin/settings", unconfirmed: false, group: "company" },
      { id: "roles", title: "Roles and who can do what", description: "HR Officer, HR Manager and Head of Operations.", status: "done", note: "Fixed by the access design.", href: "/admin/team-access", unconfirmed: false, group: "people" },
      { id: "invitations", title: "Team and invitations", description: "Invite HR and set who covers which client.", status: team > 1 && without === 0 ? "done" : "attention",
        note: without > 0 ? `${plural(without, "client")} without an HR in charge.` : `${plural(team, "team member")} in Admin.`, href: without > 0 ? "/admin/ops/hr-coverage" : "/admin/team-access", unconfirmed: false, group: "people" },
      { id: "agreements", title: "Agreements and policies", description: "The wording people read and accept.", status: n(f.agreements) > 0 ? "done" : "attention",
        note: n(f.agreements) > 0 ? `${plural(n(f.agreements), "document")} published.` : "Nothing published yet.", href: "/admin/policies", unconfirmed: false, group: "people" },
      { id: "approvals", title: "Jobs and job settings", description: "Departments and job types, then the first job.", status: f.jobSettingsPublished === true && n(f.publishedJobs) > 0 ? "done" : "attention",
        note: f.jobSettingsPublished !== true ? "Publish departments and job types in Jobs, Job settings." : n(f.publishedJobs) > 0 ? `${plural(n(f.publishedJobs), "job")} published.` : "Publish the first job.",
        href: "/admin/jobs", unconfirmed: false, group: "work" },
      { id: "lists", title: "Lists and rules", description: "Departments, roles, stages and other pick-lists.", status: f.listsStarted === true ? "done" : "attention",
        note: f.listsStarted === true ? "Lists saved." : "Add Beeliv's lists.", href: "/admin/lists", unconfirmed: false, group: "work" },
      { id: "notifications", title: "Emails", description: "Every bell is also emailed.", status: f.emailsOn === true ? "done" : "attention",
        note: f.emailsOn === true ? "Emails are on for everyone." : f.emailsTestMode === true ? "Emails are in test mode." : "Emails are off.", href: "/admin/settings", unconfirmed: false, group: "work" },
    ];
    const doneCount = sections.filter((s) => s.status === "done").length;
    return { sections, doneCount, total: sections.length, nextId: sections.find((s) => s.status === "attention")?.id ?? null };
  },
  getSection: notHere,
  saveSection: notHere,
  getRoles: async () => [],
} as unknown as OpsSetupAdapter;
