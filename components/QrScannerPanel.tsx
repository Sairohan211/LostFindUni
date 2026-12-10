"use client";

import { Html5Qrcode } from "html5-qrcode";
import { useCallback, useEffect, useId, useRef, useState } from "react";

export function QrScannerPanel() {
  const readerId = useId().replaceAll(":", "_");
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const submittingRef = useRef(false);

  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [manualCode, setManualCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resultMessage, setResultMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
    if (!instance) {
      setScanning(false);
      return;
    }
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
      instance.clear();
    } catch {
      // Ignore cleanup errors when camera already stopped
    } finally {
      scannerRef.current = null;
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  const submitCode = useCallback(
    async (rawCode: string) => {
      if (submittingRef.current) return;
      const trimmed = rawCode.trim();
      if (!trimmed) {
        setErrorMessage("Please enter or scan a handover code.");
        return;
      }

      submittingRef.current = true;
      setSubmitting(true);
      setErrorMessage(null);
      setResultMessage(null);

      try {
        const response = await fetch("/api/agents/handover/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: trimmed }),
        });

        const data = (await response.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: { message?: string };
        };

        if (!response.ok || !data.ok) {
          setErrorMessage(data.error?.message || "Invalid or expired code");
        } else {
          setResultMessage("Handover confirmed, thank you");
          setManualCode("");
        }
      } catch {
        setErrorMessage("Network error while confirming handover.");
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    []
  );

  async function handleStartCamera() {
    setCameraError(null);
    setErrorMessage(null);
    setResultMessage(null);

    if (scanning) {
      await stopCamera();
      return;
    }

    try {
      const scanner = new Html5Qrcode(readerId);
      scannerRef.current = scanner;
      setScanning(true);

      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          void (async () => {
            await stopCamera();
            await submitCode(decodedText);
          })();
        },
        () => {
          // Ignore per-frame decode misses while scanning
        }
      );
    } catch {
      await stopCamera();
      setCameraError(
        "Unable to access camera. Check browser permissions or enter the code manually below."
      );
    }
  }

  async function handleManualSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await stopCamera();
    await submitCode(manualCode);
  }

  return (
    <div className="space-y-6">
      {/* Camera QR scanner */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Scan Owner&apos;s QR Code
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Point your camera at the QR code shown by the item owner.
            </p>
          </div>

          <button
            type="button"
            onClick={handleStartCamera}
            disabled={submitting}
            className={`inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 ${
              scanning
                ? "bg-red-600 text-white hover:bg-red-700"
                : "bg-indigo-600 text-white hover:bg-indigo-700"
            }`}
          >
            {scanning ? "Stop camera" : "Start camera scan"}
          </button>
        </div>

        {cameraError ? (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            {cameraError}
          </div>
        ) : null}

        <div
          id={readerId}
          className={`mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-950/5 ${
            scanning ? "min-h-[260px]" : "hidden"
          }`}
        />
      </section>

      {/* Manual fallback */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">
          Or Enter Code Manually
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Type the 12-character code shown below the owner&apos;s QR (dashes
          optional).
        </p>

        <form onSubmit={handleManualSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="manual-handover-code"
              className="mb-1.5 block text-sm font-medium text-slate-800"
            >
              One-time handover code
            </label>
            <input
              id="manual-handover-code"
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              disabled={submitting}
              autoComplete="off"
              placeholder="XXXX-XXXX-XXXX"
              aria-describedby={
                errorMessage ? "handover-confirm-error" : undefined
              }
              className="min-h-[44px] w-full max-w-sm rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-base uppercase tracking-wider text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 disabled:opacity-60"
          >
            {submitting ? "Confirming..." : "Confirm handover"}
          </button>
        </form>
      </section>

      {/* Live status & error output */}
      <div aria-live="polite" className="min-h-[24px]">
        {resultMessage ? (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900"
          >
            {resultMessage}
          </div>
        ) : null}
      </div>

      {errorMessage ? (
        <div
          id="handover-confirm-error"
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {errorMessage}
        </div>
      ) : null}
    </div>
  );
}
