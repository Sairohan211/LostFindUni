import { Suspense } from "react";
import { ReportForm } from "@/components/ReportForm";

export default function ReportLostPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Report a Lost Item
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Share public-safe details, where and when you lost it, and optional
          private notes to verify ownership.
        </p>
      </div>
      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
            Loading report form...
          </div>
        }
      >
        <ReportForm type="lost" />
      </Suspense>
    </main>
  );
}
