"use client";

import dynamic from "next/dynamic";

const QrScannerPanel = dynamic(
  () => import("@/components/QrScannerPanel").then((mod) => mod.QrScannerPanel),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
        Loading scanner...
      </div>
    ),
  }
);

export function ScanClient() {
  return <QrScannerPanel />;
}
