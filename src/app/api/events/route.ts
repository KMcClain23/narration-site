import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { canEditEvents, listEvents, parseEventInput } from "@/lib/events";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ events: await listEvents() });
}

export async function POST(req: NextRequest) {
  if (!(await canEditEvents(req))) {
    return NextResponse.json({ error: "This link no longer works." }, { status: 401 });
  }
  const parsed = parseEventInput(await req.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const { data, error } = await supabaseAdmin
    .from("narrator_events")
    .insert(parsed.value)
    .select("id,title,starts_on,ends_on,location,url,details")
    .single();
  if (error) {
    console.error("narrator_events insert failed:", error.message);
    return NextResponse.json({ error: "Couldn't save the event. Please try again." }, { status: 500 });
  }
  return NextResponse.json({ event: data });
}
