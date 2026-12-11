import type { Metadata } from "next";
import { isValidEditToken, listEvents } from "@/lib/events";
import { EventsEditor } from "./EventsEditor";

export const dynamic = "force-dynamic";

/**
 * Reachable by anyone holding the URL, with no login in front of it, so a
 * search engine must never keep a copy.
 */
export const metadata: Metadata = {
  title: "Add events | Dean Miller Narration",
  robots: { index: false, follow: false, nocache: true },
};

/**
 * The no-login page for adding Dean's events.
 *
 * The token in the URL is the whole credential: only its hash is stored, in
 * event_edit_links, and revoking that row turns the link off. The page hands
 * the token back to its own API routes in a header, never in a query string.
 */
export default async function EditEventsPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  if (!(await isValidEditToken(token))) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#06082E] px-6 text-white">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0A0D3A] p-6 text-center">
          <h1 className="text-base font-bold">This link doesn&apos;t work</h1>
          <p className="mt-3 text-sm text-white/60">Ask Dean for a new link to add events.</p>
        </div>
      </main>
    );
  }

  return <EventsEditor token={token} initialEvents={await listEvents()} />;
}
