import { NextResponse } from "next/server";
import { z } from "zod";
import {
  apiError,
  parseJsonBody,
  parseUuidParam,
  requireAuth,
  requireRateLimit,
} from "@/lib/api";
import { TRUST_MIN_CLAIM } from "@/lib/config";
import { canClaimWithTrustScore } from "@/lib/trust";
import { createAdminClient } from "@/lib/supabase/server";

const bodySchema = z.object({
  action: z.enum(["claim", "dismiss"]),
});

/**
 * POST /api/matches/[id]/respond
 * Allows the lost item owner to claim or dismiss a suggested match.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const rateLimited = requireRateLimit(auth.user.id, "matches:respond");
  if (rateLimited) return rateLimited;

  const rawParams = await context.params;
  const parsedId = parseUuidParam(rawParams.id, "Invalid match ID.");
  if (parsedId.errorResponse) return parsedId.errorResponse;

  const parsedBody = await parseJsonBody(request, bodySchema);
  if (parsedBody.errorResponse) return parsedBody.errorResponse;

  const matchId = parsedId.id;
  const { action } = parsedBody.data;
  const admin = createAdminClient();

  const { data: match, error: matchError } = await admin
    .from("matches")
    .select("id, lost_id, found_id, status")
    .eq("id", matchId)
    .maybeSingle();

  if (matchError || !match) {
    return apiError("NOT_FOUND", "Match not found.", 404);
  }

  const { data: itemsData, error: itemsError } = await admin
    .from("items")
    .select("id, user_id")
    .in("id", [match.lost_id, match.found_id]);

  if (itemsError || !itemsData) {
    return apiError("INTERNAL_ERROR", "Unable to verify match items.", 500);
  }

  const lostItem = itemsData.find((i) => i.id === match.lost_id);
  const foundItem = itemsData.find((i) => i.id === match.found_id);

  if (!lostItem || !foundItem) {
    return apiError("NOT_FOUND", "Related items not found.", 404);
  }

  if (lostItem.user_id !== auth.user.id) {
    return apiError(
      "FORBIDDEN",
      "Only the lost item owner can respond to this match.",
      403
    );
  }

  if (match.status !== "suggested") {
    return apiError(
      "INVALID_STATE",
      `This match has already been ${match.status}.`,
      409
    );
  }

  if (action === "claim") {
    const { data: profile } = await admin
      .from("profiles")
      .select("trust_score")
      .eq("id", auth.user.id)
      .maybeSingle();

    const trustScore = profile?.trust_score ?? 100;
    if (!canClaimWithTrustScore(trustScore)) {
      return apiError(
        "TRUST_TOO_LOW",
        `Your trust score is below ${TRUST_MIN_CLAIM}, so new ownership claims are currently blocked.`,
        403
      );
    }

    const { error: updateError } = await admin
      .from("matches")
      .update({ status: "claimed" })
      .eq("id", match.id)
      .eq("status", "suggested");

    if (updateError) {
      return apiError("INTERNAL_ERROR", "Could not update match.", 500);
    }

    await admin.from("agent_logs").insert([
      {
        case_id: lostItem.id,
        agent: "matching",
        action: "owner_claimed",
        output: { matchId: match.id },
      },
      {
        case_id: foundItem.id,
        agent: "matching",
        action: "owner_claimed",
        output: { matchId: match.id },
      },
    ]);

    const { error: notifyError } = await admin.from("notifications").insert({
      user_id: foundItem.user_id,
      match_id: match.id,
      message:
        "A possible owner has been found for your item. Ownership verification will begin next.",
      read: false,
    });

    await admin.from("agent_logs").insert({
      case_id: foundItem.id,
      agent: "notification",
      action: notifyError ? "failed" : "sent",
      output: notifyError
        ? { matchId: match.id }
        : { matchId: match.id, recipientRole: "finder" },
    });

    return NextResponse.json({ ok: true, status: "claimed" });
  }

  const { error: dismissError } = await admin
    .from("matches")
    .update({ status: "dismissed" })
    .eq("id", match.id)
    .eq("status", "suggested");

  if (dismissError) {
    return apiError("INTERNAL_ERROR", "Could not dismiss match.", 500);
  }

  await admin.from("agent_logs").insert({
    case_id: lostItem.id,
    agent: "matching",
    action: "owner_dismissed",
    output: { matchId: match.id },
  });

  return NextResponse.json({ ok: true, status: "dismissed" });
}
