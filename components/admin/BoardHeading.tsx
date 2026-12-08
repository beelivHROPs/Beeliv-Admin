"use client";

/**
 * Page title for the approved desktop boards (lead 2026-12-08): title, one-line lead and the page's actions on the
 * right. Phones keep the usual PageHeading exactly as before (the phone top bar names the page there).
 * `phoneRight` is what phones show on the right; leave it out to show nothing there.
 */
import type { ReactNode } from "react";
import { PAGE_TITLE, PageHeading } from "@/components/applicant/primitives";

export function BoardHeading({ title, lead, right, phoneRight }: { title: string; lead?: string; right?: ReactNode; phoneRight?: ReactNode }) {
  return (
    <>
      <div className="min-[768px]:hidden">
        <PageHeading title={title} right={phoneRight} />
      </div>
      <div className="ad-bhead hidden min-[768px]:flex">
        <div className="min-w-0">
          <h1 className={PAGE_TITLE}>{title}</h1>
          {lead ? <p className="ad-bhead-lead">{lead}</p> : null}
        </div>
        {right ? <div className="ad-bhead-actions">{right}</div> : null}
      </div>
    </>
  );
}
