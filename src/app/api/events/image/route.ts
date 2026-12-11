import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { buildR2PublicUrl, r2, R2_BUCKETS } from "@/lib/r2";
import { canEditEvents, EVENT_IMAGE_PREFIX } from "@/lib/events";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

// The edit page shrinks photos before sending them, so a real upload is a few
// hundred KB. This cap stays under Vercel's 4.5 MB request limit.
const MAX_BYTES = 4 * 1024 * 1024;

/** The image type from a file's first bytes, or null if it is not JPEG, PNG, or WebP. */
function sniffImageType(b: Buffer): string | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "image/png";
  }
  if (b.length >= 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
    return "image/webp";
  }
  return null;
}

/**
 * Uploads an event picture through this server rather than a presigned URL,
 * so the type and size are checked before anything reaches the bucket.
 */
export async function POST(req: NextRequest) {
  if (!(await canEditEvents(req))) {
    return NextResponse.json({ error: "This link no longer works." }, { status: 401 });
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get("image");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Please choose a picture." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "That picture is too large. Please choose a smaller one." }, { status: 400 });
  }
  const body = Buffer.from(await file.arrayBuffer());
  // The declared type is whatever the sender says, so the bytes decide.
  const sniffed = sniffImageType(body);
  const ext = sniffed && sniffed === file.type ? TYPES[sniffed] : undefined;
  if (!ext || !sniffed) {
    return NextResponse.json({ error: "Please choose a JPG, PNG, or WebP picture." }, { status: 400 });
  }

  const key = `${EVENT_IMAGE_PREFIX}${randomUUID()}.${ext}`;
  try {
    await r2.send(
      new PutObjectCommand({
        Bucket: R2_BUCKETS.media.name,
        Key: key,
        Body: body,
        ContentType: sniffed,
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );
  } catch (e) {
    console.error("event image upload failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Couldn't upload the picture. Please try again." }, { status: 500 });
  }

  return NextResponse.json({ url: buildR2PublicUrl(R2_BUCKETS.media.publicBaseUrl, key) });
}
