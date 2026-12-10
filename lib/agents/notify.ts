import "server-only";

import { NOTIFY_BOTH_THRESHOLD, POSSIBLE_THRESHOLD } from "@/lib/config";
import { createAdminClient } from "@/lib/supabase/server";

const OWNER_MATCH_MESSAGE = "We found a possible match for your lost item.";
const FINDER_MATCH_MESSAGE =
  "An owner may have been found for your item. We'll let you know if ownership is verified.";

interface NotifyMatchInput {
  matchId: string;
  lostItemId: string;
  foundItemId: string;
  lostUserId: string;
  foundUserId: string;
  score: number;
}

/**
 * Notification Agent helper: creates deduplicated in-app notifications
 * without exposing identities, contact details, or hidden verification details.
 */
export async function notifyMatch(input: NotifyMatchInput): Promise<void> {
  const {
    matchId,
    lostItemId,
    foundItemId,
    lostUserId,
    foundUserId,
    score,
  } = input;

  if (score < POSSIBLE_THRESHOLD) {
    return;
  }

  const admin = createAdminClient();
  const recipients: Array<{
    userId: string;
    caseId: string;
    role: "owner" | "finder";
    message: string;
  }> = [
    {
      userId: lostUserId,
      caseId: lostItemId,
      role: "owner",
      message: OWNER_MATCH_MESSAGE,
    },
  ];

  if (score >= NOTIFY_BOTH_THRESHOLD) {
    recipients.push({
      userId: foundUserId,
      caseId: foundItemId,
      role: "finder",
      message: FINDER_MATCH_MESSAGE,
    });
  }

  for (const recipient of recipients) {
    const { data: existing } = await admin
      .from("notifications")
      .select("id")
      .eq("match_id", matchId)
      .eq("user_id", recipient.userId)
      .limit(1)
      .maybeSingle();

    if (existing) {
      continue;
    }

    const { error: insertError } = await admin.from("notifications").insert({
      user_id: recipient.userId,
      message: recipient.message,
      match_id: matchId,
      read: false,
    });

    if (insertError) {
      await admin.from("agent_logs").insert({
        case_id: recipient.caseId,
        agent: "notification",
        action: "failed",
        output: {
          matchId,
          recipientRole: recipient.role,
          error: insertError.message,
        },
      });
      continue;
    }

    await admin.from("agent_logs").insert({
      case_id: recipient.caseId,
      agent: "notification",
      action: "sent",
      output: {
        matchId,
        recipientRole: recipient.role,
        score,
      },
    });
  }
}
