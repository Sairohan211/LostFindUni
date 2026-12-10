import { NextResponse } from "next/server";
import { z } from "zod";
import {
  handleRouteError,
  parseJsonBody,
  requireAuth,
  requireRateLimit,
} from "@/lib/api";
import { planHandover } from "@/lib/agents/handover";

const bodySchema = z.object({
  matchId: z.string().uuid("Invalid matchId."),
  pickupPointId: z.string().uuid("Please select a valid pickup point."),
  scheduledTime: z.string().min(1, "Please select a handover time."),
});

/**
 * POST /api/agents/handover/plan
 * Schedules a pending campus handover for a verified match.
 */
export async function POST(request: Request) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const rateLimited = requireRateLimit(auth.user.id, "handover:plan");
  if (rateLimited) return rateLimited;

  const parsed = await parseJsonBody(request, bodySchema);
  if (parsed.errorResponse) return parsed.errorResponse;

  try {
    const result = await planHandover(
      parsed.data.matchId,
      auth.user.id,
      parsed.data.pickupPointId,
      parsed.data.scheduledTime
    );
    return NextResponse.json(result);
  } catch (err) {
    return handleRouteError(err, "Unable to plan handover.");
  }
}
