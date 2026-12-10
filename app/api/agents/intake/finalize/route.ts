import { NextResponse } from "next/server";
import { z } from "zod";
import {
  apiError,
  parseJsonBody,
  requireAuth,
  requireRateLimit,
} from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/server";

const finalizeSchema = z.object({
  itemId: z.string().uuid("Invalid itemId."),
  path: z.string().trim().min(1, "Storage path is required."),
});

/**
 * POST /api/agents/intake/finalize
 * Verifies the client-redacted image in public-safe-images and records its path on items.
 */
export async function POST(request: Request) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const rateLimited = requireRateLimit(auth.user.id, "agents:intake:finalize");
  if (rateLimited) return rateLimited;

  const parsed = await parseJsonBody(request, finalizeSchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  const { itemId, path } = parsed.data;

  // Enforce strict user folder ownership and expected filename
  const expectedPath = `${auth.user.id}/${itemId}.jpg`;
  if (!path.startsWith(`${auth.user.id}/`) || path !== expectedPath) {
    return apiError("FORBIDDEN", "Invalid storage path for user.", 403);
  }

  const admin = createAdminClient();
  const { data: item, error: itemError } = await admin
    .from("items")
    .select("id, user_id, status")
    .eq("id", itemId)
    .maybeSingle();

  if (itemError || !item) {
    return apiError("NOT_FOUND", "Item not found.", 404);
  }

  if (item.user_id !== auth.user.id) {
    return apiError("FORBIDDEN", "Forbidden.", 403);
  }

  if (item.status === "escalated") {
    return apiError(
      "INVALID_STATE",
      "Escalated sensitive items cannot have a public image.",
      400
    );
  }

  // Confirm the redacted file exists in public-safe-images before persisting
  const { data: files, error: listError } = await admin.storage
    .from("public-safe-images")
    .list(auth.user.id, { search: `${itemId}.jpg` });

  if (listError || !files?.some((f) => f.name === `${itemId}.jpg`)) {
    return apiError(
      "MISSING_OBJECT",
      "Redacted image was not found in public-safe-images.",
      400
    );
  }

  const { error: updateError } = await admin
    .from("items")
    .update({ public_image_path: path })
    .eq("id", itemId);

  if (updateError) {
    return apiError("INTERNAL_ERROR", "Could not finalize public image.", 500);
  }

  return NextResponse.json({ ok: true, publicImagePath: path });
}
