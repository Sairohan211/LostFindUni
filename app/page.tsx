import Link from "next/link";

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col items-center px-4 py-16 sm:px-6 sm:py-24">
      <section className="max-w-3xl text-center">
        <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-indigo-700">
          Campus Lost &amp; Found Automation
        </span>
        <h1 className="mt-5 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
          Reunite lost belongings faster with multi-agent AI.
        </h1>
        <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg">
          Report a missing item or log something you found—our AI agents match
          photos, locations, and details privately and verify ownership before
          handover.
        </p>

        <div className="mt-10 grid w-full grid-cols-1 gap-4 sm:grid-cols-2">
          <Link
            href="/report/lost"
            className="flex min-h-[112px] flex-col items-center justify-center rounded-2xl bg-indigo-600 px-6 py-6 text-center text-white shadow-sm transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
          >
            <span className="text-xl font-bold">I lost something</span>
            <span className="mt-1 text-sm text-indigo-100">
              Describe your item &amp; get instant AI match alerts
            </span>
          </Link>

          <Link
            href="/report/found"
            className="flex min-h-[112px] flex-col items-center justify-center rounded-2xl border border-slate-300 bg-white px-6 py-6 text-center text-slate-900 shadow-sm transition-colors hover:border-emerald-500 hover:bg-emerald-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
          >
            <span className="text-xl font-bold">I found something</span>
            <span className="mt-1 text-sm text-slate-600">
              Upload a photo with automatic privacy redaction
            </span>
          </Link>
        </div>
      </section>
    </main>
  );
}
