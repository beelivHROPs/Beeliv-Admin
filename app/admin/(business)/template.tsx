import { ViewTransition } from "react";

/**
 * Re-mounts on every page change inside the Admin menu, so each page slides in (lead 2026-12-30, "Slide in"; CSS:
 * "Page navigation" in app/applicant/applicant.css). The template one level up only re-mounts when entering or
 * leaving this area (sign-in, invite, setup), because this area's layout sits between them.
 */
export default function AdminPageTemplate({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="ap-nav-in" exit="ap-nav-out" default="none">
      <div className="ap-page">{children}</div>
    </ViewTransition>
  );
}
