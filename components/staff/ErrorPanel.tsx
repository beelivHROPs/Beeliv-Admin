"use client";

import { useState } from "react";
import { lastLoadFailure, lastLoadFailureCause } from "@/lib/shared/load-failure";
import { usePathname } from "next/navigation";
import { causeCopy, ErrorArtState } from "@/components/shared/ErrorArtState";

const DEFAULT_TEXT = "Check your connection and try again. Nothing on your account has changed.";

/**
 * "Couldn't load" state for every Admin page: the illustrated ErrorArtState (components/shared/ErrorArtState.tsx,
 * like the in-app 404) with one Try again button, on phones and desktop (lead 2026-12-27). The picture and the
 * description follow the cause the data hook recorded (lib/shared/load-failure.ts): no connection, session ended,
 * no access, authenticator code, too many attempts, not switched on, or a general failure.
 */
export function ErrorPanel({ title, retry }: { title: string; retry: () => void }) {
  // Read once when the panel appears: it belongs to the failure that made it appear.
  const [noted] = useState(() => lastLoadFailure());
  const [cause] = useState(() => lastLoadFailureCause());
  // A specific cause gets its own title and line (offline, session ended, no access...); otherwise the page's own.
  const pathname = usePathname() ?? "/";
  const specific = causeCopy(cause, pathname);
  if (specific) return <ErrorArtState title={specific.title} text={specific.text} onRetry={retry} cause={cause} action={specific.action} />;
  return <ErrorArtState title={title} text={noted ? `${noted} Nothing on your account has changed.` : DEFAULT_TEXT} onRetry={retry} cause={cause} />;
}
