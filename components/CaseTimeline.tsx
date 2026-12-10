"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export interface TimelineLogItem {
  id: string;
  agent: string;
  action: string;
  created_at: string;
}

interface CaseTimelineProps {
  caseId: string;
  currentStatus: string;
  escalationReason?: string | null;
  initialLogs: TimelineLogItem[];
}

const MAIN_STEPS = [
  { key: "reported", label: "Reported" },
  { key: "matched", label: "Matched" },
  { key: "verifying", label: "Verifying" },
  { key: "verified", label: "Verified" },
  { key: "handover", label: "Handover" },
  { key: "returned", label: "Returned" },
] as const;

const SIDE_STATE_BANNERS: Record<
  string,
  { title: string; fallbackBody: string; classes: string }
> = {
  escalated: {
    title: "Sent to the ID desk for manual review",
    fallbackBody:
      "This case was flagged for manual staff review to protect sensitive information.",
    classes: "border-amber-200 bg-amber-50 text-amber-900",
  },
  rejected: {
    title: "Case rejected",
    fallbackBody: "This case could not proceed and was marked as rejected.",
    classes: "border-red-200 bg-red-50 text-red-900",
  },
  expired: {
    title: "Case expired",
    fallbackBody: "This report has expired after the retention window.",
    classes: "border-slate-300 bg-slate-100 text-slate-800",
  },
};

function formatFriendlyLogLabel(agent: string, action: string): string {
  const key = `${agent.toLowerCase()}:${action.toLowerCase()}`;
  const labels: Record<string, string> = {
    "intake:started": "Intake Agent: started analysing your report",
    "intake:analysed": "Intake Agent: analysed item attributes and photo",
    "intake:completed": "Intake Agent: completed privacy check and indexing",
    "intake:failed": "Intake Agent: saved report using fallback indexing",
    "matching:started": "Matching Agent: scanning open reports",
    "matching:candidates_found": "Matching Agent: shortlisted similar items",
    "matching:filtered":
      "Matching Agent: checked category, location, and time window",
    "matching:reranked": "Matching Agent: evaluated match explanations",
    "matching:completed": "Matching Agent: completed match scan",
    "matching:skipped": "Matching Agent: waiting for item indexing",
    "matching:escalated":
      "Matching Agent: routed sensitive item to the ID desk",
    "matching:owner_claimed": "Matching Agent: owner marked a possible match",
    "matching:owner_dismissed": "Matching Agent: owner dismissed a suggestion",
    "matching:failed": "Matching Agent: encountered a matching error",
    "notification:sent": "Notification Agent: sent an in-app alert",
    "notification:failed": "Notification Agent: could not deliver alert",
    "verification:started": "Verification Agent: prepared ownership questions",
    "verification:passed": "Verification Agent: ownership verified",
    "verification:failed": "Verification Agent: verification attempt failed",
    "handover:planned": "Handover Agent: scheduled pickup point and time",
    "handover:code_issued": "Handover Agent: issued one-time handover code",
    "handover:returned": "Handover Agent: confirmed item return",
    "handover:scheduled": "Handover Agent: scheduled pickup QR code",
    "handover:completed": "Handover Agent: confirmed item return",
    "admin:viewed_private_image": "Admin Review: inspected private image",
    "admin:requeue": "Admin Review: requeued item for review",
    "admin:returned": "Admin Review: marked item as returned",
    "admin:expired": "Admin Review: marked item as expired",
  };

  if (labels[key]) return labels[key];

  const agentTitle = agent
    ? `${agent.charAt(0).toUpperCase()}${agent.slice(1)} Agent`
    : "System Agent";
  const actionLabel = action.replaceAll("_", " ");
  return `${agentTitle}: ${actionLabel}`;
}

export function CaseTimeline({
  caseId,
  currentStatus,
  escalationReason,
  initialLogs,
}: CaseTimelineProps) {
  const router = useRouter();
  const [realtimeLogs, setRealtimeLogs] = useState<TimelineLogItem[]>([]);

  // Subscribe to live agent_logs inserts for this case_id (never render raw output jsonb)
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`case_logs:${caseId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "agent_logs",
          filter: `case_id=eq.${caseId}`,
        },
        (payload) => {
          const row = payload.new as {
            id?: string;
            agent?: string;
            action?: string;
            created_at?: string;
          };
          if (!row?.id || !row?.agent || !row?.action || !row?.created_at) {
            return;
          }
          const nextEntry: TimelineLogItem = {
            id: row.id,
            agent: row.agent,
            action: row.action,
            created_at: row.created_at,
          };
          setRealtimeLogs((prev) => {
            if (prev.some((item) => item.id === nextEntry.id)) return prev;
            return [...prev, nextEntry];
          });

          if (
            (row.agent === "matching" &&
              (row.action === "completed" || row.action === "owner_claimed")) ||
            row.agent === "verification" ||
            row.agent === "handover"
          ) {
            router.refresh();
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [caseId, router]);

  const seenIds = new Set<string>();
  const logs: TimelineLogItem[] = [];
  for (const entry of [...initialLogs, ...realtimeLogs]) {
    if (seenIds.has(entry.id)) continue;
    seenIds.add(entry.id);
    logs.push(entry);
  }

  const activeIndex = MAIN_STEPS.findIndex((s) => s.key === currentStatus);
  const sideBanner = SIDE_STATE_BANNERS[currentStatus];

  return (
    <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-slate-900">Case Timeline</h2>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          Live updates active
        </span>
      </div>

      {sideBanner ? (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${sideBanner.classes}`}
        >
          <p className="font-semibold">{sideBanner.title}</p>
          <p className="mt-0.5 text-xs opacity-90">
            {escalationReason || sideBanner.fallbackBody}
          </p>
        </div>
      ) : null}

      {/* Stepper: vertical on mobile, horizontal on sm+ */}
      <ol className="flex flex-col gap-3 sm:grid sm:grid-cols-6 sm:gap-2">
        {MAIN_STEPS.map((step, index) => {
          const isCompleted = activeIndex > index;
          const isCurrent = activeIndex === index;

          return (
            <li
              key={step.key}
              className="flex items-center gap-3 sm:flex-col sm:items-center sm:text-center"
            >
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                  isCurrent
                    ? "border-indigo-600 bg-indigo-600 text-white ring-4 ring-indigo-100"
                    : isCompleted
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : "border-slate-300 bg-slate-50 text-slate-500"
                }`}
              >
                {isCompleted ? "✓" : index + 1}
              </div>
              <span
                className={`text-xs font-medium ${
                  isCurrent
                    ? "font-semibold text-indigo-700"
                    : isCompleted
                      ? "text-emerald-700"
                      : "text-slate-500"
                }`}
              >
                {step.label}
                <span className="sr-only">
                  {isCurrent
                    ? " (current step)"
                    : isCompleted
                      ? " (completed)"
                      : " (pending)"}
                </span>
              </span>
            </li>
          );
        })}
      </ol>

      {/* Activity feed from agent_logs */}
      <div className="border-t border-slate-100 pt-5">
        <h3 className="mb-3 text-sm font-semibold text-slate-800">
          Agent Activity
        </h3>
        {logs.length === 0 ? (
          <p className="text-sm text-slate-500">
            No agent activity recorded yet.
          </p>
        ) : (
          <ul aria-live="polite" className="space-y-2.5">
            {logs.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-sm"
              >
                <span className="font-medium text-slate-800">
                  {formatFriendlyLogLabel(entry.agent, entry.action)}
                </span>
                <time
                  dateTime={entry.created_at}
                  className="text-xs text-slate-500"
                >
                  {new Date(entry.created_at).toLocaleString()}
                </time>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
