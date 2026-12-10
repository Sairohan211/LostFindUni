import { NextResponse } from "next/server";
import { z } from "zod";
import {
  apiError,
  handleRouteError,
  parseJsonBody,
  requireAuth,
  requireRateLimit,
} from "@/lib/api";
import { confirmHandover } from "@/lib/agents/handover";
import { CONFIRM_ATTEMPTS_PER_MINUTE } from "@/lib/config";

const bodySchema = z.object({
  code: z.string().trim().min(1, "Handover code is required.").max(64),
});

/**
 * POST /api/agents/handover/confirm
 * Confirms a one-time handover code presented by the owner to the finder.
 */
export async function POST(request: Request) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const rateLimited = requireRateLimit(
    auth.user.id,
    "handover:confirm",
    CONFIRM_ATTEMPTS_PER_MINUTE
  );
  if (rateLimited) return rateLimited;

  const parsed = await parseJsonBody(request, bodySchema);
  if (parsed.errorResponse) {
    return apiError("INVALID_CODE", "Invalid or expired code", 400);
  }

  try {
    const result = await confirmHandover(parsed.data.code, auth.user.id);
    return NextResponse.json(result);
  } catch (err) {
    return handleRouteError(err, "Invalid or expired code");
  }
}
