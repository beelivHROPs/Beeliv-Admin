import { redirect } from "next/navigation";

/**
 * Any address inside /admin that is not a real page (an old or mistyped link) goes back to the app's home instead of
 * showing a 404 (lead 2026-12-25: "i dont want the 404 page showing in apps randomly").
 * Real pages always win over this catch-all; a record that no longer exists is handled on its own page.
 */
export default function MissingPage() {
  redirect("/admin");
}
