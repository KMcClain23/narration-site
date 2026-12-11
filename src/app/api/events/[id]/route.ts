import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { canEditEvents, EVENT_COLUMNS, parseEventInput } from "@/lib/events";
import { deleteEventImage } from "@/lib/event-images";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Ctx = { params: Promise<{ id: string }> };

async function currentImage(id: string): Promise<string | null> {
  const { data } = await supabaseAdmin.from("narrator_events").select("image_url").eq("id", id).maybeSingle();
  return (data?.image_url as string | undefined) ?? null;
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  if (!(await canEditEvents(req))) {
    return NextResponse.json({ error: "This link no longer works." }, { status: 401 });
  }
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const parsed = parseEventInput(await req.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const oldImage = await currentImage(id);

  const { data, error } = await supabaseAdmin
    .from("narrator_events")
    .update(parsed.value)
    .eq("id", id)
    .select(EVENT_COLUMNS)
    .maybeSingle();
  if (error) {
    console.error("narrator_events update failed:", error.message);
    return NextResponse.json({ error: "Couldn't save the event. Please try again." }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "That event was already deleted." }, { status: 404 });

  if (oldImage && oldImage !== parsed.value.image_url) await deleteEventImage(oldImage);
  return NextResponse.json({ event: data });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  if (!(await canEditEvents(req))) {
    return NextResponse.json({ error: "This link no longer works." }, { status: 401 });
  }
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const oldImage = await currentImage(id);

  const { error } = await supabaseAdmin.from("narrator_events").delete().eq("id", id);
  if (error) {
    console.error("narrator_events delete failed:", error.message);
    return NextResponse.json({ error: "Couldn't delete the event. Please try again." }, { status: 500 });
  }

  await deleteEventImage(oldImage);
  return NextResponse.json({ ok: true });
}
