import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import {
  CaseTimeline,
  type TimelineLogItem,
} from "@/components/CaseTimeline";
import {
  MatchReviewList,
  type MatchBreakdown,
  type MatchReviewItem,
} from "@/components/MatchReviewList";
import { ScanMatchesButton } from "@/components/ScanMatchesButton";
import { PUBLIC_SIGNED_URL_TTL_SECONDS } from "@/lib/config";
import { createAdminClient, createClient } from "@/lib/supabase/server";

const uuidSchema = z.string().uuid();

interface CaseItemRow {
  id: string;
  type: "lost" | "found";
  user_id: string;
  category: string | null;
  description: string | null;
  attributes: {
    brand?: string | null;
    color?: string | null;
    material?: string | null;
    condition?: string | null;
    distinguishing_marks?: string[];
    public_summary?: string | null;
  } | null;
  is_sensitive: boolean;
  public_image_path: string | null;
  location_note: string | null;
  event_time: string | null;
  time_window_end: string | null;
  status: string;
  escalation_reason: string | null;
  created_at: string;
}

interface MatchedFoundItemRow {
  id: string;
  category: string | null;
  description: string | null;
  attributes: { public_summary?: string | null } | null;
  public_image_path: string | null;
  is_sensitive: boolean;
  status: string;
  event_time: string | null;
  location_note: string | null;
}

async function CaseDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    notFound();
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: item } = await supabase
    .from("items")
    .select(
      "id, type, user_id, category, description, attributes, is_sensitive, public_image_path, location_note, event_time, time_window_end, status, escalation_reason, created_at"
    )
    .eq("id", id)
    .maybeSingle<CaseItemRow>();

  if (!item || item.user_id !== user.id) {
    notFound();
  }

  // Owner's own private notes (owner only)
  const { data: ownSecrets } = await supabase
    .from("item_secrets")
    .select("owner_private_notes")
    .eq("item_id", item.id)
    .maybeSingle();

  const privateNoteText =
    typeof (ownSecrets?.owner_private_notes as { text?: string } | null)
      ?.text === "string"
      ? (ownSecrets?.owner_private_notes as { text: string }).text
      : null;

  // Signed URL for owner's own public-safe image (if not escalated)
  const admin = createAdminClient();
  let ownPublicImageUrl: string | null = null;
  if (item.public_image_path && item.status !== "escalated") {
    const { data: signed } = await admin.storage
      .from("public-safe-images")
      .createSignedUrl(item.public_image_path, PUBLIC_SIGNED_URL_TTL_SECONDS);
    ownPublicImageUrl = signed?.signedUrl ?? null;
  }

  // Initial agent logs (explicitly exclude raw `output` jsonb)
  const { data: rawLogs } = await supabase
    .from("agent_logs")
    .select("id, agent, action, created_at")
    .eq("case_id", item.id)
    .order("created_at", { ascending: true });

  const initialLogs = (rawLogs ?? []) as TimelineLogItem[];

  // Matches section
  let lostMatchesForReview: MatchReviewItem[] = [];
  let userTrustScore = 100;
  let foundMatchCount = 0;
  let foundHasClaimed = false;
  let foundActiveHandover: {
    pickupPointName: string | null;
    scheduledTime: string | null;
  } | null = null;
  let foundReturned = item.status === "returned";

  if (item.type === "lost") {
    const { data: profile } = await supabase
      .from("profiles")
      .select("trust_score")
      .eq("id", user.id)
      .maybeSingle();
    userTrustScore = profile?.trust_score ?? 100;

    const { data: matchRows } = await admin
      .from("matches")
      .select("id, found_id, score, reasons, status")
      .eq("lost_id", item.id)
      .order("score", { ascending: false });

    const matchIds = (matchRows ?? []).map((m) => m.id);
    const handoverByMatchId = new Map<
      string,
      { pickupPointName: string | null; scheduledTime: string | null }
    >();

    if (matchIds.length > 0) {
      const { data: handoverRows } = await admin
        .from("handovers")
        .select("match_id, scheduled_time, pickup_point_id")
        .in("match_id", matchIds);

      const pointIds = Array.from(
        new Set(
          (handoverRows ?? [])
            .map((h) => h.pickup_point_id)
            .filter((pid): pid is string => Boolean(pid))
        )
      );
      const pointNameById = new Map<string, string>();
      if (pointIds.length > 0) {
        const { data: pointRows } = await admin
          .from("pickup_points")
          .select("id, name")
          .in("id", pointIds);
        for (const pt of pointRows ?? []) {
          pointNameById.set(pt.id, pt.name);
        }
      }

      for (const h of handoverRows ?? []) {
        handoverByMatchId.set(h.match_id, {
          pickupPointName: h.pickup_point_id
            ? (pointNameById.get(h.pickup_point_id) ?? null)
            : null,
          scheduledTime: h.scheduled_time ?? null,
        });
      }
    }

    const foundIds = (matchRows ?? []).map((m) => m.found_id);
    const foundItemsById = new Map<string, MatchedFoundItemRow>();

    if (foundIds.length > 0) {
      // Select ONLY public columns of matched found items; never item_secrets or user_id
      const { data: foundRows } = await admin
        .from("items")
        .select(
          "id, category, description, attributes, public_image_path, is_sensitive, status, event_time, location_note"
        )
        .in("id", foundIds);

      for (const row of (foundRows ?? []) as MatchedFoundItemRow[]) {
        foundItemsById.set(row.id, row);
      }
    }

    lostMatchesForReview = await Promise.all(
      (matchRows ?? []).map(async (m) => {
        const found = foundItemsById.get(m.found_id);
        let publicImageUrl: string | null = null;

        if (
          found?.public_image_path &&
          !found.is_sensitive &&
          found.status !== "escalated"
        ) {
          const { data: signed } = await admin.storage
            .from("public-safe-images")
            .createSignedUrl(
              found.public_image_path,
              PUBLIC_SIGNED_URL_TTL_SECONDS
            );
          publicImageUrl = signed?.signedUrl ?? null;
        }

        const reasonsObj = (m.reasons ?? {}) as {
          reasons?: string[] | null;
          breakdown?: MatchBreakdown | null;
          distance_km?: number | null;
        };

        return {
          id: m.id,
          score: m.score,
          status: m.status,
          reasons: Array.isArray(reasonsObj.reasons)
            ? reasonsObj.reasons
            : null,
          breakdown: reasonsObj.breakdown ?? null,
          distanceKm:
            typeof reasonsObj.distance_km === "number"
              ? reasonsObj.distance_km
              : null,
          handover: handoverByMatchId.get(m.id) ?? null,
          foundItem: {
            id: m.found_id,
            category: found?.category ?? null,
            publicSummary: found?.attributes?.public_summary ?? null,
            description: found?.description ?? null,
            locationNote: found?.location_note ?? null,
            eventTime: found?.event_time ?? null,
            publicImageUrl,
          },
        };
      })
    );
  } else {
    // Found item owner sees only high-level status or handover schedule, never claimant identity/scores
    const { data: foundMatches } = await supabase
      .from("matches")
      .select("id, status")
      .eq("found_id", item.id);

    foundMatchCount = foundMatches?.length ?? 0;
    foundHasClaimed = Boolean(
      foundMatches?.some((m) => m.status === "claimed")
    );
    foundReturned =
      foundReturned ||
      Boolean(foundMatches?.some((m) => m.status === "returned"));

    const handoverMatch = foundMatches?.find((m) => m.status === "handover");
    if (handoverMatch) {
      const { data: handoverRow } = await supabase
        .from("handovers")
        .select("pickup_point_id, scheduled_time")
        .eq("match_id", handoverMatch.id)
        .maybeSingle();

      let pickupPointName: string | null = null;
      if (handoverRow?.pickup_point_id) {
        const { data: pt } = await supabase
          .from("pickup_points")
          .select("name")
          .eq("id", handoverRow.pickup_point_id)
          .maybeSingle();
        pickupPointName = pt?.name ?? null;
      }

      foundActiveHandover = {
        pickupPointName,
        scheduledTime: handoverRow?.scheduled_time ?? null,
      };
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/cases"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-700"
        >
          &larr; Back to My Cases
        </Link>
      </div>

      {/* Item summary */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
            {item.status === "escalated" ? (
              <div className="flex h-56 w-full items-center justify-center bg-amber-50 px-4 text-center text-xs font-semibold text-amber-900">
                Sent to the ID desk for manual review
              </div>
            ) : ownPublicImageUrl ? (
              <div className="relative h-56 w-full">
                <Image
                  src={ownPublicImageUrl}
                  alt="Your item public-safe image"
                  fill
                  sizes="(max-width: 768px) 100vw, 33vw"
                  className="object-cover"
                />
              </div>
            ) : (
              <div className="flex h-56 w-full items-center justify-center px-4 text-center text-xs font-medium text-slate-500">
                No public image available
              </div>
            )}
          </div>

          <div className="space-y-4 md:col-span-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${
                  item.type === "lost"
                    ? "bg-rose-100 text-rose-800"
                    : "bg-emerald-100 text-emerald-800"
                }`}
              >
                {item.type}
              </span>
              <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold capitalize text-indigo-800">
                {item.status}
              </span>
              {item.is_sensitive ? (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                  Sensitive item
                </span>
              ) : null}
            </div>

            <div>
              <h1 className="text-2xl font-bold capitalize tracking-tight text-slate-900">
                {item.category || `${item.type} item`}
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-700">
                {item.attributes?.public_summary || item.description}
              </p>
            </div>

            <dl className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-2">
              {item.attributes?.brand ? (
                <div>
                  <dt className="font-medium text-slate-500">Brand</dt>
                  <dd className="mt-0.5 text-slate-900">
                    {item.attributes.brand}
                  </dd>
                </div>
              ) : null}
              {item.attributes?.color ? (
                <div>
                  <dt className="font-medium text-slate-500">Color</dt>
                  <dd className="mt-0.5 text-slate-900">
                    {item.attributes.color}
                  </dd>
                </div>
              ) : null}
              {item.attributes?.material ? (
                <div>
                  <dt className="font-medium text-slate-500">Material</dt>
                  <dd className="mt-0.5 text-slate-900">
                    {item.attributes.material}
                  </dd>
                </div>
              ) : null}
              {item.attributes?.condition ? (
                <div>
                  <dt className="font-medium text-slate-500">Condition</dt>
                  <dd className="mt-0.5 text-slate-900">
                    {item.attributes.condition}
                  </dd>
                </div>
              ) : null}
              {item.location_note ? (
                <div className="sm:col-span-2">
                  <dt className="font-medium text-slate-500">Location note</dt>
                  <dd className="mt-0.5 text-slate-900">
                    {item.location_note}
                  </dd>
                </div>
              ) : null}
              {item.event_time ? (
                <div className="sm:col-span-2">
                  <dt className="font-medium text-slate-500">
                    {item.type === "lost" ? "Lost time window" : "Found at"}
                  </dt>
                  <dd className="mt-0.5 text-slate-900">
                    {new Date(item.event_time).toLocaleString()}
                    {item.time_window_end
                      ? ` — ${new Date(item.time_window_end).toLocaleString()}`
                      : ""}
                  </dd>
                </div>
              ) : null}
            </dl>

            {privateNoteText ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Your private notes (visible only to you)
                </p>
                <p className="mt-1 text-sm text-slate-800">{privateNoteText}</p>
              </div>
            ) : null}

            {(item.status === "reported" || item.status === "matched") &&
            !item.is_sensitive ? (
              <ScanMatchesButton itemId={item.id} />
            ) : null}
          </div>
        </div>
      </section>

      {/* Live timeline + Realtime activity */}
      <CaseTimeline
        caseId={item.id}
        currentStatus={item.status}
        escalationReason={item.escalation_reason}
        initialLogs={initialLogs}
      />

      {/* Matches section */}
      {item.type === "lost" ? (
        <MatchReviewList
          lostItemId={item.id}
          matches={lostMatchesForReview}
          trustScore={userTrustScore}
        />
      ) : (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">
            Recovery Status
          </h2>
          {foundReturned ? (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
            >
              Handover confirmed — this item has been returned to its owner.
              Thank you!
            </div>
          ) : foundActiveHandover ? (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-cyan-200 bg-cyan-50 px-4 py-4">
              <div className="space-y-1 text-sm text-cyan-950">
                <p className="font-semibold">Handover scheduled</p>
                <p>
                  Pickup point:{" "}
                  <span className="font-medium">
                    {foundActiveHandover.pickupPointName ||
                      "Campus pickup point"}
                  </span>
                </p>
                {foundActiveHandover.scheduledTime ? (
                  <p>
                    Time:{" "}
                    <span className="font-medium">
                      {new Date(
                        foundActiveHandover.scheduledTime
                      ).toLocaleString()}
                    </span>
                  </p>
                ) : null}
              </div>
              <Link
                href="/scan"
                className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700"
              >
                Scan owner&apos;s code
              </Link>
            </div>
          ) : (
            <p className="text-sm text-slate-600">
              {foundHasClaimed
                ? "Someone believes this item is theirs. We'll ask them to answer verification questions before scheduling a handover."
                : foundMatchCount > 0
                  ? "A possible owner has been found. We'll ask them to verify."
                  : "No matching lost reports yet. We are watching automatically and will alert you if an owner is found."}
            </p>
          )}
        </section>
      )}
    </div>
  );
}

export default function CaseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
            Loading case details...
          </div>
        }
      >
        <CaseDetailContent params={params} />
      </Suspense>
    </main>
  );
}
