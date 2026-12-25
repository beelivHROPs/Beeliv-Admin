import { AreaError } from "@/components/shared/AreaError";

// Admin "page not found" inside the signed-in frame (header + bottom nav), for notFound() thrown by any page in this group
// and for addresses that match no page ([...missing]). Ops users get the Ops colours from the frame automatically.
export default function AdminAppNotFound() {
  return <AreaError kind="not-found" homeHref="/admin" inShell />;
}
