import { NextResponse } from "next/server";
import { z } from "zod";
import {
  handleRouteError,
  parseJsonBody,
  requireAuth,
  requireRateLimit,
} from "@/lib/api";
import { issueCode } from "@/lib/agents/handover";

const bodySchema = z.object({
  matchId: z.string().uuid("Invalid matchId."),
});

/**
 * POST /api/agents/handover/code
 * Issues a fresh one-time handover code (hashed at rest) for the lost item owner.
 */
export async function POST(request: Request) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const rateLimited = requireRateLimit(auth.user.id, "handover:code");
  if (rateLimited) return rateLimited;

  const parsed = await parseJsonBody(request, bodySchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  try {
    const result = await issueCode(parsed.data.matchId, auth.user.id);
    return NextResponse.json(result);
  } catch (err) {
    return handleRouteError(err, "Unable to issue handover code.");
  }
}
