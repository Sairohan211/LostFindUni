import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { HandoverPlanner } from "@/components/HandoverPlanner";
import { suggestHandover } from "@/lib/agents/handover";
import { createAdminClient, createClient } from "@/lib/supabase/server";

const uuidSchema = z.string().uuid();

async function HandoverContent({
  params,
}: {
  params: Promise<{ id: string; matchId: string }>;
}) {
  const { id: itemId, matchId } = await params;

  if (
    !uuidSchema.safeParse(itemId).success ||
    !uuidSchema.safeParse(matchId).success
  ) {
    notFound();
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const admin = createAdminClient();
  const [{ data: item }, { data: match }] = await Promise.all([
    admin
      .from("items")
      .select("id, type, user_id, category, description")
      .eq("id", itemId)
      .maybeSingle(),
    admin
      .from("matches")
      .select("id, lost_id, status")
      .eq("id", matchId)
      .maybeSingle(),
  ]);

  if (
    !item ||
    !match ||
    item.user_id !== user.id ||
    item.type !== "lost" ||
    match.lost_id !== item.id
  ) {
    notFound();
  }

  if (
    match.status !== "verified" &&
    match.status !== "handover" &&
    match.status !== "returned"
  ) {
    notFound();
  }

  const { data: existingHandover } = await admin
    .from("handovers")
    .select("id, pickup_point_id, scheduled_time, status")
    .eq("match_id", match.id)
    .maybeSingle();

  if (match.status === "returned") {
    return (
      <div className="space-y-6">
        <Link
          href={`/cases/${item.id}`}
          className="inline-flex min-h-[44px] items-center text-sm font-medium text-indigo-600 hover:text-indigo-700"
        >
          &larr; Back to case
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Item Handover
        </h1>
        <HandoverPlanner
          matchId={match.id}
          matchStatus={match.status}
          pickupPoints={[]}
          initialPickupPointId=""
          initialScheduledTimeIso=""
          existingHandoverStatus={existingHandover?.status ?? "completed"}
        />
      </div>
    );
  }

  const suggestion = await suggestHandover(match.id, user.id);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/cases/${item.id}`}
          className="inline-flex min-h-[44px] items-center text-sm font-medium text-indigo-600 hover:text-indigo-700"
        >
          &larr; Back to case
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Arrange Safe Handover
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          For your {item.category || "lost item"} —{" "}
          {item.description?.slice(0, 120)}
        </p>
      </div>

      <HandoverPlanner
        matchId={match.id}
        matchStatus={match.status}
        pickupPoints={suggestion.allPickupPoints}
        initialPickupPointId={
          existingHandover?.pickup_point_id ?? suggestion.pickupPoint.id
        }
        initialScheduledTimeIso={
          existingHandover?.scheduled_time ?? suggestion.suggestedTime
        }
        existingHandoverStatus={existingHandover?.status ?? null}
      />
    </div>
  );
}

export default function HandoverPage({
  params,
}: {
  params: Promise<{ id: string; matchId: string }>;
}) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
            Loading handover planner...
          </div>
        }
      >
        <HandoverContent params={params} />
      </Suspense>
    </main>
  );
}
