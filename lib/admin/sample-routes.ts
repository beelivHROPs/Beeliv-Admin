/**
 * Which Admin pages read REAL data in a live deployment, and which still show built-in sample data.
 * Pure, no imports, so it can be unit-tested. Used by components/admin/SampleDataBanner.tsx.
 *
 * Lead decision 2026-11-13: sample pages stay visible on the live site, each clearly labelled
 * "Preview. Sample data, nothing here is saved." Anything NOT listed as real counts as sample, so a
 * newly added page fails safe (labelled) until its live adapter exists. When a module goes live, add
 * its routes here.
 */
const REAL_PREFIXES = [
  "/admin/people", // Live People: real Applicants (submitted applications) and the real Staff directory only.
  "/admin/recruitment/applicants", // Applicant 360 on a real submitted application (lib/admin/applicants/live.ts)
  "/admin/recruitment/shortlisting", // live: the page itself redirects to Applicants "Shortlisted" (real data); never sample
  "/admin/workforce/scheduling", // weekly rosters (workforce-shifts-attendance.sql, lib/admin/workforce/live.ts)
  "/admin/workforce/attendance", // check-ins against published shifts
  "/admin/workforce/leave", // leave requests and decisions (workforce-leave.sql)
  "/admin/workforce/warnings", // warnings and records (day2-warnings-requests.sql, part A)
  "/admin/staff", // directory, assignments, documents (org records + staff documentation, live)
  "/admin/team-access", // team and access, invitations (auth backend, live)
  "/admin/ops/clients", // Operations clients and outlets (org records, live)
  "/admin/ops/staff", // Operations staff placements (org records, live)
  // NOT "/admin/ops/assignments" (Clients & HR): HR-officer-to-client assignment has no live source yet
  // (lib/admin/ops/assignments-service.ts is fixture-only), so live shows the Coming soon screen.
  "/admin/calendar", // interviews, shifts, leave, job closing and start dates from their live modules (lib/admin/calendar/live.ts)
  "/admin/recruitment/offers", // offers (offers.sql, lib/admin/offers/live.ts)
  "/admin/sops-training", // SOPs (sops.sql, lib/admin/sops-training/live.ts); Training and Agreements stay empty on live
  "/admin/inbox", // client staff requests only (day2-warnings-requests.sql, lib/admin/inbox/live.ts); other sources stay empty
  "/admin/settings", // live shows LiveSettingsBody (signed-in profile, password, MFA, appearance); never the sample account
  "/admin/notifications", // live shows the approved empty list (no live notification source yet); never sample notifications
  "/admin/clients/payroll", // pay periods per client (payroll.sql, lib/admin/payroll/live.ts); live only, never sample figures
  "/admin/recruitment/client-review", // candidates shared with clients (candidate-admin-list.sql); rows open the applicant page
  "/admin/recruitment/documentation", // documents of applicants at the Documentation stage (lib/admin/documentation/live.ts)
  "/admin/reports", // recruitment reports over real applications, interviews, offers and jobs (lib/admin/reports/live.ts)
  "/admin/lists", // Lists & Rules: Beeliv's own lists in the database (admin-lists.sql, lib/admin/lists/live.ts)
  "/admin/ops/activity", // who did what, from the history tables (ops-activity-setup.sql, lib/admin/ops/activity-live.ts)
  "/admin/ops/setup", // setup checklist from real data; agreements read-only (lib/admin/ops/setup-live.ts, lib/admin/agreements/live.ts)
  "/admin/policies", // the current published agreements, read-only (lib/admin/agreements/live.ts)
  "/admin/ops/hr-coverage", // HR in charge per client and assigning HR (hr_coverage_list / hr_assign, lib/admin/ops/hr-coverage.ts)
  "/admin/ops/approvals", // waiting selections and offers (lib/admin/ops/live.ts); rows open the applicant / offer page
  "/admin/recruitment/tests", // tests and forms, results and marking (docs/contracts/forms.sql, lib/admin/tests/live.ts)
  "/admin/lists/job-templates", // job templates in the database (job-templates.sql, lib/admin/journey-templates/live.ts)
  "/admin/search", // live search reads only real-data sources (LIVE_SOURCES in components/admin/search/adminSearchProvider.ts)
  "/admin/add", // phone Add page: only links to the create forms the role may open, no records
  "/admin/more", // phone More page: only the role's menu links (components/admin/phone/PhoneMorePage.tsx), no records
] as const;

/** Home pages are replaced by a real "start here" page in a live deployment, so they need no banner. */
const HOMES = ["/admin", "/admin/ops"] as const;

/** Sample-only pages that sit UNDER a real prefix: they still show "Coming soon" on live (lead 2026-12-06: no demo anywhere). */
const SAMPLE_ONLY = [
] as const;

const clean = (p: string): string => p.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
const under = (path: string, prefix: string): boolean => path === prefix || path.startsWith(`${prefix}/`);

/** `interviewsLive`: the Interviews screens read real interviews (lib/admin/interviews/live.ts, recruitment-interviews-phase2.sql). */
export function isSampleAdminRoute(pathname: string, vacanciesLive = false, interviewsLive = false): boolean {
  const path = clean(pathname);
  if (!under(path, "/admin")) return false;
  if ((HOMES as readonly string[]).includes(path)) return false;
  if (SAMPLE_ONLY.some((p) => under(path, p))) return true;
  if (REAL_PREFIXES.some((p) => under(path, p))) return false;
  // Clients and outlets are live. The old sample Client Requests pages send live users to the Inbox (where real
  // client staff requests are) from their own page code, so they must not be swapped for Coming soon here.
  if (under(path, "/admin/clients")) return false;
  // The Jobs page (/admin/jobs) is the vacancy list: real once the vacancies backend is on, Coming soon before that.
  if (vacanciesLive && (under(path, "/admin/recruitment/vacancies") || under(path, "/admin/jobs"))) return false;
  // Interviews: real (or their approved empty state) once the live adapter is in use, Coming soon otherwise.
  if (interviewsLive && under(path, "/admin/recruitment/interviews")) return false;
  return true;
}
