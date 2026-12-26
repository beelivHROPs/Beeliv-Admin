import { notFound } from "next/navigation";

/**
 * An address inside /admin that is not a real page shows this app's own "page not found" screen (its not-found.tsx),
 * not the public website's 404 (lead 2026-12-25: "404 should only appear when someone searches for a page that doesn't
 * exist"). Real pages always win over this catch-all; links inside the app must never point here.
 */
export default function MissingPage() {
  notFound();
}
