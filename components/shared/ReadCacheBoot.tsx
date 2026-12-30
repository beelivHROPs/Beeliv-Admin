"use client";

import { installReadCache } from "@/lib/shared/read-cache";

// Installed as soon as the app's code loads in the browser (before any page asks for data). Mounted once in app/layout.tsx.
installReadCache();

export function ReadCacheBoot() {
  return null;
}
