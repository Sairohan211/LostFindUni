import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { DashboardVisuals } from "@/components/DashboardVisuals";
import { dashboardStatsSchema, type DashboardStats } from "@/lib/dashboard";
import { createClient } from "@/lib/supabase/server";

const DASHBOARD_CACHE_TTL_MS = 60_000;

let cachedDashboardStats: {
  data: DashboardStats;
  expiresAt: number;
} | null = null;

async function getCachedDashboardStats(
  supabase: SupabaseClient
): Promise<DashboardStats | null> {
  if (cachedDashboardStats && Date.now() < cachedDashboardStats.expiresAt) {
    return cachedDashboardStats.data;
  }

  const { data, error } = await supabase.rpc("dashboard_stats");
  if (error || !data) {
    return null;
  }

  const parsed = dashboardStatsSchema.safeParse(data);
  if (!parsed.success) {
    return null;
  }

  cachedDashboardStats = {
    data: parsed.data,
    expiresAt: Date.now() + DASHBOARD_CACHE_TTL_MS,
  };
  return parsed.data;
}

async function DashboardContent() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const stats = await getCachedDashboardStats(supabase);

  if (!stats || stats.total_reports === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Impact Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Campus recovery metrics, match quality, and location hotspots.
          </p>
        </div>

        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center shadow-xs">
          <h2 className="text-lg font-semibold text-slate-900">
            No report metrics yet
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
            Submit lost or found reports to see live recovery rates, category
            breakdowns, and anonymized campus hotspots.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/report/lost"
              className="inline-flex min-h-[44px] items-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Report Lost Item
            </Link>
            <Link
              href="/report/found"
              className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              Report Found Item
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Impact Dashboard
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Privacy-preserving campus aggregates (refreshed every 60 seconds).
        </p>
      </div>

      {/* Key Metric Cards */}
      <section
        aria-label="Key recovery metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Recovery Rate
          </p>
          <p className="mt-2 text-3xl font-bold text-emerald-700">
            {stats.recovery_rate}%
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {stats.returned_count} of {stats.total_reports} reports returned
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Avg Time to Return
          </p>
          <p className="mt-2 text-3xl font-bold text-indigo-700">
            {stats.avg_hours_to_return !== null
              ? `${stats.avg_hours_to_return} hrs`
              : "—"}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            From lost report to QR confirmation
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Total Reports
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-900">
            {stats.total_reports}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {stats.lost_count} lost · {stats.found_count} found
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Items Returned
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-900">
            {stats.returned_count}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Verification pass rate:{" "}
            {stats.verification_pass_rate !== null
              ? `${stats.verification_pass_rate}%`
              : "N/A"}
          </p>
        </div>
      </section>

      <DashboardVisuals stats={stats} />
    </div>
  );
}

export default function DashboardPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
            Loading dashboard metrics...
          </div>
        }
      >
        <DashboardContent />
      </Suspense>
    </main>
  );
}
