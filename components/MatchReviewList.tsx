"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { TRUST_MIN_CLAIM } from "@/lib/config";

export interface MatchBreakdown {
  embedding?: number;
  attributes?: number;
  location?: number;
  time?: number;
}

export interface MatchReviewItem {
  id: string;
  score: number;
  status: string;
  reasons: string[] | null;
  breakdown: MatchBreakdown | null;
  distanceKm: number | null;
  handover?: {
    pickupPointName: string | null;
    scheduledTime: string | null;
  } | null;
  foundItem: {
    id: string;
    category: string | null;
    publicSummary: string | null;
    description: string | null;
    locationNote: string | null;
    eventTime: string | null;
    publicImageUrl: string | null;
  };
}

interface MatchReviewListProps {
  lostItemId: string;
  matches: MatchReviewItem[];
  trustScore: number;
}

function formatDistance(distanceKm: number | null): string {
  if (distanceKm === null || !Number.isFinite(distanceKm)) {
    return "Location not specified";
  }
  const meters = Math.round(distanceKm * 1000);
  if (meters < 1000) return `${meters} m away`;
  return `${distanceKm.toFixed(2)} km away`;
}

function SignalBar({ label, value }: { label: string; value?: number }) {
  const pct =
    typeof value === "number" && Number.isFinite(value)
      ? Math.round(Math.max(0, Math.min(1, value)) * 100)
      : null;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px] text-slate-600">
        <span>{label}</span>
        <span className="font-medium">{pct !== null ? `${pct}%` : "—"}</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
        <div
          className="h-full rounded-full bg-indigo-600"
          style={{ width: `${pct ?? 0}%` }}
        />
      </div>
    </div>
  );
}

export function MatchReviewList({
  lostItemId,
  matches,
  trustScore,
}: MatchReviewListProps) {
  const router = useRouter();
  const [pendingMatchId, setPendingMatchId] = useState<string | null>(null);
  const [errorByMatch, setErrorByMatch] = useState<Record<string, string>>({});

  const claimingBlocked = trustScore < TRUST_MIN_CLAIM;

  async function handleRespond(matchId: string, action: "claim" | "dismiss") {
    if (pendingMatchId) return;
    setErrorByMatch((prev) => ({ ...prev, [matchId]: "" }));
    setPendingMatchId(matchId);

    try {
      const response = await fetch(`/api/matches/${matchId}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        error?: { message?: string } | string;
      };

      if (!response.ok) {
        const message =
          typeof data.error === "string"
            ? data.error
            : data.error?.message || "Could not submit your response.";
        setErrorByMatch((prev) => ({
          ...prev,
          [matchId]: message,
        }));
        setPendingMatchId(null);
        return;
      }

      setPendingMatchId(null);
      router.refresh();
    } catch {
      setErrorByMatch((prev) => ({
        ...prev,
        [matchId]: "Network error while updating match.",
      }));
      setPendingMatchId(null);
    }
  }

  if (matches.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">
          Candidate Matches
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          No candidate matches yet. We are watching all new found reports and
          will notify you automatically when a match appears.
        </p>
      </div>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-slate-900">
          Candidate Matches ({matches.length})
        </h2>
        {claimingBlocked ? (
          <span className="rounded-lg border border-red-200 bg-red-50 px-3 py-1 text-xs font-medium text-red-800">
            Claiming disabled: trust score ({trustScore}) is below 40.
          </span>
        ) : null}
      </div>

      {matches.map((match) => {
        const isStrong = match.score >= 80;
        const isSuggested = match.status === "suggested";
        const isPending = pendingMatchId === match.id;
        const matchError = errorByMatch[match.id];

        return (
          <article
            key={match.id}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            {/* Header & score gauge */}
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      isStrong
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {isStrong ? "Strong 80+" : "Possible 50-79"}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium capitalize text-slate-700">
                    {match.status}
                  </span>
                  <span className="text-xs text-slate-500">
                    {formatDistance(match.distanceKm)}
                  </span>
                </div>
                <p className="text-sm font-medium capitalize text-slate-800">
                  {match.foundItem.category || "Found item"}
                </p>
              </div>

              <div className="w-full max-w-[180px]">
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>Match Score</span>
                  <span>{match.score}%</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full ${
                      isStrong ? "bg-emerald-600" : "bg-amber-500"
                    }`}
                    style={{ width: `${match.score}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Body: public-safe image + summary + reasons */}
            <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-3">
              <div className="relative h-48 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                {match.foundItem.publicImageUrl ? (
                  <Image
                    src={match.foundItem.publicImageUrl}
                    alt="Redacted public-safe photo of matched found item"
                    fill
                    sizes="(max-width: 768px) 100vw, 33vw"
                    className="object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center px-4 text-center text-xs font-medium text-slate-500">
                    Image hidden to protect privacy
                  </div>
                )}
              </div>

              <div className="space-y-4 md:col-span-2">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Found Item Summary
                  </h3>
                  <p className="mt-1 text-sm text-slate-800">
                    {match.foundItem.publicSummary ||
                      match.foundItem.description ||
                      "No public description available."}
                  </p>
                  {match.foundItem.locationNote ? (
                    <p className="mt-1 text-xs text-slate-500">
                      Location note: {match.foundItem.locationNote}
                    </p>
                  ) : null}
                </div>

                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Why it matched
                  </h3>
                  {match.reasons && match.reasons.length > 0 ? (
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm text-slate-700">
                      {match.reasons.map((reason, idx) => (
                        <li key={idx}>{reason}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-xs text-slate-500">
                      Matched based on overall description, timing, and
                      proximity.
                    </p>
                  )}
                </div>

                {/* Per-signal breakdown */}
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-100 bg-slate-50 p-3 sm:grid-cols-4">
                  <SignalBar
                    label="Semantic"
                    value={match.breakdown?.embedding}
                  />
                  <SignalBar
                    label="Attributes"
                    value={match.breakdown?.attributes}
                  />
                  <SignalBar
                    label="Location"
                    value={match.breakdown?.location}
                  />
                  <SignalBar label="Time" value={match.breakdown?.time} />
                </div>
              </div>
            </div>

            {matchError ? (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-800"
              >
                {matchError}
              </div>
            ) : null}

            {/* Action buttons */}
            {isSuggested ? (
              <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => handleRespond(match.id, "claim")}
                  disabled={isPending || claimingBlocked}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isPending ? "Saving..." : "This might be mine"}
                </button>
                <button
                  type="button"
                  onClick={() => handleRespond(match.id, "dismiss")}
                  disabled={isPending}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Not mine
                </button>
              </div>
            ) : match.status === "claimed" ? (
              <p className="mt-4 border-t border-slate-100 pt-3 text-xs font-medium text-indigo-700">
                Marked as possibly yours — ownership verification comes next.
              </p>
            ) : match.status === "verified" ? (
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <p className="text-xs font-medium text-emerald-800">
                  Ownership verified! Schedule a safe campus pickup.
                </p>
                <Link
                  href={`/cases/${lostItemId}/handover/${match.id}`}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700"
                >
                  Arrange handover
                </Link>
              </div>
            ) : match.status === "handover" ? (
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <div className="space-y-0.5 text-xs text-slate-700">
                  <p className="font-semibold text-cyan-800">
                    Handover scheduled
                  </p>
                  <p>
                    Pickup:{" "}
                    <span className="font-medium">
                      {match.handover?.pickupPointName || "Campus pickup point"}
                    </span>
                    {match.handover?.scheduledTime
                      ? ` · ${new Date(match.handover.scheduledTime).toLocaleString()}`
                      : ""}
                  </p>
                </div>
                <Link
                  href={`/cases/${lostItemId}/handover/${match.id}`}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700"
                >
                  Show my code
                </Link>
              </div>
            ) : match.status === "returned" ? (
              <div
                role="status"
                className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900"
              >
                Item returned — handover completed successfully.
              </div>
            ) : null}
          </article>
        );
      })}
    </section>
  );
}
