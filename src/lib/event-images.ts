import "server-only";

import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { r2, R2_BUCKETS } from "@/lib/r2";
import { eventImageKey } from "@/lib/events";
import { supabaseAdmin } from "@/lib/supabase-admin";

/**
 * Removes an event picture from R2 once nothing points at it (the event was
 * deleted, or its picture was replaced). Best effort: a leftover file costs
 * almost nothing, so a failure here never fails the save the person made.
 */
export async function deleteEventImage(url: string | null | undefined): Promise<void> {
  const key = url ? eventImageKey(url) : null;
  if (!key || !url) return;
  try {
    // Never remove a picture another event still shows.
    const { count, error } = await supabaseAdmin
      .from("narrator_events")
      .select("id", { count: "exact", head: true })
      .eq("image_url", url);
    if (error || (count ?? 0) > 0) return;
    await r2.send(new DeleteObjectCommand({ Bucket: R2_BUCKETS.media.name, Key: key }));
  } catch (e) {
    console.error("event image delete failed:", e instanceof Error ? e.message : e);
  }
}
