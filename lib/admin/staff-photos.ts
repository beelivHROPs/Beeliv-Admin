"use client";

/**
 * Staff profile pictures in the Admin app (POST /api/admin/staff-photos). LIVE only: the same server-decided switch the
 * staff records use (lib/admin/org-records/mode.ts). In mock/prototype mode nothing is fetched and avatars stay as before.
 */
import { createPhotoStore, fetchPhotoIndex, usePhotoLookup, type PhotoLookup } from "../shared/staff-photos";
import { orgRecordsMode } from "./org-records/mode";

const store = createPhotoStore(() => fetchPhotoIndex("/api/admin/staff-photos"));

/** photoFor({ personId?, reference?, placementId? }) -> signed link or null. `wanted` = false never fetches. */
export function useAdminStaffPhotos(wanted = true): PhotoLookup {
  return usePhotoLookup(store, wanted && orgRecordsMode() === "live");
}
