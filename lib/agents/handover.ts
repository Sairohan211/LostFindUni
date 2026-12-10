import "server-only";

import { z } from "zod";
import { AgentError } from "@/lib/api";
import {
  HANDOVER_CODE_LENGTH,
  HANDOVER_MAX_LEAD_HOURS,
  HANDOVER_MIN_LEAD_MINUTES,
  HANDOVER_TOKEN_TTL_HOURS,
  TRUST_MAX,
} from "@/lib/config";
import { applyReturnReward } from "@/lib/trust";
import { nearestPickupPoint, suggestTime } from "@/lib/handover/pickup";
import {
  formatCode,
  generateCode,
  hashCode,
  isExpired,
  normalizeCode,
} from "@/lib/handover/token";
import { createAdminClient } from "@/lib/supabase/server";

export interface PickupPointRecord {
  id: string;
  name: string;
  lat: number;
  lng: number;
  description: string | null;
}

const planInputSchema = z.object({
  matchId: z.string().uuid("Invalid matchId."),
  pickupPointId: z.string().uuid("Please select a valid pickup point."),
  scheduledTime: z
    .string()
    .min(1, "Please select a handover time.")
    .refine((val) => !Number.isNaN(new Date(val).getTime()), {
      message: "Invalid handover date/time.",
    }),
});

async function loadMatchWithItems(matchId: string) {
  const admin = createAdminClient();

  const { data: match, error: matchError } = await admin
    .from("matches")
    .select("id, lost_id, found_id, status")
    .eq("id", matchId)
    .maybeSingle();

  if (matchError || !match) {
    throw new AgentError("NOT_FOUND", "Match not found.", 404);
  }

  const { data: items, error: itemsError } = await admin
    .from("items")
    .select("id, user_id, lat, lng, location_note, status")
    .in("id", [match.lost_id, match.found_id]);

  if (itemsError || !items) {
    throw new AgentError(
      "INTERNAL_ERROR",
      "Unable to load items for this match.",
      500
    );
  }

  const lostItem = items.find((i) => i.id === match.lost_id);
  const foundItem = items.find((i) => i.id === match.found_id);

  if (!lostItem || !foundItem) {
    throw new AgentError("NOT_FOUND", "Match items not found.", 404);
  }

  return { admin, match, lostItem, foundItem };
}

/**
 * Suggests the best pickup point and time for a verified match owned by `userId`.
 * Returns no finder identity or personal info.
 */
export async function suggestHandover(matchId: string, userId: string): Promise<{
  pickupPoint: PickupPointRecord;
  suggestedTime: string;
  allPickupPoints: PickupPointRecord[];
}> {
  const { admin, match, lostItem, foundItem } =
    await loadMatchWithItems(matchId);

  if (lostItem.user_id !== userId) {
    throw new AgentError(
      "FORBIDDEN",
      "Only the lost item owner can arrange handover.",
      403
    );
  }

  if (match.status !== "verified" && match.status !== "handover") {
    throw new AgentError(
      "INVALID_STATE",
      "Handover can only be arranged after ownership verification passes.",
      409
    );
  }

  const { data: points, error: pointsError } = await admin
    .from("pickup_points")
    .select("id, name, lat, lng, description")
    .order("name", { ascending: true });

  if (pointsError || !points || points.length === 0) {
    throw new AgentError(
      "NO_PICKUP_POINTS",
      "No campus pickup points are configured.",
      500
    );
  }

  const allPickupPoints = points as PickupPointRecord[];
  let chosen: PickupPointRecord | null = null;

  // Prefer the pickup point explicitly mentioned in the finder's location_note
  const noteLower = (foundItem.location_note ?? "").toLowerCase();
  if (noteLower.includes("pickup point")) {
    chosen =
      allPickupPoints.find((p) => noteLower.includes(p.name.toLowerCase())) ??
      null;
  }

  if (
    !chosen &&
    foundItem.lat !== null &&
    foundItem.lng !== null &&
    Number.isFinite(foundItem.lat) &&
    Number.isFinite(foundItem.lng)
  ) {
    chosen = nearestPickupPoint(foundItem.lat, foundItem.lng, allPickupPoints);
  }

  if (!chosen) {
    chosen = allPickupPoints[0];
  }

  return {
    pickupPoint: chosen,
    suggestedTime: suggestTime(new Date()).toISOString(),
    allPickupPoints,
  };
}

/**
 * Schedules (or updates) a pending handover for a verified match, moves match
 * and both items to `handover`, notifies both parties anonymously, and logs.
 */
export async function planHandover(
  matchId: string,
  userId: string,
  pickupPointId: string,
  scheduledTime: string
): Promise<{
  handover: {
    id: string;
    match_id: string;
    pickup_point_id: string;
    scheduled_time: string;
    status: string;
  };
}> {
  const parsed = planInputSchema.safeParse({
    matchId,
    pickupPointId,
    scheduledTime,
  });

  if (!parsed.success) {
    throw new AgentError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Invalid handover schedule input.",
      400
    );
  }

  const scheduledDate = new Date(parsed.data.scheduledTime);
  const nowMs = Date.now();
  const minMs = nowMs + HANDOVER_MIN_LEAD_MINUTES * 60_000;
  const maxMs = nowMs + HANDOVER_MAX_LEAD_HOURS * 3_600_000;

  if (scheduledDate.getTime() < minMs) {
    throw new AgentError(
      "INVALID_TIME",
      `Handover time must be at least ${HANDOVER_MIN_LEAD_MINUTES} minutes in the future.`,
      400
    );
  }

  if (scheduledDate.getTime() > maxMs) {
    throw new AgentError(
      "INVALID_TIME",
      `Handover time must be within the next ${HANDOVER_MAX_LEAD_HOURS} hours.`,
      400
    );
  }

  const { admin, match, lostItem, foundItem } = await loadMatchWithItems(
    parsed.data.matchId
  );

  if (lostItem.user_id !== userId) {
    throw new AgentError(
      "FORBIDDEN",
      "Only the lost item owner can schedule handover.",
      403
    );
  }

  if (match.status !== "verified" && match.status !== "handover") {
    throw new AgentError(
      "INVALID_STATE",
      "Ownership must be verified before scheduling handover.",
      409
    );
  }

  // Do not allow re-planning once a handover has already completed
  const { data: existingHandover } = await admin
    .from("handovers")
    .select("id, status")
    .eq("match_id", match.id)
    .maybeSingle();

  if (existingHandover && existingHandover.status !== "pending") {
    throw new AgentError(
      "INVALID_STATE",
      "This handover has already been finalized and cannot be re-planned.",
      409
    );
  }

  const { data: pickupPoint, error: pointError } = await admin
    .from("pickup_points")
    .select("id, name")
    .eq("id", parsed.data.pickupPointId)
    .maybeSingle();

  if (pointError || !pickupPoint) {
    throw new AgentError("NOT_FOUND", "Selected pickup point not found.", 404);
  }

  const scheduledIso = scheduledDate.toISOString();

  const { data: handoverRow, error: upsertError } = await admin
    .from("handovers")
    .upsert(
      {
        match_id: match.id,
        pickup_point_id: pickupPoint.id,
        scheduled_time: scheduledIso,
        status: "pending",
        token_hash: null,
        token_expires_at: null,
      },
      { onConflict: "match_id" }
    )
    .select("id, match_id, pickup_point_id, scheduled_time, status")
    .single();

  if (upsertError || !handoverRow) {
    throw new AgentError(
      "INTERNAL_ERROR",
      "Could not save handover schedule.",
      500
    );
  }

  await admin
    .from("matches")
    .update({ status: "handover" })
    .eq("id", match.id);

  await admin
    .from("items")
    .update({ status: "handover" })
    .in("id", [lostItem.id, foundItem.id]);

  const readableTime = scheduledDate.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  await admin.from("notifications").insert([
    {
      user_id: foundItem.user_id,
      match_id: match.id,
      message: `Handover scheduled at ${pickupPoint.name} on ${readableTime}. Scan the owner's one-time code at pickup.`,
      read: false,
    },
    {
      user_id: lostItem.user_id,
      match_id: match.id,
      message: `Handover confirmed at ${pickupPoint.name} on ${readableTime}. Show your one-time code to the finder at pickup.`,
      read: false,
    },
  ]);

  await admin.from("agent_logs").insert([
    {
      case_id: lostItem.id,
      agent: "handover",
      action: "planned",
      output: {
        matchId: match.id,
        pickupPointName: pickupPoint.name,
        scheduledTime: scheduledIso,
      },
    },
    {
      case_id: foundItem.id,
      agent: "handover",
      action: "planned",
      output: {
        matchId: match.id,
        pickupPointName: pickupPoint.name,
        scheduledTime: scheduledIso,
      },
    },
    {
      case_id: foundItem.id,
      agent: "notification",
      action: "sent",
      output: { matchId: match.id, recipientRole: "finder" },
    },
    {
      case_id: lostItem.id,
      agent: "notification",
      action: "sent",
      output: { matchId: match.id, recipientRole: "owner" },
    },
  ]);

  return { handover: handoverRow };
}

/**
 * Issues a fresh one-time handover code for the lost item owner.
 * Only the SHA-256 hash is persisted; the plaintext code is returned once and never logged.
 */
export async function issueCode(
  matchId: string,
  userId: string
): Promise<{
  code: string;
  formattedCode: string;
  expiresAt: string;
}> {
  const { admin, match, lostItem } = await loadMatchWithItems(matchId);

  if (lostItem.user_id !== userId) {
    throw new AgentError(
      "FORBIDDEN",
      "Only the lost item owner can generate a handover code.",
      403
    );
  }

  if (match.status !== "handover") {
    throw new AgentError(
      "INVALID_STATE",
      "Please schedule a pickup point and time before generating a code.",
      409
    );
  }

  const { data: handover, error: handoverError } = await admin
    .from("handovers")
    .select("id, status, token_expires_at")
    .eq("match_id", match.id)
    .maybeSingle();

  if (handoverError || !handover) {
    throw new AgentError(
      "NOT_FOUND",
      "No handover plan found for this match.",
      404
    );
  }

  if (handover.status !== "pending") {
    throw new AgentError(
      "INVALID_STATE",
      "This handover is no longer pending.",
      409
    );
  }

  if (handover.token_expires_at && isExpired(handover.token_expires_at)) {
    throw new AgentError(
      "EXPIRED",
      "The previous handover window has expired.",
      409
    );
  }

  const code = generateCode();
  const tokenHash = hashCode(code);
  const expiresAt = new Date(
    Date.now() + HANDOVER_TOKEN_TTL_HOURS * 3_600_000
  ).toISOString();

  const { data: updated, error: updateError } = await admin
    .from("handovers")
    .update({
      token_hash: tokenHash,
      token_expires_at: expiresAt,
    })
    .eq("id", handover.id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (updateError || !updated) {
    throw new AgentError(
      "INTERNAL_ERROR",
      "Could not issue handover code.",
      500
    );
  }

  await admin.from("agent_logs").insert({
    case_id: lostItem.id,
    agent: "handover",
    action: "code_issued",
    output: { matchId: match.id, expiresAt },
  });

  return {
    code,
    formattedCode: formatCode(code),
    expiresAt,
  };
}

/**
 * Verifies a one-time handover code scanned/entered by the finder, atomically
 * marks the handover completed and match/items returned, rewards trust scores,
 * and notifies both users. Returns a generic error on any failure.
 */
export async function confirmHandover(
  code: string,
  userId: string
): Promise<{ ok: true; matchId: string }> {
  const genericError = () =>
    new AgentError("INVALID_CODE", "Invalid or expired code", 400);

  const normalized = normalizeCode(code);
  if (normalized.length !== HANDOVER_CODE_LENGTH) {
    throw genericError();
  }

  const tokenHash = hashCode(normalized);
  const admin = createAdminClient();

  const { data: handover } = await admin
    .from("handovers")
    .select("id, match_id, status, token_expires_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (!handover || handover.status !== "pending") {
    throw genericError();
  }

  if (isExpired(handover.token_expires_at)) {
    throw genericError();
  }

  const { data: match } = await admin
    .from("matches")
    .select("id, lost_id, found_id, status")
    .eq("id", handover.match_id)
    .maybeSingle();

  if (!match || match.status !== "handover") {
    throw genericError();
  }

  const { data: items } = await admin
    .from("items")
    .select("id, user_id")
    .in("id", [match.lost_id, match.found_id]);

  const lostItem = items?.find((i) => i.id === match.lost_id);
  const foundItem = items?.find((i) => i.id === match.found_id);

  if (!lostItem || !foundItem || foundItem.user_id !== userId) {
    throw genericError();
  }

  // Atomic double-use protection: require status = 'pending' during update
  const nowIso = new Date().toISOString();
  const { data: claimedHandover, error: confirmError } = await admin
    .from("handovers")
    .update({
      status: "completed",
      used_at: nowIso,
    })
    .eq("id", handover.id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();

  if (confirmError || !claimedHandover) {
    throw genericError();
  }

  await Promise.all([
    admin
      .from("matches")
      .update({ status: "returned" })
      .eq("id", match.id),
    admin
      .from("items")
      .update({ status: "returned" })
      .in("id", [lostItem.id, foundItem.id]),
  ]);

  // Reward trust_score (+TRUST_REWARD_RETURN, capped at TRUST_MAX) for both users
  const userIds = Array.from(new Set([lostItem.user_id, foundItem.user_id]));
  const { data: profiles } = await admin
    .from("profiles")
    .select("id, trust_score")
    .in("id", userIds);

  await Promise.all(
    (profiles ?? []).map((profile) => {
      const nextScore = applyReturnReward(profile.trust_score ?? TRUST_MAX);
      return admin
        .from("profiles")
        .update({ trust_score: nextScore })
        .eq("id", profile.id);
    })
  );

  await admin.from("notifications").insert([
    {
      user_id: lostItem.user_id,
      match_id: match.id,
      message: "Handover confirmed! Your item is now marked as returned.",
      read: false,
    },
    {
      user_id: foundItem.user_id,
      match_id: match.id,
      message:
        "Handover confirmed, thank you! Your trust score has been rewarded.",
      read: false,
    },
  ]);

  await admin.from("agent_logs").insert([
    {
      case_id: lostItem.id,
      agent: "handover",
      action: "returned",
      output: { matchId: match.id, usedAt: nowIso },
    },
    {
      case_id: foundItem.id,
      agent: "handover",
      action: "returned",
      output: { matchId: match.id, usedAt: nowIso },
    },
  ]);

  return { ok: true, matchId: match.id };
}
