import "server-only";

import { createHash } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isAdminRequest } from "@/lib/require-admin";
import { clientIp, rateLimit } from "@/lib/pickup-link";
import { DEFAULT_TIME_ZONE, isEventTimeZone } from "@/lib/event-dates";

/**
 * Events Dean will be at as a narrator.
 *
 * Shown publicly on /events, and added to through a private link with no login
 * (/events/edit/<token>). Every read and write goes through the service key on
 * this server: anon has no access to either table.
 */

export type NarratorEvent = {
  id: string;
  title: string;
  starts_on: string; // YYYY-MM-DD
  ends_on: string | null; // YYYY-MM-DD
  location: string;
  url: string;
  details: string;
  image_url: string; // "" when there is no picture
  start_time: string | null; // "HH:MM" or "HH:MM:SS"; null = all-day
  end_time: string | null; // on ends_on for a multi-day event
  time_zone: string; // IANA zone the times are in
};

export const EVENT_COLUMNS =
  "id,title,starts_on,ends_on,location,url,details,image_url,start_time,end_time,time_zone";
const COLUMNS = EVENT_COLUMNS;

// ── Event pictures ───────────────────────────────────────────────────────────

export const EVENT_IMAGE_PREFIX = "events/";

function mediaBase(): string {
  return (process.env.R2_MEDIA_PUBLIC_BASE_URL ?? "").replace(/\/+$/, "");
}

/** The R2 object key for a picture URL this server issued, or null for anything else. */
export function eventImageKey(url: string): string | null {
  const base = mediaBase();
  if (!base || !url.startsWith(`${base}/${EVENT_IMAGE_PREFIX}`)) return null;
  const key = url.slice(base.length + 1);
  return /^events\/[a-z0-9-]+\.(jpg|png|webp)$/.test(key) ? key : null;
}

export async function listEvents(): Promise<NarratorEvent[]> {
  const { data, error } = await supabaseAdmin
    .from("narrator_events")
    .select(COLUMNS)
    .order("starts_on", { ascending: true });
  if (error) {
    console.error("narrator_events read failed:", error.message);
    return [];
  }
  return (data ?? []) as NarratorEvent[];
}

// ── Private edit link ────────────────────────────────────────────────────────

export const EVENTS_KEY_HEADER = "x-events-key";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Whether a token is a live edit link. The raw token is never logged: it is a
 * bearer credential, so errors name the operation, never the argument.
 */
export async function isValidEditToken(token: string | null | undefined): Promise<boolean> {
  if (!token || token.length < 20 || token.length > 200) return false;
  const { data, error } = await supabaseAdmin
    .from("event_edit_links")
    .select("id")
    .eq("token_hash", hashToken(token))
    .is("revoked_at", null)
    .maybeSingle();
  if (error) {
    console.error("event_edit_links lookup failed:", error.message);
    return false;
  }
  return !!data;
}

/**
 * Route guard: the private link (sent as a header by the edit page) or a
 * signed-in admin. Failed link attempts are rate limited per IP so the token
 * cannot be guessed by brute force.
 */
export async function canEditEvents(req: Request): Promise<boolean> {
  const token = req.headers.get(EVENTS_KEY_HEADER);
  if (token) {
    const ip = clientIp(req.headers);
    if (!(await rateLimit(ip, "events-key", 60, 600))) return false;
    if (await isValidEditToken(token)) return true;
  }
  return isAdminRequest();
}

// ── Input checking ───────────────────────────────────────────────────────────

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

export type EventInput = Omit<NarratorEvent, "id">;

/** Turns a request body into a row, or an error message a person can act on. */
export function parseEventInput(body: unknown): { ok: true; value: EventInput } | { ok: false; error: string } {
  const b = (body ?? {}) as Record<string, unknown>;
  const title = str(b.title, 200);
  const starts_on = str(b.starts_on, 10);
  const endsRaw = str(b.ends_on, 10);
  const location = str(b.location, 200);
  let url = str(b.url, 500);
  const details = str(b.details, 2000);
  const image_url = str(b.image_url, 500);
  const startRaw = str(b.start_time, 8);
  const endRaw = str(b.end_time, 8);
  const zoneRaw = str(b.time_zone, 64);

  if (image_url && !eventImageKey(image_url)) {
    return { ok: false, error: "That picture didn't upload properly. Please choose it again." };
  }

  if (!title) return { ok: false, error: "Please give the event a name." };
  if (!isRealDate(starts_on)) return { ok: false, error: "Please pick a date." };

  let ends_on: string | null = null;
  if (endsRaw) {
    if (!isRealDate(endsRaw)) return { ok: false, error: "The end date isn't a valid date." };
    if (endsRaw < starts_on) return { ok: false, error: "The end date is before the start date." };
    if (endsRaw !== starts_on) ends_on = endsRaw;
  }

  if (url) {
    // The link is shown on a public page: only plain web links are allowed.
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    try {
      const u = new URL(url);
      if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error();
      url = u.toString();
    } catch {
      return { ok: false, error: "The website link doesn't look right." };
    }
  }

  const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
  if (startRaw && !TIME_RE.test(startRaw)) return { ok: false, error: "The start time isn't a valid time." };
  if (endRaw && !TIME_RE.test(endRaw)) return { ok: false, error: "The end time isn't a valid time." };
  const start_time = startRaw ? startRaw.slice(0, 5) : null;
  const end_time = endRaw ? endRaw.slice(0, 5) : null;
  if (end_time && !start_time) return { ok: false, error: "Please add a start time too, or clear the end time." };
  if (start_time && end_time && !ends_on && end_time <= start_time) {
    return { ok: false, error: "The end time is before the start time." };
  }
  const time_zone = isEventTimeZone(zoneRaw) ? zoneRaw : DEFAULT_TIME_ZONE;

  return {
    ok: true,
    value: { title, starts_on, ends_on, location, url, details, image_url, start_time, end_time, time_zone },
  };
}
