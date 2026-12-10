"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

interface AdminResolveFormProps {
  itemId: string;
  isSensitive: boolean;
  currentStatus: string;
}

export function AdminResolveForm({
  itemId,
  isSensitive,
  currentStatus,
}: AdminResolveFormProps) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [submittingAction, setSubmittingAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  async function handleAction(action: "requeue" | "returned" | "expired") {
    if (submittingAction) return;
    setError(null);
    setStatusMessage(null);
    setSubmittingAction(action);

    try {
      const response = await fetch(`/api/admin/items/${itemId}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, note }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        status?: string;
        error?: { message?: string };
      };

      if (!response.ok) {
        setError(data.error?.message || "Could not resolve case.");
        setSubmittingAction(null);
        return;
      }

      setStatusMessage(
        `Case updated to "${data.status ?? action}". Refreshing...`
      );
      setSubmittingAction(null);
      router.refresh();
    } catch {
      setError("Network error while updating case.");
      setSubmittingAction(null);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">
          Resolve Escalated Case
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Current status:{" "}
          <span className="font-semibold capitalize">{currentStatus}</span>
        </p>
        {isSensitive ? (
          <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            Note: Requeuing sets status to &quot;reported&quot;, and sensitive
            items still skip automatic matching.
          </p>
        ) : null}
      </div>

      {error ? (
        <div
          id="admin-resolve-error"
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      ) : null}

      {statusMessage ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {statusMessage}
        </div>
      ) : null}

      <div>
        <label
          htmlFor="admin-note"
          className="mb-1.5 block text-sm font-medium text-slate-800"
        >
          Review note (logged to audit trail)
        </label>
        <textarea
          id="admin-note"
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          disabled={Boolean(submittingAction)}
          aria-describedby={error ? "admin-resolve-error" : undefined}
          placeholder="e.g., Verified ID desk handoff or blurred manually"
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
        />
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => handleAction("requeue")}
          disabled={Boolean(submittingAction)}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {submittingAction === "requeue"
            ? "Requeuing..."
            : "Requeue (set reported)"}
        </button>

        <button
          type="button"
          onClick={() => handleAction("returned")}
          disabled={Boolean(submittingAction)}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {submittingAction === "returned"
            ? "Updating..."
            : "Mark Returned"}
        </button>

        <button
          type="button"
          onClick={() => handleAction("expired")}
          disabled={Boolean(submittingAction)}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {submittingAction === "expired" ? "Updating..." : "Mark Expired"}
        </button>
      </div>
    </section>
  );
}
