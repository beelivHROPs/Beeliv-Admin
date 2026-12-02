/** Which leave types use the annual allowance (docs/contracts/leave-balance-types.sql decides; this only explains it on screen). */
export const usesAnnualLeave = (type: string): boolean => type === "Annual leave" || type === "Personal leave" || type === "Other";

/** Calendar days, both ends included. 0 when the dates are missing or out of order. */
export function leaveDays(start: string, end: string): number {
  const a = Date.parse(`${start}T00:00:00Z`), b = Date.parse(`${end}T00:00:00Z`);
  return Number.isNaN(a) || Number.isNaN(b) || b < a ? 0 : Math.round((b - a) / 86_400_000) + 1;
}
export const daysWord = (n: number): string => `${n} ${n === 1 ? "day" : "days"}`;
