import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LIST_PAGE_SIZE, PUBLIC_SIGNED_URL_TTL_SECONDS } from "@/lib/config";
import { createAdminClient, createClient } from "@/lib/supabase/server";

interface CasesSearchParams {
  page?: string | string[];
  success?: string | string[];
  submitted?: string | string[];
  quality?: string | string[];
  qualityReason?: string | string[];
  degraded?: string | string[];
  escalated?: string | string[];
}

interface ItemRow {
  id: string;
  type: "lost" | "found";
  category: string | null;
  description: string | null;
  attributes: { public_summary?: string | null } | null;
  is_sensitive: boolean;
  public_image_path: string | null;
  status: string;
  created_at: string;
}

const STATUS_BADGE_CLASSES: Record<string, string> = {
  reported: "bg-slate-100 text-slate-700",
  matched: "bg-indigo-100 text-indigo-800",
  verifying: "bg-amber-100 text-amber-800",
  verified: "bg-emerald-100 text-emerald-800",
  handover: "bg-cyan-100 text-cyan-800",
  returned: "bg-emerald-600 text-white",
  rejected: "bg-red-100 text-red-800",
  expired: "bg-slate-200 text-slate-700",
  escalated: "bg-amber-100 text-amber-900 border border-amber-300",
};

function pickString(value: string | string[] | undefined): string | null {
  return typeof value === "string" ? value : null;
}

async function CasesContent({
  searchParams,
}: {
  searchParams: Promise<CasesSearchParams>;
}) {
  const params = await searchParams;
  const success = pickString(params.success);
  const submitted = pickString(params.submitted);
  const quality = pickString(params.quality);
  const qualityReason = pickString(params.qualityReason);
  const degraded = pickString(params.degraded);
  const escalated = pickString(params.escalated);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const rawPage = pickString(params.page);
  const parsedPage = rawPage ? Number(rawPage) : 1;
  const page =
    Number.isFinite(parsedPage) && parsedPage >= 1 ? Math.floor(parsedPage) : 1;
  const from = (page - 1) * LIST_PAGE_SIZE;
  const to = from + LIST_PAGE_SIZE - 1;

  const { data: rawItems, count } = await supabase
    .from("items")
    .select(
      "id, type, category, description, attributes, is_sensitive, public_image_path, status, created_at",
      { count: "exact" }
    )
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .range(from, to);

  const items = (rawItems ?? []) as ItemRow[];
  const totalCount = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / LIST_PAGE_SIZE));
  const itemIds = items.map((i) => i.id);

  // Compute match count and top score per item
  const matchStats = new Map<string, { count: number; topScore: number }>();
  if (itemIds.length > 0) {
    const idList = itemIds.join(",");
    const { data: matches } = await supabase
      .from("matches")
      .select("lost_id, found_id, score")
      .or(`lost_id.in.(${idList}),found_id.in.(${idList})`);

    for (const m of matches ?? []) {
      for (const id of [m.lost_id, m.found_id]) {
        if (!itemIds.includes(id)) continue;
        const current = matchStats.get(id) ?? { count: 0, topScore: 0 };
        matchStats.set(id, {
          count: current.count + 1,
          topScore: Math.max(current.topScore, m.score),
        });
      }
    }
  }

  // Generate 10-minute signed URLs on the server from public-safe-images only
  const signedUrls = new Map<string, string>();
  const publicPathsToSign = items.filter(
    (item) => item.public_image_path && item.status !== "escalated"
  );

  if (publicPathsToSign.length > 0) {
    const admin = createAdminClient();
    await Promise.all(
      publicPathsToSign.map(async (item) => {
        if (!item.public_image_path) return;
        const { data } = await admin.storage
          .from("public-safe-images")
          .createSignedUrl(
            item.public_image_path,
            PUBLIC_SIGNED_URL_TTL_SECONDS
          );
        if (data?.signedUrl) {
          signedUrls.set(item.id, data.signedUrl);
        }
      })
    );
  }

  const showSuccessBanner =
    success === "1" || submitted === "lost" || submitted === "found";

  return (
    <div className="space-y-6">
      {showSuccessBanner ? (
        <div className="space-y-3">
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
          >
            {submitted === "lost" || submitted === "found"
              ? `Your ${submitted} item report has been submitted and saved securely.`
              : "Your report has been submitted and saved securely."}
          </div>

          {quality === "poor" ? (
            <div
              role="status"
              className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            >
              <span className="font-semibold">Photo quality note:</span> The
              uploaded photo appears unclear
              {qualityReason ? ` (${qualityReason})` : ""}. Your report is
              saved, though a clearer, well-lit photo can improve matching
              accuracy.
            </div>
          ) : null}

          {escalated === "1" ? (
            <div
              role="status"
              className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-900"
            >
              Because this item may contain sensitive information, no public
              photo was created. It has been sent to the ID desk for manual
              review.
            </div>
          ) : null}

          {degraded === "1" ? (
            <div
              role="status"
              className="rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-sm text-slate-800"
            >
              Your report is saved, though automated image analysis ran in
              fallback mode.
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            My Cases
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track your lost and found reports, live agent activity, and match
            candidates.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/report/lost"
            className="inline-flex min-h-[44px] items-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700"
          >
            Report Lost
          </Link>
          <Link
            href="/report/found"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 shadow-xs transition-colors hover:bg-slate-50"
          >
            Report Found
          </Link>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center shadow-xs">
          <h2 className="text-lg font-semibold text-slate-900">
            No reports yet
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
            You haven&apos;t submitted any lost or found items yet. Start by
            reporting something you lost or found on campus.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/report/lost"
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              I lost something
            </Link>
            <Link
              href="/report/found"
              className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              I found something
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const stats = matchStats.get(item.id);
            const signedUrl = signedUrls.get(item.id);
            const isEscalated = item.status === "escalated";
            const summaryText =
              item.attributes?.public_summary ||
              item.description ||
              "No description";

            return (
              <Link
                key={item.id}
                href={`/cases/${item.id}`}
                className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition-all hover:border-indigo-300 hover:shadow-md"
              >
                {isEscalated ? (
                  <div className="flex h-40 w-full items-center justify-center border-b border-amber-200 bg-amber-50 px-4 text-center text-xs font-semibold text-amber-900">
                    Sent to the ID desk for manual review
                  </div>
                ) : signedUrl ? (
                  <div className="relative h-40 w-full overflow-hidden border-b border-slate-100 bg-slate-100">
                    <Image
                      src={signedUrl}
                      alt={item.category || "Item preview"}
                      fill
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      className="object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                    />
                  </div>
                ) : (
                  <div className="flex h-40 w-full items-center justify-center border-b border-slate-100 bg-slate-100 text-xs font-medium text-slate-400">
                    No public image
                  </div>
                )}

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${
                          item.type === "lost"
                            ? "bg-rose-100 text-rose-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {item.type}
                      </span>

                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                          STATUS_BADGE_CLASSES[item.status] ??
                          "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>

                    <h2 className="mt-3 text-base font-semibold capitalize text-slate-900 group-hover:text-indigo-700">
                      {item.category || "Item report"}
                    </h2>

                    <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                      {summaryText}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                    <time dateTime={item.created_at}>
                      {new Date(item.created_at).toLocaleDateString()}
                    </time>

                    {stats && stats.count > 0 ? (
                      <span className="font-semibold text-indigo-700">
                        {stats.count} match{stats.count === 1 ? "" : "es"} · Top{" "}
                        {stats.topScore}%
                      </span>
                    ) : (
                      <span>0 matches yet</span>
                    )}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {totalPages > 1 ? (
        <nav
          aria-label="Cases pagination"
          className="flex items-center justify-between border-t border-slate-200 pt-4"
        >
          <Link
            href={`/cases?page=${Math.max(1, page - 1)}`}
            aria-disabled={page <= 1}
            className={`inline-flex min-h-[44px] items-center rounded-xl border px-4 py-2 text-sm font-medium ${
              page <= 1
                ? "pointer-events-none border-slate-200 bg-slate-100 text-slate-400"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            Previous
          </Link>
          <span className="text-xs font-medium text-slate-600">
            Page {page} of {totalPages}
          </span>
          <Link
            href={`/cases?page=${Math.min(totalPages, page + 1)}`}
            aria-disabled={page >= totalPages}
            className={`inline-flex min-h-[44px] items-center rounded-xl border px-4 py-2 text-sm font-medium ${
              page >= totalPages
                ? "pointer-events-none border-slate-200 bg-slate-100 text-slate-400"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            Next
          </Link>
        </nav>
      ) : null}
    </div>
  );
}

export default function CasesPage({
  searchParams,
}: {
  searchParams: Promise<CasesSearchParams>;
}) {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
            Loading your cases...
          </div>
        }
      >
        <CasesContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
