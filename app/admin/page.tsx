import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ADMIN_PAGE_SIZE } from "@/lib/config";
import { createAdminClient, createClient } from "@/lib/supabase/server";

interface AdminSearchParams {
  page?: string | string[];
}

interface EscalatedItemRow {
  id: string;
  type: "lost" | "found";
  category: string | null;
  description: string | null;
  escalation_reason: string | null;
  created_at: string;
}

async function AdminQueueContent({
  searchParams,
}: {
  searchParams: Promise<AdminSearchParams>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "admin") {
    notFound();
  }

  const params = await searchParams;
  const rawPage = typeof params.page === "string" ? Number(params.page) : 1;
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const from = (page - 1) * ADMIN_PAGE_SIZE;
  const to = from + ADMIN_PAGE_SIZE - 1;

  const admin = createAdminClient();
  const { data: items, count } = await admin
    .from("items")
    .select("id, type, category, description, escalation_reason, created_at", {
      count: "exact",
    })
    .eq("status", "escalated")
    .order("created_at", { ascending: false })
    .range(from, to);

  const rows = (items ?? []) as EscalatedItemRow[];
  const totalCount = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / ADMIN_PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Admin Escalation Queue
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review sensitive or low-confidence cases flagged for manual handling
            ({totalCount} total).
          </p>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">
            No escalated items
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            All escalated cases have been reviewed.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((item) => (
            <Link
              key={item.id}
              href={`/admin/items/${item.id}`}
              className="block rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-all hover:border-indigo-300 hover:shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                      item.type === "lost"
                        ? "bg-rose-100 text-rose-800"
                        : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    {item.type}
                  </span>
                  <span className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                    Escalated
                  </span>
                  <h2 className="text-base font-semibold capitalize text-slate-900">
                    {item.category || "Uncategorized item"}
                  </h2>
                </div>
                <time
                  dateTime={item.created_at}
                  className="text-xs text-slate-500"
                >
                  {new Date(item.created_at).toLocaleString()}
                </time>
              </div>

              <p className="mt-2 line-clamp-2 text-sm text-slate-700">
                {item.description || "No public description"}
              </p>

              {item.escalation_reason ? (
                <p className="mt-2 text-xs font-medium text-amber-800">
                  Reason: {item.escalation_reason}
                </p>
              ) : null}
            </Link>
          ))}
        </div>
      )}

      {totalPages > 1 ? (
        <nav
          aria-label="Admin queue pagination"
          className="flex items-center justify-between border-t border-slate-200 pt-4"
        >
          <Link
            href={`/admin?page=${Math.max(1, page - 1)}`}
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
            href={`/admin?page=${Math.min(totalPages, page + 1)}`}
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

export default function AdminPage({
  searchParams,
}: {
  searchParams: Promise<AdminSearchParams>;
}) {
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
            Loading escalation queue...
          </div>
        }
      >
        <AdminQueueContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
