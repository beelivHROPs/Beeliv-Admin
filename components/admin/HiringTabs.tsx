"use client";

/**
 * Hiring stage tabs (lead 2026-12-08, approved "Recruitment" boards). The sidebar shows ONE "Jobs" link, so every
 * hiring stage is one tap away here instead: a white bar of tabs above the page title on each stage's list page.
 * Hidden on detail pages (except a job's own page, where Jobs stays selected) and for stages this role cannot open.
 */
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { motion } from "motion/react";

type Stage = { label: string; href: string; on: (path: string, stage: string | null) => boolean };

const TALENT = "talent-pool";
const STAGES: Stage[] = [
  { label: "Jobs", href: "/admin/jobs", on: (p) => p === "/admin/jobs" || (/^\/admin\/recruitment\/vacancies\/[^/]+$/.test(p) && !/\/(new|settings)$/.test(p)) || p === "/admin/recruitment/vacancies" || p === "/admin/recruitment/shortlisting" },
  { label: "Applicants", href: "/admin/recruitment/applicants", on: (p, s) => p === "/admin/recruitment/applicants" && s !== TALENT },
  { label: "Interviews", href: "/admin/recruitment/interviews", on: (p) => p === "/admin/recruitment/interviews" },
  { label: "Tests", href: "/admin/recruitment/tests", on: (p) => p === "/admin/recruitment/tests" || p === "/admin/recruitment/assessments" },
  { label: "Client review", href: "/admin/recruitment/client-review", on: (p) => p === "/admin/recruitment/client-review" },
  { label: "Offers", href: "/admin/recruitment/offers", on: (p) => p === "/admin/recruitment/offers" },
  { label: "Documentation", href: "/admin/recruitment/documentation", on: (p) => p === "/admin/recruitment/documentation" },
  { label: "Talent pool", href: `/admin/recruitment/applicants?stage=${TALENT}`, on: (p, s) => (p === "/admin/recruitment/applicants" && s === TALENT) || p === "/admin/recruitment/talent-pool" },
  // Lead 2026-12-19: where HR sets each job's recruitment process (job templates); was only under Setup > Lists & Rules.
  { label: "Recruitment process", href: "/admin/lists/job-templates", on: (p) => p === "/admin/lists/job-templates" },
];

export function HiringTabs({ canOpen }: { canOpen: (href: string) => boolean }) {
  const path = usePathname().replace(/\/+$/, "");
  const stage = useSearchParams().get("stage");
  const current = STAGES.find((s) => s.on(path, stage));
  if (!current) return null;
  const shown = STAGES.filter((s) => s === current || canOpen(s.href.split("?")[0]));
  return (
    <nav aria-label="Hiring stages" className="ad-hiring mb-5 max-[767px]:-mx-3 max-[767px]:mb-3 max-[767px]:px-3">
      <div className="inline-flex max-w-full gap-1 overflow-x-auto rounded-[18px] border border-(--ap-line) bg-(--ap-surface) p-[5px] [scrollbar-width:none]">
        {shown.map((s) => {
          const on = s === current;
          return (
            <Link
              key={s.label}
              href={s.href}
              aria-current={on ? "page" : undefined}
              className={`relative inline-flex h-[34px] shrink-0 items-center rounded-[13px] px-3.5 text-[13.5px] font-bold whitespace-nowrap transition-colors ${on ? "text-white" : "text-(--ap-ink-2) hover:bg-(--ap-line-2)"}`}
            >
              {on ? <motion.span layoutId="ad-hiring-pill" transition={{ type: "spring", stiffness: 520, damping: 40 }} className="absolute inset-0 rounded-[13px] bg-(--admin-primary,#8b2252)" aria-hidden="true" /> : null}
              <span className="relative">{s.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
