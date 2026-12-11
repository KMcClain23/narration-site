/**
 * Date-only (YYYY-MM-DD) formatting for events, shared by the public page and
 * the edit page. Formatted in UTC on purpose: these are calendar dates, not
 * moments, so no timezone may shift them a day.
 */

function d(ymd: string): Date {
  return new Date(`${ymd}T12:00:00Z`);
}

const fmt = (ymd: string, opts: Intl.DateTimeFormatOptions) =>
  d(ymd).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });

/** "Mar 14, 2027", "Mar 14 – 16, 2027", "Mar 30 – Apr 2, 2027", "Dec 30, 2026 – Jan 2, 2027". */
export function formatEventDates(starts: string, ends: string | null): string {
  if (!ends || ends === starts) return fmt(starts, { month: "short", day: "numeric", year: "numeric" });
  const [sy, sm] = starts.split("-");
  const [ey, em] = ends.split("-");
  if (sy !== ey) {
    return `${fmt(starts, { month: "short", day: "numeric", year: "numeric" })} – ${fmt(ends, { month: "short", day: "numeric", year: "numeric" })}`;
  }
  if (sm !== em) {
    return `${fmt(starts, { month: "short", day: "numeric" })} – ${fmt(ends, { month: "short", day: "numeric" })}, ${sy}`;
  }
  return `${fmt(starts, { month: "short", day: "numeric" })} – ${fmt(ends, { day: "numeric" })}, ${sy}`;
}

/** Badge parts for the calendar tile: "MAR" and "14". */
export function eventBadge(starts: string): { month: string; day: string } {
  return {
    month: fmt(starts, { month: "short" }).toUpperCase(),
    day: String(Number(starts.slice(8, 10))),
  };
}

/** Whether an event has not finished yet, given today's date as YYYY-MM-DD. */
export function isUpcoming(starts: string, ends: string | null, today: string): boolean {
  return (ends ?? starts) >= today;
}
