"use client";

import QRCode from "qrcode";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { PickupPointRecord } from "@/lib/agents/handover";

interface HandoverPlannerProps {
  matchId: string;
  matchStatus: string;
  pickupPoints: PickupPointRecord[];
  initialPickupPointId: string;
  initialScheduledTimeIso: string;
  existingHandoverStatus: string | null;
}

function toLocalDateTimeValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function HandoverPlanner({
  matchId,
  matchStatus,
  pickupPoints,
  initialPickupPointId,
  initialScheduledTimeIso,
  existingHandoverStatus,
}: HandoverPlannerProps) {
  const router = useRouter();

  const [pickupPointId, setPickupPointId] = useState(initialPickupPointId);
  const [scheduledLocal, setScheduledLocal] = useState(() =>
    toLocalDateTimeValue(initialScheduledTimeIso)
  );
  const [planned, setPlanned] = useState(
    matchStatus === "handover" || existingHandoverStatus === "pending"
  );
  const [planning, setPlanning] = useState(false);
  const [planMessage, setPlanMessage] = useState<string | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);

  const [issuingCode, setIssuingCode] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [issuedCode, setIssuedCode] = useState<{
    code: string;
    formattedCode: string;
    expiresAt: string;
    qrDataUrl: string;
  } | null>(null);

  const selectedPoint = pickupPoints.find((p) => p.id === pickupPointId);
  const isCompleted =
    matchStatus === "returned" || existingHandoverStatus === "completed";

  async function handlePlanSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (planning || isCompleted) return;

    setPlanError(null);
    setPlanMessage(null);

    const parsedDate = new Date(scheduledLocal);
    if (!scheduledLocal || Number.isNaN(parsedDate.getTime())) {
      setPlanError("Please enter a valid pickup date and time.");
      return;
    }

    setPlanning(true);
    try {
      const response = await fetch("/api/agents/handover/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          matchId,
          pickupPointId,
          scheduledTime: parsedDate.toISOString(),
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        error?: { message?: string };
      };

      if (!response.ok) {
        setPlanError(
          data.error?.message || "Could not schedule handover. Please try again."
        );
        setPlanning(false);
        return;
      }

      setPlanned(true);
      setIssuedCode(null);
      setPlanMessage(
        `Pickup scheduled at ${selectedPoint?.name ?? "selected point"} for ${parsedDate.toLocaleString()}.`
      );
      setPlanning(false);
      router.refresh();
    } catch {
      setPlanError("Network error while scheduling handover.");
      setPlanning(false);
    }
  }

  async function handleIssueCode() {
    if (issuingCode || !planned || isCompleted) return;
    setCodeError(null);
    setIssuingCode(true);

    try {
      const response = await fetch("/api/agents/handover/code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matchId }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        code?: string;
        formattedCode?: string;
        expiresAt?: string;
        error?: { message?: string };
      };

      if (!response.ok || !data.code || !data.formattedCode || !data.expiresAt) {
        setCodeError(
          data.error?.message || "Could not generate one-time handover code."
        );
        setIssuingCode(false);
        return;
      }

      const qrDataUrl = await QRCode.toDataURL(data.code, {
        width: 240,
        margin: 2,
      });

      setIssuedCode({
        code: data.code,
        formattedCode: data.formattedCode,
        expiresAt: data.expiresAt,
        qrDataUrl,
      });
      setIssuingCode(false);
    } catch {
      setCodeError("Could not generate QR code. Please try again.");
      setIssuingCode(false);
    }
  }

  if (isCompleted) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-emerald-900 shadow-sm"
      >
        <h2 className="text-lg font-semibold">Handover Complete</h2>
        <p className="mt-1 text-sm">
          This item has been returned and your trust score has been updated.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Step 1: Choose pickup point and scheduled time */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">
          Step 1: Choose Safe Pickup Point &amp; Time
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Suggested based on where the item was found. Schedule between 30
          minutes and 72 hours from now.
        </p>

        {planError ? (
          <div
            id="plan-error"
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {planError}
          </div>
        ) : null}

        {planMessage ? (
          <div
            role="status"
            aria-live="polite"
            className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
          >
            {planMessage}
          </div>
        ) : null}

        <form onSubmit={handlePlanSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="pickupPointId"
              className="mb-1.5 block text-sm font-medium text-slate-800"
            >
              Campus pickup point
            </label>
            <select
              id="pickupPointId"
              value={pickupPointId}
              onChange={(e) => setPickupPointId(e.target.value)}
              disabled={planning}
              aria-describedby={planError ? "plan-error" : undefined}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            >
              {pickupPoints.map((point) => (
                <option key={point.id} value={point.id}>
                  {point.name}
                  {point.description ? ` — ${point.description}` : ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="scheduledTime"
              className="mb-1.5 block text-sm font-medium text-slate-800"
            >
              Pickup date &amp; time
            </label>
            <input
              id="scheduledTime"
              type="datetime-local"
              required
              value={scheduledLocal}
              onChange={(e) => setScheduledLocal(e.target.value)}
              disabled={planning}
              aria-describedby={planError ? "plan-error" : undefined}
              className="min-h-[44px] w-full max-w-sm rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
          </div>

          <button
            type="submit"
            disabled={planning}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:opacity-60"
          >
            {planning
              ? "Saving handover plan..."
              : planned
                ? "Update pickup plan"
                : "Confirm pickup plan"}
          </button>
        </form>
      </section>

      {/* Step 2: One-time handover code & QR */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">
          Step 2: One-Time Handover Code
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Show this to the finder at the pickup point so they can confirm the
          return.
        </p>
        <p className="mt-1 text-xs font-medium text-amber-800">
          Note: Generating a new code immediately invalidates any earlier code.
        </p>

        {codeError ? (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {codeError}
          </div>
        ) : null}

        <div className="mt-4">
          <button
            type="button"
            onClick={handleIssueCode}
            disabled={!planned || issuingCode}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {issuingCode ? "Generating code..." : "Show my one-time code"}
          </button>
          {!planned ? (
            <p className="mt-2 text-xs text-slate-500">
              Complete Step 1 first to unlock your one-time handover code.
            </p>
          ) : null}
        </div>

        {issuedCode ? (
          <div
            aria-live="polite"
            className="mt-6 flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={issuedCode.qrDataUrl}
              alt={`One-time handover QR code for ${issuedCode.formattedCode}`}
              className="h-56 w-56 rounded-xl border border-slate-200 bg-white p-2"
            />
            <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Manual Entry Code
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tracking-widest text-slate-900 sm:text-3xl">
              {issuedCode.formattedCode}
            </p>
            <p className="mt-2 text-sm font-medium text-slate-700">
              Show this to the finder at the pickup point
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Expires on {new Date(issuedCode.expiresAt).toLocaleString()}
            </p>
          </div>
        ) : null}
      </section>
    </div>
  );
}
