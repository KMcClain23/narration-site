import type { Metadata } from "next";
import Link from "next/link";
import { listEvents, type NarratorEvent } from "@/lib/events";
import { eventBadge, formatEventDates, formatEventTimes, googleCalendarUrl, isUpcoming } from "@/lib/event-dates";
import { pacificToday } from "@/lib/timezone";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Events | Dean Miller Narration",
  description: "Book signings, conventions, and author events where you can meet audiobook narrator Dean Miller.",
};

const PAST_SHOWN = 6;

export default async function EventsPage() {
  const events = await listEvents();
  const today = pacificToday();
  const upcoming = events.filter(e => isUpcoming(e.starts_on, e.ends_on, today));
  const past = events
    .filter(e => !isUpcoming(e.starts_on, e.ends_on, today))
    .reverse()
    .slice(0, PAST_SHOWN);

  return (
    <main className="min-h-screen bg-[#06082E] text-white">
      <div className="max-w-3xl mx-auto px-5 sm:px-6 pt-24 pb-16">
        <div className="mb-10">
          <div className="flex items-center gap-4 mb-6">
            <div className="h-px w-6 bg-[#D4AF37]" />
            <p className="text-[11px] uppercase tracking-[0.28em] text-[#D4AF37]">Dean Miller Narration</p>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold text-white mb-3">Events</h1>
          <p className="text-white/60 leading-relaxed">
            Signings, conventions, and author events where you can find me. Come say hello!
          </p>
        </div>

        <section aria-labelledby="upcoming-heading">
          <h2 id="upcoming-heading" className="text-[11px] uppercase tracking-[0.2em] text-white/40 font-medium mb-4">
            Upcoming
          </h2>
          {upcoming.length === 0 ? (
            <div className="rounded-2xl border border-white/8 bg-[#0A0D3A]/60 p-8 text-center">
              <p className="text-white/70 mb-1">No events on the calendar right now.</p>
              <p className="text-sm text-white/40">
                Want me at yours?{" "}
                <Link href="/#contact" className="text-[#D4AF37] hover:text-[#E0C15A] underline underline-offset-2">
                  Get in touch
                </Link>
                .
              </p>
            </div>
          ) : (
            <ul className="space-y-4">
              {upcoming.map(e => <EventCard key={e.id} event={e} />)}
            </ul>
          )}
        </section>

        {past.length > 0 && (
          <section aria-labelledby="past-heading" className="mt-14">
            <h2 id="past-heading" className="text-[11px] uppercase tracking-[0.2em] text-white/40 font-medium mb-4">
              Past events
            </h2>
            <ul className="space-y-3 opacity-70">
              {past.map(e => <EventCard key={e.id} event={e} compact />)}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}

function EventCard({ event: e, compact = false }: { event: NarratorEvent; compact?: boolean }) {
  const badge = eventBadge(e.starts_on);
  return (
    // No overflow-hidden here: it would clip the Add to calendar menu. The
    // picture rounds its own top corners instead.
    <li className="rounded-2xl border border-white/8 bg-[#0A0D3A]/60">
      {!compact && e.image_url && <EventImage src={e.image_url} alt={e.title} />}
      <div className="flex gap-4 sm:gap-5 p-4 sm:p-5">
        {compact && e.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={e.image_url}
            alt=""
            loading="lazy"
            className="shrink-0 w-14 h-16 rounded-xl object-cover border border-white/10"
          />
        ) : (
          <div className="shrink-0 w-14 h-16 rounded-xl border border-[#D4AF37]/30 bg-[#D4AF37]/10 flex flex-col items-center justify-center">
            <span className="text-[10px] font-semibold tracking-[0.15em] text-[#D4AF37]">{badge.month}</span>
            <span className="text-xl font-bold leading-none mt-0.5">{badge.day}</span>
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h3 className="text-base sm:text-lg font-semibold text-white leading-snug break-words">{e.title}</h3>
          <p className="text-sm text-white/55 mt-1">
            {formatEventDates(e.starts_on, e.ends_on)}
            {e.start_time && <> · {formatEventTimes(e)}</>}
            {e.location && <> · {e.location}</>}
          </p>
          {!compact && e.details && (
            <p className="text-sm text-white/65 mt-3 leading-relaxed whitespace-pre-line break-words">{e.details}</p>
          )}
          {!compact && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-4">
              {e.url && (
                <a
                  href={e.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-sm font-medium text-[#D4AF37] hover:text-[#E0C15A]"
                >
                  Event details
                  <span aria-hidden>→</span>
                </a>
              )}
              <AddToCalendar event={e} />
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

/**
 * Any shape of picture, shown whole: the picture itself sits contained in the
 * frame over a blurred, darkened copy of itself, so a tall poster and a wide
 * banner both fill the card without being cropped or letterboxed in black.
 */
function EventImage({ src, alt }: { src: string; alt: string }) {
  return (
    <div className="relative aspect-[4/3] sm:aspect-[16/9] overflow-hidden rounded-t-2xl bg-black/40">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=""
        aria-hidden
        loading="lazy"
        className="absolute inset-0 h-full w-full scale-125 object-cover blur-2xl opacity-50"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-[#0A0D3A]/70 via-transparent to-transparent" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        className="relative mx-auto h-full w-full object-contain drop-shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
      />
    </div>
  );
}

/** A small menu that needs no JavaScript: Google Calendar, or an .ics file for everything else. */
function AddToCalendar({ event: e }: { event: NarratorEvent }) {
  const item =
    "flex items-center gap-2.5 px-4 py-2.5 text-sm text-white/80 hover:bg-white/5 hover:text-white transition-colors";
  return (
    <details className="group relative">
      <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer inline-flex items-center gap-1.5 text-sm font-medium text-white/60 hover:text-white transition-colors">
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
        Add to calendar
        <svg className="h-3 w-3 transition-transform group-open:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </summary>
      <div className="absolute left-0 z-10 mt-2 w-52 overflow-hidden rounded-xl border border-white/10 bg-[#0D1145] shadow-xl shadow-black/40">
        <a href={googleCalendarUrl(e)} target="_blank" rel="noopener noreferrer" className={item}>
          Google Calendar
        </a>
        <a href={`/api/events/${e.id}/ics`} className={item}>
          Apple Calendar
        </a>
        <a href={`/api/events/${e.id}/ics`} className={item}>
          Outlook / other (.ics)
        </a>
      </div>
    </details>
  );
}
