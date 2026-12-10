import { Suspense } from "react";
import { ReportForm } from "@/components/ReportForm";

export default function ReportFoundPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Report a Found Item
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Upload a clear photo (kept private until reviewed), mark where you
          found it, and note where the item is stored.
        </p>
      </div>
      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
            Loading report form...
          </div>
        }
      >
        <ReportForm type="found" />
      </Suspense>
    </main>
  );
}
