/**
 * Date and time handling for events, shared by the public page, the edit page
 * and the calendar file. Dates are calendar dates (YYYY-MM-DD) and are always
 * formatted in UTC so no timezone can shift them a day. Times, when an event
 * has them, are wall-clock times in the event's own time zone.
 */

// ── Time zones ───────────────────────────────────────────────────────────────

export const DEFAULT_TIME_ZONE = "America/Los_Angeles";

export const EVENT_TIME_ZONES: { value: string; label: string }[] = [
  { value: "America/Los_Angeles", label: "Pacific" },
  { value: "America/Denver", label: "Mountain" },
  { value: "America/Phoenix", label: "Arizona" },
  { value: "America/Chicago", label: "Central" },
  { value: "America/New_York", label: "Eastern" },
  { value: "America/Anchorage", label: "Alaska" },
  { value: "Pacific/Honolulu", label: "Hawaii" },
  { value: "Europe/London", label: "UK" },
];

export function isEventTimeZone(z: string): boolean {
  return EVENT_TIME_ZONES.some(t => t.value === z);
}

// ── Dates ────────────────────────────────────────────────────────────────────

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

/** "20270314" from "2027-03-14". */
export function compactDate(ymd: string): string {
  return ymd.replaceAll("-", "");
}

/** The day after a YYYY-MM-DD date. Calendar all-day events end exclusively. */
export function dayAfter(ymd: string): string {
  const x = d(ymd);
  x.setUTCDate(x.getUTCDate() + 1);
  return x.toISOString().slice(0, 10);
}

// ── Times ────────────────────────────────────────────────────────────────────

/** "14:30" or "14:30:00" → "2:30 PM"; "10:00" → "10 AM". */
export function formatTime(t: string): string {
  const [h, m] = t.slice(0, 5).split(":").map(Number);
  const suffix = h < 12 ? "AM" : "PM";
  const h12 = h % 12 || 12;
  return m === 0 ? `${h12} ${suffix}` : `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** "PDT", "MST", "GMT" — the zone's short name on that date, so daylight time is right. */
export function zoneAbbr(ymd: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" }).formatToParts(d(ymd));
  return parts.find(p => p.type === "timeZoneName")?.value ?? "";
}

/** "10 AM – 2 PM PDT", "10 AM PDT", or "" for an all-day event. */
export function formatEventTimes(e: {
  starts_on: string;
  start_time: string | null;
  end_time: string | null;
  time_zone: string;
}): string {
  if (!e.start_time) return "";
  const zone = zoneAbbr(e.starts_on, e.time_zone || DEFAULT_TIME_ZONE);
  const range = e.end_time ? `${formatTime(e.start_time)} – ${formatTime(e.end_time)}` : formatTime(e.start_time);
  return zone ? `${range} ${zone}` : range;
}

/** Milliseconds a zone is ahead of UTC at a given instant. */
function zoneOffsetMs(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant));
  const get = (t: string) => Number(parts.find(p => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - instant;
}

/** The exact instant of a wall-clock time in a zone, daylight saving included. */
export function zonedTimeToUtc(ymd: string, hhmm: string, timeZone: string): Date {
  const [y, mo, da] = ymd.split("-").map(Number);
  const [h, mi] = hhmm.slice(0, 5).split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, da, h, mi);
  let instant = guess - zoneOffsetMs(guess, timeZone);
  // A second pass settles times near a daylight-saving change.
  instant = guess - zoneOffsetMs(instant, timeZone);
  return new Date(instant);
}

/** "20270314T170000Z" */
function utcStamp(x: Date): string {
  return x.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

const HOUR = 60 * 60 * 1000;

/**
 * The calendar span of an event.
 *
 * All-day when there is no start time. With one, it runs from the start time
 * on the first day to the end time on the last day. With no end time it lasts
 * one hour on a single day, or to the end of the last day on a multi-day event.
 */
export function eventSpan(e: {
  starts_on: string;
  ends_on: string | null;
  start_time: string | null;
  end_time: string | null;
  time_zone: string;
}): { allDay: true; start: string; end: string } | { allDay: false; start: string; end: string } {
  const last = e.ends_on ?? e.starts_on;
  if (!e.start_time) {
    return { allDay: true, start: compactDate(e.starts_on), end: compactDate(dayAfter(last)) };
  }
  const zone = e.time_zone || DEFAULT_TIME_ZONE;
  const start = zonedTimeToUtc(e.starts_on, e.start_time, zone);
  let end: Date;
  if (e.end_time) end = zonedTimeToUtc(last, e.end_time, zone);
  else if (e.ends_on) end = zonedTimeToUtc(last, "23:59", zone);
  else end = new Date(start.getTime() + HOUR);
  if (end <= start) end = new Date(start.getTime() + HOUR);
  return { allDay: false, start: utcStamp(start), end: utcStamp(end) };
}

/** A Google Calendar "add event" link. */
export function googleCalendarUrl(e: {
  title: string;
  starts_on: string;
  ends_on: string | null;
  start_time: string | null;
  end_time: string | null;
  time_zone: string;
  location: string;
  details: string;
  url: string;
}): string {
  const span = eventSpan(e);
  const description = [e.details, e.url].filter(Boolean).join("\n\n");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: e.title,
    dates: `${span.start}/${span.end}`,
  });
  if (!span.allDay) params.set("ctz", e.time_zone || DEFAULT_TIME_ZONE);
  if (e.location) params.set("location", e.location);
  if (description) params.set("details", description);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
