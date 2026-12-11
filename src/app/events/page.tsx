import type { Metadata } from "next";
import Link from "next/link";
import { listEvents, type NarratorEvent } from "@/lib/events";
import { eventBadge, formatEventDates, isUpcoming } from "@/lib/event-dates";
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
    <li className="flex gap-4 sm:gap-5 rounded-2xl border border-white/8 bg-[#0A0D3A]/60 p-4 sm:p-5">
      <div className="shrink-0 w-14 h-16 rounded-xl border border-[#D4AF37]/30 bg-[#D4AF37]/10 flex flex-col items-center justify-center">
        <span className="text-[10px] font-semibold tracking-[0.15em] text-[#D4AF37]">{badge.month}</span>
        <span className="text-xl font-bold leading-none mt-0.5">{badge.day}</span>
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="text-base sm:text-lg font-semibold text-white leading-snug break-words">{e.title}</h3>
        <p className="text-sm text-white/55 mt-1">
          {formatEventDates(e.starts_on, e.ends_on)}
          {e.location && <> · {e.location}</>}
        </p>
        {!compact && e.details && (
          <p className="text-sm text-white/65 mt-3 leading-relaxed whitespace-pre-line break-words">{e.details}</p>
        )}
        {!compact && e.url && (
          <a
            href={e.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 mt-3 text-sm font-medium text-[#D4AF37] hover:text-[#E0C15A]"
          >
            Event details
            <span aria-hidden>→</span>
          </a>
        )}
      </div>
    </li>
  );
}
