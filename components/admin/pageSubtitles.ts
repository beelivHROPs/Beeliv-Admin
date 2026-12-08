/**
 * One-line page subtitles from the approved Admin boards (lead 2026-12-08). Keyed by page title; shown on Admin
 * desktop/tablet only (PageHeading / AdminPageHeader render them inside .admin-theme). Phones keep the title alone.
 */
export const ADMIN_SUBTITLES: Record<string, string> = {
  Announcements: "News for staff and clients.",
  Applicants: "Who applied, where they are and what they need from you.",
  "Client review": "Candidates you send to a client before an offer.",
  "Clients & outlets": "The businesses you look after.",
  Clients: "The businesses you look after.",
  Documentation: "Documents people need before they start. You review, they upload.",
  Interviews: "Booked interviews and the ones still waiting for an outcome.",
  "Invite client": "You set the business details. The client’s contact gets an email and finishes only their own account.",
  "Invite staff": "Add the basics. They get an email, set a password and fill in the rest themselves.",
  "Invite team member": "For people who work at Beeliv. They only see the clients you give them.",
  Jobs: "Open roles for your clients and how far each one has got.",
  Offers: "Offer letters out, waiting and accepted.",
  Payroll: "What clients owe and what has been paid.",
  Reports: "Pick a report to see the detail and download it.",
  Settings: "Your account, security and how Beeliv contacts you.",
  "Staff directory": "Everyone working at your clients right now.",
  People: "Staff, applicants and the talent pool in one place.",
  "Talent pool": "Good people who didn’t get a role yet.",
  "Team & Access": "Who on the Beeliv team can sign in, and what they can see.",
  "Tests & forms": "Tests for applicants and appraisal forms for staff.",
  Warnings: "Formal records, following Beeliv HR policy.",
  Leave: "Time off requests and who is away.",
  Attendance: "Who is in today, who is late and what needs a correction.",
  Scheduling: "Shifts for each outlet, week by week.",
  Assignments: "Who works where, and since when.",
  Documents: "Staff documents to check, and what is still missing.",
  "SOPs & Training": "What staff must read and complete, and who has.",
  "HR coverage": "Which HR officer looks after each client.",
  "Inbox / Requests": "Requests and messages that need you.",
  Calendar: "Interviews, starts, leave and deadlines in one view.",
};

/** Subtitle line classes: hidden everywhere except Admin at 768px and up. */
export const ADMIN_SUBTITLE_CLASS = "mt-1.5 hidden text-[14.5px] text-(--ap-muted) [.admin-theme_&]:min-[768px]:block";
