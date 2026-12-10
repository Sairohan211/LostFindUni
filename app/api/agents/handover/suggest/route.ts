import { NextResponse } from "next/server";
import { z } from "zod";
import {
  apiError,
  handleRouteError,
  requireAuth,
  requireRateLimit,
} from "@/lib/api";
import { suggestHandover } from "@/lib/agents/handover";

const querySchema = z.object({
  matchId: z.string().uuid("Invalid matchId."),
});

/**
 * GET /api/agents/handover/suggest?matchId=<uuid>
 * Returns suggested campus pickup point and time for a verified match.
 */
export async function GET(request: Request) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const rateLimited = requireRateLimit(
    auth.user.id,
    "handover:suggest"
  );
  if (rateLimited) return rateLimited;

  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({
    matchId: searchParams.get("matchId"),
  });

  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid matchId.",
      400
    );
  }

  try {
    const result = await suggestHandover(parsed.data.matchId, auth.user.id);
    return NextResponse.json(result);
  } catch (err) {
    return handleRouteError(err, "Unable to suggest handover.");
  }
}
