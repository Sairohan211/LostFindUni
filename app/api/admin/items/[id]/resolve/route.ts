import { NextResponse } from "next/server";
import { z } from "zod";
import {
  apiError,
  parseJsonBody,
  parseUuidParam,
  requireAuth,
  requireRateLimit,
} from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/server";

const bodySchema = z.object({
  action: z.enum(["requeue", "returned", "expired"]),
  note: z.string().trim().max(500).optional().default(""),
});

const ACTION_TO_STATUS: Record<"requeue" | "returned" | "expired", string> = {
  requeue: "reported",
  returned: "returned",
  expired: "expired",
};

/**
 * POST /api/admin/items/[id]/resolve
 * Resolves an escalated item in the admin review queue.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const rateLimited = requireRateLimit(auth.user.id, "admin:resolve");
  if (rateLimited) return rateLimited;

  const { data: profile } = await auth.supabase
    .from("profiles")
    .select("role")
    .eq("id", auth.user.id)
    .maybeSingle();

  if (profile?.role !== "admin") {
    return apiError("FORBIDDEN", "Admin access required.", 403);
  }

  const rawParams = await context.params;
  const parsedId = parseUuidParam(rawParams.id, "Invalid item ID.");
  if (parsedId.errorResponse) return parsedId.errorResponse;

  const parsedBody = await parseJsonBody(request, bodySchema);
  if (parsedBody.errorResponse) return parsedBody.errorResponse;

  const itemId = parsedId.id;
  const { action, note } = parsedBody.data;
  const nextStatus = ACTION_TO_STATUS[action];

  const admin = createAdminClient();
  const updatePayload: { status: string; escalation_reason?: null } = {
    status: nextStatus,
  };
  if (action === "requeue") {
    updatePayload.escalation_reason = null;
  }

  const { data: updated, error: updateError } = await admin
    .from("items")
    .update(updatePayload)
    .eq("id", itemId)
    .select("id")
    .maybeSingle();

  if (updateError) {
    return apiError("INTERNAL_ERROR", "Could not update item status.", 500);
  }

  if (!updated) {
    return apiError("NOT_FOUND", "Item not found.", 404);
  }

  await admin.from("agent_logs").insert({
    case_id: itemId,
    agent: "admin",
    action,
    output: {
      adminId: auth.user.id,
      note: note || null,
      nextStatus,
    },
  });

  return NextResponse.json({ ok: true, status: nextStatus });
}
