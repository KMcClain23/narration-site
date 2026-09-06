/**
 * An event, in words.
 *
 * ── ONE PLACE, BECAUSE EMAIL IS NEXT ───────────────────────────────────────
 *
 * The log page renders these today. Email reads the same table next, and push
 * after that. If the page did its wording inline, the first email would either
 * repeat every one of these sentences in a second file or say something
 * subtly different for the same event — and "Marizete marked chapter 7 done" on
 * screen against "chapter_done on card 37b4…" in an inbox is exactly the drift
 * this codebase keeps paying for. So the sentence lives here, once.
 *
 * ── IT IS PROSE, NOT A ROW DUMP ────────────────────────────────────────────
 *
 * Dean reads this. Not `chapter_done · card_id · uuid` — "Marizete marked
 * chapter 7 done". Every kind gets a real sentence, and an unrecognised kind
 * says so plainly rather than rendering an identifier and hoping.
 */

export type ActivityEvent = {
  id: string;
  card_id: string;
  book_title: string;
  kind: string;
  actor: string | null;
  actor_name: string | null;
  narrator_name: string | null;
  at: string;
  seq: number;
  detail: Record<string, unknown>;
};

/** Who did it, as a subject. Null actor is "not known" and never "the system". */
function who(e: ActivityEvent): string {
  if (e.actor_name) return e.actor_name;
  if (e.detail?.by === "narrator" && e.narrator_name) return e.narrator_name;
  if (e.narrator_name) return e.narrator_name;
  return "Someone";
}

const num = (v: unknown): number | null =>
  typeof v === "number" ? v : typeof v === "string" && v !== "" && !isNaN(Number(v)) ? Number(v) : null;

const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

/** "chapter 7" for a number, the name itself for "Prologue". */
export function chapterPhrase(chapter: unknown): string {
  const c = str(chapter);
  if (!c) return "a chapter";
  return /^\d/.test(c.trim()) ? `chapter ${c.trim()}` : c.trim();
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Enough of the words to recognise it, not the whole correction.
 *
 * The deleted pickup's text is in the event precisely because the row is gone
 * and the id cannot say what was in it — but the log is scanned, not studied,
 * and a 300-character correction would push every other line off the screen.
 */
function clip(s: string, n = 60): string {
  if (s.length <= n) return s;
  const cut = s.slice(0, n - 1);
  const space = cut.lastIndexOf(" ");
  // Break on a word, not mid-syllable — "in all tho…" reads as corruption.
  return `${(space > n / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * "1 September" — the same shape the pickup emails use.
 *
 * ── PINNED TO UTC, DELIBERATELY ────────────────────────────────────────────
 *
 * Without a `timeZone` this takes the HOST's zone, and this module has three
 * hosts: the log page, the sweep, and email next. `missing_since` for Closing
 * Credits is 2026-09-01T04:13Z, which renders as "1 September" on Vercel and
 * "31 August" on Dean's laptop — the same event, two different dates, decided
 * by where the code happened to run.
 *
 * Every timestamp in this table is stored in UTC, so UTC is the frame that
 * makes the sentence mean one thing everywhere.
 */
function dayPhrase(iso: unknown): string | null {
  const s = str(iso);
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d.getTime())
    ? null
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
}

/**
 * The whole sentence, minus the book — the page shows the title separately so a
 * feed filtered to one book does not repeat it on every line.
 */
export function describeActivity(e: ActivityEvent): string {
  const d = e.detail ?? {};
  const subject = who(e);

  switch (e.kind) {
    case "book_claimed":
      return `${subject} claimed this book for editing`;

    case "book_released":
      // An admin can release a book somebody else was holding, so the subject
      // and the person who lost the claim are not always the same.
      return `${subject} released this book`;

    case "editing_started":
      return `${subject} started editing`;

    case "chapter_done": {
      const done = num(d.chapters_done);
      const total = num(d.chapters_total);
      const progress = done !== null && total !== null ? ` (${done} of ${total})` : "";
      return `${subject} marked ${chapterPhrase(d.chapter)} done${progress}`;
    }

    case "chapter_undone":
      return `${subject} unmarked ${chapterPhrase(d.chapter)}`;

    case "pickup_raised":
      return `${subject} raised a pickup on ${chapterPhrase(d.chapter)}${
        str(d.timestamp_at) ? ` at ${str(d.timestamp_at)}` : ""
      }`;

    case "pickups_sent": {
      const n = num(d.count) ?? 0;
      return `${subject} sent ${plural(n, "pickup")} for ${chapterPhrase(d.chapter)}`;
    }

    case "pickup_returned": {
      const n = num(d.count) ?? 1;
      // The narrator did the recording either way; `by` says who pressed it.
      return d.by === "admin"
        ? `${subject} marked ${plural(n, "pickup")} on ${chapterPhrase(d.chapter)} re-recorded${
            e.narrator_name ? ` for ${e.narrator_name}` : ""
          }`
        : `${subject} re-recorded ${plural(n, "pickup")} on ${chapterPhrase(d.chapter)}`;
    }

    case "pickup_resolved":
      return d.resolution === "dismissed"
        ? `${subject} dismissed a pickup on ${chapterPhrase(d.chapter)}`
        : `${subject} verified and closed a pickup on ${chapterPhrase(d.chapter)}`;

    case "book_completed": {
      const open = num(d.open_pickups_at_completion);
      // THE WARNING SURVIVES INTO THE RECORD. If he completed a book with
      // corrections open, the log says so — that is the fact somebody will come
      // back to ask about, and the pickups table would only give today's answer.
      const caveat =
        open !== null && open > 0 ? ` with ${plural(open, "pickup")} still open` : "";
      return `${subject} marked this book complete and mastered${caveat}`;
    }

    case "status_changed": {
      const from = str(d.from_status);
      const to = str(d.to_status);
      const cleared = str(d.released_at_cleared);
      if (from && to && from !== to) {
        return `${subject} moved this book from ${from} to ${to}${
          cleared ? " (its release date was cleared and kept)" : ""
        }`;
      }
      return cleared
        ? `${subject} cleared this book's release date`
        : `${subject} changed this book's status${to ? ` to ${to}` : ""}`;
    }

    case "chapter_spliced": {
      const waiting = num(d.pickups_waiting);
      const base = `${chapterPhrase(d.chapter)} was spliced`;
      const by = e.actor_name ? ` by ${e.actor_name}` : "";
      // ACTIONABLE, not just informational.
      return waiting !== null && waiting > 0
        ? `${base}${by} — ${plural(waiting, "pickup")} waiting, their clips cut on the next sweep`
        : `${base}${by}`;
    }

    case "pickup_deleted": {
      const at = str(d.timestamp_at) ? ` at ${str(d.timestamp_at)}` : "";
      const was = str(d.was);
      const kind = str(d.pickup_kind);
      const thing = kind === "noise" ? "noise pickup" : kind === "misread" ? "misread" : "pickup";
      /*
        A DRAFT AND A SENT PICKUP ARE NOT THE SAME LOSS.

        Deleting your own draft is housekeeping — nobody else ever saw it. But a
        pickup that had already gone out is work the narrator may be part-way
        through, and one that had come back is a recording she has already made.
        A single sentence for all three would hide the only part worth noticing.
      */
      const stage = was === "draft" ? `a draft ${thing}`
        : was ? `a ${thing} that had been ${was}`
        : `a ${thing}`;
      /*
        THE WORDS, BECAUSE THE ROW IS GONE.

        This is the whole reason the text travels with the event. "Marizete
        deleted a pickup" is unanswerable a week later; the correction itself is
        what lets Dean tell a duplicate from something he still wants doing.
      */
      const said = str(d.said);
      const should = str(d.should_be);
      const dnote = str(d.note);
      const text = said && should ? ` — "${clip(said)}" → "${clip(should)}"`
        : should ? ` — should be "${clip(should)}"`
        : dnote ? ` — ${clip(dnote)}`
        : "";
      return `${subject} deleted ${stage} on ${chapterPhrase(d.chapter)}${at}${text}`;
    }

    case "edited_externally_changed": {
      const on = d.now === true;
      const verb = on
        ? "marked this book as edited elsewhere"
        : "cleared the edited-elsewhere mark";
      /*
        THE ROLE IS ONLY WORTH SAYING WHEN THE NAME IS NOT.

        A named actor already answers "who". But this flag can be set from an
        admin script with no `auth.uid()`, and then `actor_name` is null and the
        subject falls back to "Someone" — at which point the role is the only
        clue left about where the change came from.
      */
      const role = !e.actor_name && str(d.asserted_by_role)
        ? ` (from an ${str(d.asserted_by_role)} account)`
        : "";
      // The note is carried whole, not clipped: the only reason one exists is
      // that somebody needed to explain a change that would otherwise look wrong.
      const why = str(d.note) ? `. ${str(d.note)}` : "";
      return `${subject} ${verb}${role}${why}`;
    }

    case "upload_record_deleted": {
      const name = str(d.file_name);
      const since = dayPhrase(d.missing_since);
      /*
        SAY THAT THE FILE WAS ALREADY GONE.

        Without it this reads as "Dean deleted a take", which is the one thing
        that did not happen — the row is removed, never anything in OneDrive,
        and the file had vanished before anybody pressed the button. This event
        exists so the sweep's finding survives the record that carried it.
      */
      const gone = since
        ? `it had been missing from OneDrive since ${since}`
        : "the file was already gone from OneDrive";
      const why = str(d.note) ? `. ${str(d.note)}` : "";
      return `${subject} removed the record of ${
        name ? `"${name}"` : "an unnamed take"
      } on ${chapterPhrase(d.chapter)} — ${gone}${why}`;
    }

    default:
      // AN UNKNOWN KIND SAYS SO. The database constrains `kind`, so this can
      // only mean a kind was added without a sentence — which should read as an
      // obvious omission, not as a plausible-looking line.
      return `${subject} did something this page has no wording for (${e.kind})`;
  }
}

/** A coarse grouping, for the dot colour. Not shown as text anywhere. */
export function activityTone(kind: string): "milestone" | "pickup" | "progress" | "neutral" {
  if (kind === "book_completed" || kind === "editing_started" || kind === "status_changed") {
    return "milestone";
  }
  if (kind.startsWith("pickup")) return "pickup";
  if (kind.startsWith("chapter")) return "progress";
  return "neutral";
}
