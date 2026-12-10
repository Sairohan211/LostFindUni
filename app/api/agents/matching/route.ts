import { NextResponse } from "next/server";
import { z } from "zod";
import {
  apiError,
  parseJsonBody,
  requireAuth,
  requireRateLimit,
} from "@/lib/api";
import { runMatching } from "@/lib/agents/matching";
import { MATCHING_RATE_LIMIT_PER_MINUTE } from "@/lib/config";
import { createAdminClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const requestSchema = z.object({
  itemId: z.string().uuid("Invalid itemId."),
});

/**
 * POST /api/agents/matching
 * Triggers the Matching Agent for an item owned by the signed-in user.
 */
export async function POST(request: Request) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const rateLimited = requireRateLimit(
    auth.user.id,
    "agents:matching",
    MATCHING_RATE_LIMIT_PER_MINUTE
  );
  if (rateLimited) return rateLimited;

  const parsed = await parseJsonBody(request, requestSchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  const { itemId } = parsed.data;
  const admin = createAdminClient();

  const { data: item, error: itemError } = await admin
    .from("items")
    .select("id, user_id")
    .eq("id", itemId)
    .maybeSingle();

  if (itemError || !item) {
    return apiError("NOT_FOUND", "Item not found.", 404);
  }

  if (item.user_id !== auth.user.id) {
    return apiError("FORBIDDEN", "Forbidden.", 403);
  }

  const result = await runMatching(itemId);
  return NextResponse.json(result);
}
