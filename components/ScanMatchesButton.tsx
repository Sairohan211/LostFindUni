"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

interface ScanMatchesButtonProps {
  itemId: string;
}

/**
 * Triggers the Matching Agent on demand for an open case and refreshes the view.
 */
export function ScanMatchesButton({ itemId }: ScanMatchesButtonProps) {
  const router = useRouter();
  const [scanning, setScanning] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleScan() {
    setScanning(true);
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/agents/matching", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId }),
      });

      const payload = (await response.json()) as {
        matchesCreated?: number;
        topScore?: number | null;
        error?: { message?: string };
      };

      if (!response.ok) {
        setErrorMessage(
          payload.error?.message || "Could not run matching right now."
        );
        return;
      }

      const created = payload.matchesCreated ?? 0;
      const topScore = payload.topScore;
      if (created > 0) {
        setStatusMessage(
          `Found ${created} new match${created === 1 ? "" : "es"}${
            typeof topScore === "number" ? ` (top score ${topScore}%)` : ""
          }.`
        );
      } else if (typeof topScore === "number") {
        setStatusMessage(
          topScore >= 50
            ? `Match check finished (top score ${topScore}%).`
            : `No matches reached the 50% threshold yet (top candidate ${topScore}%).`
        );
      } else {
        setStatusMessage(
          "No matching open reports met the category, time, and 2 km radius filters yet."
        );
      }

      router.refresh();
    } catch {
      setErrorMessage("Network error while checking for matches.");
    } finally {
      setScanning(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 pt-2">
      <button
        type="button"
        onClick={handleScan}
        disabled={scanning}
        className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {scanning ? "Scanning for matches..." : "Scan for matches now"}
      </button>

      {statusMessage ? (
        <p aria-live="polite" className="text-xs font-medium text-slate-700">
          {statusMessage}
        </p>
      ) : null}

      {errorMessage ? (
        <p role="alert" className="text-xs font-medium text-red-700">
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
