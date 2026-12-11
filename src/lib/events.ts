import "server-only";

import { createHash } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isAdminRequest } from "@/lib/require-admin";
import { clientIp, rateLimit } from "@/lib/pickup-link";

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
};

const COLUMNS = "id,title,starts_on,ends_on,location,url,details";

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

  return { ok: true, value: { title, starts_on, ends_on, location, url, details } };
}
