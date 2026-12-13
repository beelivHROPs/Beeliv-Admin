"use client";

/**
 * A staff member's bank account number on the payroll detail page, shown in full.
 * Lead 2026-12-13: Admin sees staff account details; only NIN is treated as sensitive (masked, reveal with reason).
 */
export function PayrollBankCell({ accountNumber }: { accountNumber: string }) {
  return <span className="font-mono text-[14px] tracking-wider whitespace-nowrap text-(--ap-ink) tabular-nums">{accountNumber}</span>;
}
