import Link from "next/link";
import { ScanClient } from "@/components/ScanClient";

export default function ScanPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="mb-6">
        <Link
          href="/cases"
          className="inline-flex min-h-[44px] items-center text-sm font-medium text-indigo-600 hover:text-indigo-700"
        >
          &larr; Back to My Cases
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Confirm Handover
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Scan the owner&apos;s QR code or enter their one-time code to complete
          the return.
        </p>
      </div>
      <ScanClient />
    </main>
  );
}
