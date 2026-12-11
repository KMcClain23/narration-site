"use client";

import { useMemo, useRef, useState } from "react";
import type { NarratorEvent } from "@/lib/events";
import {
  DEFAULT_TIME_ZONE,
  EVENT_TIME_ZONES,
  eventBadge,
  formatEventDates,
  formatEventTimes,
  isUpcoming,
} from "@/lib/event-dates";

type Draft = {
  title: string;
  starts_on: string;
  ends_on: string;
  location: string;
  url: string;
  details: string;
  image_url: string;
  start_time: string;
  end_time: string;
  time_zone: string;
};

const EMPTY: Draft = {
  title: "",
  starts_on: "",
  ends_on: "",
  location: "",
  url: "",
  details: "",
  image_url: "",
  start_time: "",
  end_time: "",
  time_zone: DEFAULT_TIME_ZONE,
};

const MAX_EDGE = 1600;

/**
 * Shrinks a photo in the browser before upload. Phone photos are often 5+ MB
 * and 4000px wide; the page never shows them larger than ~800px, so this keeps
 * uploads quick on mobile data and the public page fast. Returns the original
 * file if the browser can't decode it.
 */
async function shrinkImage(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, "image/jpeg", 0.85));
    return blob ?? file;
  } catch {
    return file;
  }
}

function todayLocal(): string {
  const now = new Date();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${m}-${d}`;
}

const inputCls =
  "mt-2 w-full rounded-xl bg-black/30 border border-white/10 px-4 py-3.5 text-base text-white placeholder:text-white/25 focus:outline-none focus:border-[#D4AF37]/60 transition disabled:opacity-50 [color-scheme:dark]";
const labelCls = "block text-sm font-medium text-white/75";

export function EventsEditor({ token, initialEvents }: { token: string; initialEvents: NarratorEvent[] }) {
  const [events, setEvents] = useState<NarratorEvent[]>(initialEvents);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [multiDay, setMultiDay] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  const today = todayLocal();
  const sorted = useMemo(
    () => [...events].sort((a, b) => a.starts_on.localeCompare(b.starts_on)),
    [events],
  );
  const upcoming = sorted.filter(e => isUpcoming(e.starts_on, e.ends_on, today));
  const past = sorted.filter(e => !isUpcoming(e.starts_on, e.ends_on, today)).reverse();

  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setDraft(d => ({ ...d, [k]: e.target.value }));

  const resetForm = () => {
    setDraft(EMPTY);
    setEditingId(null);
    setMultiDay(false);
    setError("");
  };

  const startEdit = (ev: NarratorEvent) => {
    setDraft({
      title: ev.title,
      starts_on: ev.starts_on,
      ends_on: ev.ends_on ?? "",
      location: ev.location,
      url: ev.url,
      details: ev.details,
      image_url: ev.image_url,
      start_time: ev.start_time?.slice(0, 5) ?? "",
      end_time: ev.end_time?.slice(0, 5) ?? "",
      time_zone: ev.time_zone || DEFAULT_TIME_ZONE,
    });
    setMultiDay(!!ev.ends_on);
    setEditingId(ev.id);
    setError("");
    setNotice("");
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const call = async (url: string, method: string, body?: unknown) => {
    const res = await fetch(url, {
      method,
      headers: { "content-type": "application/json", "x-events-key": token },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || "Something went wrong. Please try again.");
    return json;
  };

  const handlePickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      const blob = await shrinkImage(file);
      const body = new FormData();
      body.append("image", blob, "event.jpg");
      const res = await fetch("/api/events/image", { method: "POST", headers: { "x-events-key": token }, body });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Couldn't upload the picture.");
      setDraft(d => ({ ...d, image_url: json.url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't upload the picture.");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const body = {
        ...draft,
        ends_on: multiDay ? draft.ends_on : "",
        end_time: draft.start_time ? draft.end_time : "",
      };
      if (editingId) {
        const { event } = await call(`/api/events/${editingId}`, "PATCH", body);
        setEvents(list => list.map(x => (x.id === editingId ? event : x)));
        setNotice(`Saved changes to “${event.title}”.`);
      } else {
        const { event } = await call("/api/events", "POST", body);
        setEvents(list => [...list, event]);
        setNotice(`Added “${event.title}”. It's on the Events page now.`);
      }
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (ev: NarratorEvent) => {
    if (!window.confirm(`Delete “${ev.title}”? This can't be undone.`)) return;
    setError("");
    setNotice("");
    try {
      await call(`/api/events/${ev.id}`, "DELETE");
      setEvents(list => list.filter(x => x.id !== ev.id));
      if (editingId === ev.id) resetForm();
      setNotice(`Deleted “${ev.title}”.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  };

  return (
    <main className="min-h-screen bg-[#06082E] text-white">
      <div className="max-w-xl mx-auto px-4 sm:px-6 pt-24 pb-16">
        <h1 className="text-2xl sm:text-3xl font-bold mb-2">Dean&apos;s events</h1>
        <p className="text-white/60 mb-1">Add an event and it shows up on the Events page straight away.</p>
        <p className="text-sm text-white/40 mb-8">
          Tip: bookmark this page, or add it to your home screen, so it&apos;s always one tap away.{" "}
          <a href="/events" target="_blank" className="text-[#D4AF37] underline underline-offset-2">
            See the public page
          </a>
        </p>

        {notice && (
          <div role="status" className="mb-5 rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">
            {notice}
          </div>
        )}

        <form
          ref={formRef}
          onSubmit={handleSubmit}
          className="scroll-mt-24 rounded-2xl border border-[#D4AF37]/25 bg-[#0A0D3A]/70 p-5 sm:p-6 space-y-5"
        >
          <h2 className="text-lg font-semibold">{editingId ? "Edit event" : "Add an event"}</h2>

          {error && (
            <div role="alert" className="rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">
              {error}
            </div>
          )}

          <label className={labelCls}>
            Event name
            <input
              value={draft.title}
              onChange={set("title")}
              required
              maxLength={200}
              disabled={saving}
              placeholder="e.g. Romance Book Fair"
              className={inputCls}
            />
          </label>

          <div className={multiDay ? "grid grid-cols-2 gap-3" : ""}>
            <label className={labelCls}>
              {multiDay ? "Starts" : "Date"}
              <input type="date" value={draft.starts_on} onChange={set("starts_on")} required disabled={saving} className={inputCls} />
            </label>
            {multiDay && (
              <label className={labelCls}>
                Ends
                <input
                  type="date"
                  value={draft.ends_on}
                  min={draft.starts_on || undefined}
                  onChange={set("ends_on")}
                  disabled={saving}
                  className={inputCls}
                />
              </label>
            )}
          </div>
          <label className="flex items-center gap-3 text-sm text-white/70 -mt-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={multiDay}
              onChange={e => setMultiDay(e.target.checked)}
              disabled={saving}
              className="h-5 w-5 accent-[#D4AF37]"
            />
            More than one day
          </label>

          <div>
            <div className="grid grid-cols-2 gap-3">
              <label className={labelCls}>
                Start time <span className="text-white/35 font-normal">(optional)</span>
                <input
                  type="time"
                  value={draft.start_time}
                  onChange={set("start_time")}
                  disabled={saving}
                  className={inputCls}
                />
              </label>
              <label className={labelCls}>
                End time <span className="text-white/35 font-normal">(optional)</span>
                <input
                  type="time"
                  value={draft.end_time}
                  onChange={set("end_time")}
                  disabled={saving || !draft.start_time}
                  className={inputCls}
                />
              </label>
            </div>
            {draft.start_time ? (
              <div className="mt-3 flex items-center gap-3">
                <label className="text-sm text-white/60 shrink-0" htmlFor="event-zone">
                  Time zone
                </label>
                <select
                  id="event-zone"
                  value={draft.time_zone}
                  onChange={set("time_zone")}
                  disabled={saving}
                  className="flex-1 rounded-xl bg-black/30 border border-white/10 px-3 py-2.5 text-base text-white focus:outline-none focus:border-[#D4AF37]/60 [color-scheme:dark]"
                >
                  {EVENT_TIME_ZONES.map(z => (
                    <option key={z.value} value={z.value}>
                      {z.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setDraft(d => ({ ...d, start_time: "", end_time: "" }))}
                  disabled={saving}
                  className="shrink-0 text-sm text-white/50 underline underline-offset-2 hover:text-white/80"
                >
                  Clear times
                </button>
              </div>
            ) : (
              <p className="text-xs text-white/40 mt-2">Leave blank for an all-day event.</p>
            )}
          </div>

          <label className={labelCls}>
            Where <span className="text-white/35 font-normal">(optional)</span>
            <input
              value={draft.location}
              onChange={set("location")}
              maxLength={200}
              disabled={saving}
              placeholder="e.g. Las Vegas, NV"
              className={inputCls}
            />
          </label>

          <label className={labelCls}>
            Website <span className="text-white/35 font-normal">(optional)</span>
            <input
              type="text"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              value={draft.url}
              onChange={set("url")}
              maxLength={500}
              disabled={saving}
              placeholder="e.g. eventsite.com/tickets"
              className={inputCls}
            />
          </label>

          <div>
            <p className={labelCls}>
              Picture <span className="text-white/35 font-normal">(optional)</span>
            </p>
            <p className="text-xs text-white/40 mt-1">A poster, banner, or photo of the event. Any shape works.</p>
            <input ref={fileRef} type="file" accept="image/*" onChange={handlePickImage} className="sr-only" tabIndex={-1} />
            {draft.image_url ? (
              <div className="mt-3">
                <div className="relative overflow-hidden rounded-xl border border-white/10 bg-black/40">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={draft.image_url} alt="" className="mx-auto max-h-64 w-auto object-contain" />
                </div>
                <div className="flex gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    disabled={saving || uploading}
                    className="flex-1 rounded-full border border-white/15 py-2.5 text-sm font-semibold text-white/85 hover:bg-white/5 disabled:opacity-50"
                  >
                    {uploading ? "Uploading…" : "Change picture"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraft(d => ({ ...d, image_url: "" }))}
                    disabled={saving || uploading}
                    className="flex-1 rounded-full border border-white/15 py-2.5 text-sm font-semibold text-white/60 hover:bg-white/5 disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={saving || uploading}
                className="mt-3 flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-white/15 bg-black/20 px-4 py-7 text-white/60 hover:border-[#D4AF37]/50 hover:text-white/80 transition disabled:opacity-50"
              >
                <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                <span className="text-base font-medium">{uploading ? "Uploading…" : "Add a picture"}</span>
              </button>
            )}
          </div>

          <label className={labelCls}>
            Details <span className="text-white/35 font-normal">(optional)</span>
            <textarea
              value={draft.details}
              onChange={set("details")}
              rows={3}
              maxLength={2000}
              disabled={saving}
              placeholder="e.g. Signing at table 14, Saturday 10am–2pm"
              className={`${inputCls} resize-y leading-relaxed`}
            />
          </label>

          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-1">
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                disabled={saving}
                className="flex-1 rounded-full border border-white/15 px-6 py-3.5 text-base font-semibold text-white/80 hover:bg-white/5 disabled:opacity-50"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={saving || uploading}
              className="flex-1 rounded-full bg-[#D4AF37] text-black px-6 py-3.5 text-base font-bold hover:bg-[#E0C15A] active:scale-[0.99] disabled:opacity-50"
            >
              {saving ? "Saving…" : editingId ? "Save changes" : "Add event"}
            </button>
          </div>
        </form>

        <section className="mt-10">
          <h2 className="text-sm uppercase tracking-[0.18em] text-white/45 font-medium mb-3">
            Coming up ({upcoming.length})
          </h2>
          {upcoming.length === 0 ? (
            <p className="text-white/45 text-sm">Nothing yet. Add the first one above.</p>
          ) : (
            <ul className="space-y-3">
              {upcoming.map(ev => (
                <EventRow key={ev.id} ev={ev} active={editingId === ev.id} onEdit={startEdit} onDelete={handleDelete} />
              ))}
            </ul>
          )}
        </section>

        {past.length > 0 && (
          <section className="mt-10">
            <h2 className="text-sm uppercase tracking-[0.18em] text-white/45 font-medium mb-3">Past ({past.length})</h2>
            <ul className="space-y-3 opacity-70">
              {past.map(ev => (
                <EventRow key={ev.id} ev={ev} active={editingId === ev.id} onEdit={startEdit} onDelete={handleDelete} />
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}

function EventRow({
  ev,
  active,
  onEdit,
  onDelete,
}: {
  ev: NarratorEvent;
  active: boolean;
  onEdit: (ev: NarratorEvent) => void;
  onDelete: (ev: NarratorEvent) => void;
}) {
  const badge = eventBadge(ev.starts_on);
  return (
    <li
      className={`rounded-2xl border p-4 bg-[#0A0D3A]/60 ${active ? "border-[#D4AF37]/60" : "border-white/10"}`}
    >
      <div className="flex gap-4">
        <div className="shrink-0 w-12 h-14 rounded-lg border border-[#D4AF37]/30 bg-[#D4AF37]/10 flex flex-col items-center justify-center">
          <span className="text-[10px] font-semibold tracking-[0.12em] text-[#D4AF37]">{badge.month}</span>
          <span className="text-lg font-bold leading-none">{badge.day}</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-snug break-words">{ev.title}</p>
          <p className="text-sm text-white/55 mt-0.5">
            {formatEventDates(ev.starts_on, ev.ends_on)}
            {ev.start_time && <> · {formatEventTimes(ev)}</>}
            {ev.location && <> · {ev.location}</>}
          </p>
        </div>
      </div>
      <div className="flex gap-2 mt-3">
        <button
          type="button"
          onClick={() => onEdit(ev)}
          className="flex-1 rounded-full border border-white/15 py-2.5 text-sm font-semibold text-white/85 hover:bg-white/5"
        >
          Edit
        </button>
        <button
          type="button"
          onClick={() => onDelete(ev)}
          className="flex-1 rounded-full border border-red-400/25 py-2.5 text-sm font-semibold text-red-300 hover:bg-red-500/10"
        >
          Delete
        </button>
      </div>
    </li>
  );
}
