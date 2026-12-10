"use client";

import imageCompression from "browser-image-compression";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { z } from "zod";
import { DEFAULT_MAP_CENTER } from "@/lib/config";
import { redactImage } from "@/lib/redact";
import { createClient } from "@/lib/supabase/client";

const LocationPicker = dynamic(
  () => import("@/components/LocationPicker").then((mod) => mod.LocationPicker),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-64 w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-sm text-slate-500 sm:h-72">
        Loading map...
      </div>
    ),
  }
);

type ReportType = "lost" | "found";
type VoiceLang = "en-IN" | "hi-IN" | "te-IN";
type FoundCustody =
  | "With me"
  | "Left at a pickup point"
  | "Left where I found it";

interface PickupPoint {
  id: string;
  name: string;
  description: string | null;
}

interface SpeechRecognitionResultItem {
  transcript: string;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<SpeechRecognitionResultItem>>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

interface WindowWithSpeech extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

interface ReportFormProps {
  type: ReportType;
}

function subscribeNoop() {
  return () => {};
}

function getSpeechSupportedSnapshot(): boolean {
  const win = window as WindowWithSpeech;
  return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
}

function getSpeechSupportedServerSnapshot(): boolean {
  return false;
}

function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ReportForm({ type }: ReportFormProps) {
  const router = useRouter();
  const isLost = type === "lost";
  const isFound = type === "found";

  // Photo state
  const [compressedPhoto, setCompressedPhoto] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  // Text state
  const [description, setDescription] = useState("");
  const [privateDetails, setPrivateDetails] = useState("");

  // Voice input state
  const speechSupported = useSyncExternalStore(
    subscribeNoop,
    getSpeechSupportedSnapshot,
    getSpeechSupportedServerSnapshot
  );
  const [voiceLang, setVoiceLang] = useState<VoiceLang>("en-IN");
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  // Location state
  const [lat, setLat] = useState<number>(DEFAULT_MAP_CENTER.lat);
  const [lng, setLng] = useState<number>(DEFAULT_MAP_CENTER.lng);
  const [locationNote, setLocationNote] = useState("");

  // Time state
  const [eventTime, setEventTime] = useState(() => {
    const now = new Date();
    if (isLost) {
      now.setHours(now.getHours() - 1);
    }
    return toLocalDateTimeInputValue(now);
  });
  const [timeWindowEnd, setTimeWindowEnd] = useState(() =>
    toLocalDateTimeInputValue(new Date())
  );

  // Found-only custody & pickup points
  const [custody, setCustody] = useState<FoundCustody>("With me");
  const [pickupPoints, setPickupPoints] = useState<PickupPoint[]>([]);
  const [pickupPointId, setPickupPointId] = useState("");
  const [loadingPickupPoints, setLoadingPickupPoints] = useState(false);

  // Submission & validation state
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitStage, setSubmitStage] = useState<
    "Saving report" | "Analysing photo" | "Protecting privacy" | "Finishing" | null
  >(null);

  // Clean up any active speech recognition on unmount
  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  // Load pickup_points for the Found form
  useEffect(() => {
    if (!isFound) return;
    let active = true;
    const supabase = createClient();

    async function loadPickupPoints() {
      setLoadingPickupPoints(true);
      const { data, error } = await supabase
        .from("pickup_points")
        .select("id, name, description")
        .order("name", { ascending: true });

      if (!active) return;
      setLoadingPickupPoints(false);
      if (!error && data) {
        setPickupPoints(data);
        if (data.length > 0) {
          setPickupPointId((prev) => prev || data[0].id);
        }
      }
    }

    loadPickupPoints();
    return () => {
      active = false;
    };
  }, [isFound]);

  // Clean up object URLs on change/unmount
  useEffect(() => {
    return () => {
      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl);
      }
    };
  }, [photoPreviewUrl]);

  const handleLocationChange = useCallback((nextLat: number, nextLng: number) => {
    setLat(nextLat);
    setLng(nextLng);
  }, []);

  async function handleFileSelected(file: File | undefined) {
    if (!file) return;
    setFieldErrors((prev) => ({ ...prev, photo: "" }));
    setSubmitError(null);
    setCompressingPhoto(true);

    try {
      const compressed = await imageCompression(file, {
        maxWidthOrHeight: 1024,
        fileType: "image/jpeg",
        useWebWorker: true,
        initialQuality: 0.85,
      });

      const jpegFile = new File([compressed], "upload.jpg", {
        type: "image/jpeg",
      });
      const preview = URL.createObjectURL(jpegFile);

      setPhotoPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return preview;
      });
      setCompressedPhoto(jpegFile);
    } catch {
      setFieldErrors((prev) => ({
        ...prev,
        photo: "Could not process that image. Please try another photo.",
      }));
    } finally {
      setCompressingPhoto(false);
    }
  }

  function handleRemovePhoto() {
    setCompressedPhoto(null);
    setPhotoPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (cameraInputRef.current) cameraInputRef.current.value = "";
  }

  function handleToggleVoice() {
    setVoiceError(null);

    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const win = window as WindowWithSpeech;
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceError("Voice input is not supported in this browser.");
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = voiceLang;
      recognition.interimResults = false;
      recognition.continuous = false;

      recognition.onresult = (event) => {
        const parts: string[] = [];
        for (let i = 0; i < event.results.length; i += 1) {
          const item = event.results[i]?.[0]?.transcript;
          if (item) parts.push(item.trim());
        }
        const transcript = parts.join(" ").trim();
        if (transcript) {
          setDescription((prev) =>
            prev.trim() ? `${prev.trim()} ${transcript}` : transcript
          );
          setFieldErrors((prev) => ({ ...prev, description: "" }));
        }
      };

      recognition.onerror = (event) => {
        setListening(false);
        setVoiceError(`Voice error: ${event.error}. You can keep typing below.`);
      };

      recognition.onend = () => {
        setListening(false);
      };

      recognitionRef.current = recognition;
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
      setVoiceError("Could not start microphone. Please type your description.");
    }
  }

  function validateForm() {
    const errors: Record<string, string> = {};

    const baseSchema = z.object({
      description: z
        .string()
        .trim()
        .min(5, "Please describe the item (at least 5 characters).")
        .max(2000, "Description must be 2000 characters or fewer."),
      lat: z.number().finite("Please pick a valid location on the map."),
      lng: z.number().finite("Please pick a valid location on the map."),
      eventTime: z.string().min(1, "Please enter a date and time."),
    });

    const parsed = baseSchema.safeParse({
      description,
      lat,
      lng,
      eventTime,
    });

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!errors[key]) errors[key] = issue.message;
      }
    }

    if (isFound && !compressedPhoto) {
      errors.photo = "A photo is required when reporting a found item.";
    }

    const startDate = new Date(eventTime);
    if (Number.isNaN(startDate.getTime())) {
      errors.eventTime = "Please enter a valid date and time.";
    } else if (isFound && startDate.getTime() > Date.now()) {
      errors.eventTime = "Found time cannot be in the future.";
    }

    if (isLost) {
      if (!timeWindowEnd) {
        errors.timeWindowEnd = "Please enter the end of the lost time window.";
      } else {
        const endDate = new Date(timeWindowEnd);
        if (Number.isNaN(endDate.getTime())) {
          errors.timeWindowEnd = "Please enter a valid end date and time.";
        } else if (
          !Number.isNaN(startDate.getTime()) &&
          endDate.getTime() < startDate.getTime()
        ) {
          errors.timeWindowEnd =
            "Lost end time must not be before the start time.";
        }
      }
    }

    if (isFound && custody === "Left at a pickup point" && !pickupPointId) {
      errors.pickupPointId = "Please select a pickup point.";
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || compressingPhoto) return;

    setSubmitError(null);
    if (!validateForm()) return;

    setSubmitting(true);
    setSubmitStage("Saving report");
    const supabase = createClient();

    let uploadedImagePath: string | null = null;
    let createdItemId: string | null = null;
    let savedToDb = false;

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new Error("Your session expired. Please sign in again.");
      }

      // 4a. Upload original compressed JPEG to private-images bucket only
      if (compressedPhoto) {
        const objectPath = `${user.id}/${crypto.randomUUID()}.jpg`;
        const { error: uploadError } = await supabase.storage
          .from("private-images")
          .upload(objectPath, compressedPhoto, {
            contentType: "image/jpeg",
            upsert: false,
          });

        if (uploadError) {
          throw new Error(`Photo upload failed: ${uploadError.message}`);
        }
        uploadedImagePath = objectPath;
      }

      // Build public-safe location_note (including found custody choice)
      let finalLocationNote: string | null = locationNote.trim() || null;
      if (isFound) {
        const selectedPickup = pickupPoints.find(
          (p) => p.id === pickupPointId
        );
        const custodyLabel =
          custody === "Left at a pickup point" && selectedPickup
            ? `Left at a pickup point (${selectedPickup.name})`
            : custody;

        finalLocationNote = finalLocationNote
          ? `${custodyLabel} — ${finalLocationNote}`
          : custodyLabel;
      }

      // 4b. Insert public-safe item row into items (never include private details)
      const { data: insertedItem, error: itemError } = await supabase
        .from("items")
        .insert({
          type,
          user_id: user.id,
          description: description.trim(),
          lat,
          lng,
          location_note: finalLocationNote,
          event_time: new Date(eventTime).toISOString(),
          time_window_end: isLost
            ? new Date(timeWindowEnd).toISOString()
            : null,
          status: "reported",
        })
        .select("id")
        .single();

      if (itemError || !insertedItem) {
        throw new Error(
          itemError?.message || "Could not save your item report."
        );
      }
      createdItemId = insertedItem.id;

      // 4c. Insert private details and private image path into item_secrets
      const trimmedPrivate = privateDetails.trim();
      const { error: secretsError } = await supabase
        .from("item_secrets")
        .insert({
          item_id: insertedItem.id,
          private_image_path: uploadedImagePath,
          owner_private_notes: trimmedPrivate ? { text: trimmedPrivate } : null,
        });

      if (secretsError) {
        throw new Error(
          `Could not save private verification details: ${secretsError.message}`
        );
      }

      // Report is now durably saved in DB; subsequent AI/redaction errors must never delete it
      savedToDb = true;

      let qualityFlag: string | null = null;
      let qualityReason: string | null = null;
      let degradedFlag = false;
      let escalatedFlag = false;

      try {
        setSubmitStage("Analysing photo");
        const intakeResponse = await fetch("/api/agents/intake", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemId: insertedItem.id }),
        });

        if (!intakeResponse.ok) {
          degradedFlag = true;
        } else {
          const intakeData = (await intakeResponse.json()) as {
            degraded?: boolean;
            isSensitive?: boolean;
            redactionBoxes?: number[][];
            allowPublicImage?: boolean;
            photoQuality?: "good" | "poor" | null;
            photoQualityReason?: string | null;
          };

          if (intakeData.degraded) {
            degradedFlag = true;
          }
          if (intakeData.photoQuality === "poor") {
            qualityFlag = "poor";
            qualityReason = intakeData.photoQualityReason ?? null;
          }
          if (intakeData.isSensitive && !intakeData.allowPublicImage) {
            escalatedFlag = true;
          }

          // Burn redaction boxes on client and upload ONLY the redacted copy to public-safe-images
          if (compressedPhoto && intakeData.allowPublicImage) {
            setSubmitStage("Protecting privacy");
            const redactedBlob = await redactImage(
              compressedPhoto,
              intakeData.redactionBoxes ?? []
            );

            const publicPath = `${user.id}/${insertedItem.id}.jpg`;
            const { error: publicUploadError } = await supabase.storage
              .from("public-safe-images")
              .upload(publicPath, redactedBlob, {
                contentType: "image/jpeg",
                upsert: false,
              });

            if (publicUploadError) {
              throw new Error(publicUploadError.message);
            }

            setSubmitStage("Finishing");
            const finalizeResponse = await fetch(
              "/api/agents/intake/finalize",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  itemId: insertedItem.id,
                  path: publicPath,
                }),
              }
            );

            if (!finalizeResponse.ok) {
              degradedFlag = true;
            }
          } else {
            setSubmitStage("Finishing");
          }
        }
      } catch {
        // Keep the saved report intact even if AI analysis or public redaction fails
        degradedFlag = true;
      }

      // Fire matching agent asynchronously without blocking redirect; server logs any failures
      void fetch("/api/agents/matching", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: insertedItem.id }),
        keepalive: true,
      }).catch(() => {});

      const params = new URLSearchParams({
        success: "1",
        submitted: type,
      });
      if (qualityFlag === "poor") {
        params.set("quality", "poor");
        if (qualityReason) params.set("qualityReason", qualityReason);
      }
      if (degradedFlag) params.set("degraded", "1");
      if (escalatedFlag) params.set("escalated", "1");

      router.push(`/cases?${params.toString()}`);
      router.refresh();
    } catch (err) {
      if (!savedToDb) {
        // 4d. Roll back partial records/files on DB/upload failure
        if (createdItemId) {
          await supabase.from("items").delete().eq("id", createdItemId);
        }
        if (uploadedImagePath) {
          await supabase.storage
            .from("private-images")
            .remove([uploadedImagePath]);
        }
      }

      setSubmitError(
        err instanceof Error
          ? err.message
          : "Something went wrong while submitting your report."
      );
      setSubmitStage(null);
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-7 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
    >
      {submitError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {submitError}
        </div>
      ) : null}

      {/* Photo section */}
      <section className="space-y-3" aria-labelledby="photo-section-label">
        <div className="flex items-center justify-between">
          <span
            id="photo-section-label"
            className="block text-sm font-semibold text-slate-900"
          >
            Photo {isFound ? "(required)" : "(optional)"}
          </span>
          <span className="text-xs text-slate-500">
            Stored privately; auto-compressed to JPEG
          </span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          disabled={submitting || compressingPhoto}
          onChange={(e) => handleFileSelected(e.target.files?.[0])}
          aria-describedby={fieldErrors.photo ? "photo-error" : undefined}
          className="sr-only"
          id="photo-upload"
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          disabled={submitting || compressingPhoto}
          onChange={(e) => handleFileSelected(e.target.files?.[0])}
          aria-describedby={fieldErrors.photo ? "photo-error" : undefined}
          className="sr-only"
          id="photo-camera"
        />

        {photoPreviewUrl ? (
          <div className="space-y-3">
            <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photoPreviewUrl}
                alt="Selected item preview"
                className="max-h-72 w-full object-contain"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-600">
                Ready ({Math.round((compressedPhoto?.size ?? 0) / 1024)} KB)
              </span>
              <button
                type="button"
                onClick={handleRemovePhoto}
                disabled={submitting}
                className="inline-flex min-h-[44px] items-center rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
              >
                Remove photo
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center">
            <p className="text-sm text-slate-600">
              {compressingPhoto
                ? "Compressing image..."
                : isFound
                  ? "Upload a clear photo or take one with your camera."
                  : "Optionally attach a photo of the item or a similar model."}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <label
                htmlFor="photo-upload"
                className="inline-flex min-h-[44px] cursor-pointer items-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700"
              >
                Choose photo
              </label>
              <label
                htmlFor="photo-camera"
                className="inline-flex min-h-[44px] cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-100"
              >
                Use camera
              </label>
            </div>
          </div>
        )}

        {fieldErrors.photo ? (
          <p
            id="photo-error"
            role="alert"
            className="text-xs font-medium text-red-700"
          >
            {fieldErrors.photo}
          </p>
        ) : null}
      </section>

      {/* Public description + voice input */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="description"
            className="block text-sm font-semibold text-slate-900"
          >
            Describe the item. Do not include secret details.
          </label>

          {speechSupported ? (
            <div className="flex items-center gap-2">
              <label htmlFor="voice-lang" className="sr-only">
                Voice language
              </label>
              <select
                id="voice-lang"
                value={voiceLang}
                onChange={(e) => setVoiceLang(e.target.value as VoiceLang)}
                disabled={submitting || listening}
                className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-600 focus:outline-none"
              >
                <option value="en-IN">English (en-IN)</option>
                <option value="hi-IN">Hindi (hi-IN)</option>
                <option value="te-IN">Telugu (te-IN)</option>
              </select>

              <button
                type="button"
                onClick={handleToggleVoice}
                disabled={submitting}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  listening
                    ? "bg-red-600 text-white hover:bg-red-700"
                    : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <svg
                  aria-hidden="true"
                  className="h-3.5 w-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z"
                  />
                </svg>
                {listening ? "Stop voice" : "Voice input"}
              </button>
            </div>
          ) : null}
        </div>

        {voiceError ? (
          <p role="alert" className="text-xs text-amber-700">
            {voiceError}
          </p>
        ) : null}

        <textarea
          id="description"
          rows={4}
          required
          disabled={submitting}
          value={description}
          onChange={(e) => {
            setDescription(e.target.value);
            if (fieldErrors.description) {
              setFieldErrors((prev) => ({ ...prev, description: "" }));
            }
          }}
          aria-describedby={
            fieldErrors.description ? "description-error" : undefined
          }
          placeholder={
            isLost
              ? "e.g., Navy blue laptop backpack with a silver zipper and water bottle pocket"
              : "e.g., Black wireless earbuds charging case found near the auditorium"
          }
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 disabled:bg-slate-100"
        />

        {fieldErrors.description ? (
          <p
            id="description-error"
            role="alert"
            className="text-xs font-medium text-red-700"
          >
            {fieldErrors.description}
          </p>
        ) : null}
      </section>

      {/* Private details */}
      <section className="space-y-2">
        <label
          htmlFor="privateDetails"
          className="block text-sm font-semibold text-slate-900"
        >
          Private details only the real owner would know (never shown publicly)
        </label>
        <p className="text-xs text-slate-500">
          {isLost
            ? "Optional: secret marks, lockscreen photo, contents inside, or serial initials."
            : "Optional: things you noticed (inside contents, engraving, sticker) to verify the real owner."}
        </p>
        <textarea
          id="privateDetails"
          rows={3}
          disabled={submitting}
          value={privateDetails}
          onChange={(e) => setPrivateDetails(e.target.value)}
          placeholder="Optional — stored privately in item_secrets"
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 disabled:bg-slate-100"
        />
      </section>

      {/* Location picker */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-900">
          {isLost ? "Where did you likely lose it?" : "Where did you find it?"}
        </h2>
        <LocationPicker
          lat={lat}
          lng={lng}
          onChange={handleLocationChange}
          locationNote={locationNote}
          onLocationNoteChange={setLocationNote}
          disabled={submitting}
        />
        {fieldErrors.lat || fieldErrors.lng ? (
          <p role="alert" className="text-xs font-medium text-red-700">
            {fieldErrors.lat || fieldErrors.lng}
          </p>
        ) : null}
      </section>

      {/* Time */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">
          {isLost ? "Lost between" : "Found at"}
        </h2>

        {isLost ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="eventTime"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Start time
              </label>
              <input
                id="eventTime"
                type="datetime-local"
                required
                disabled={submitting}
                value={eventTime}
                onChange={(e) => {
                  setEventTime(e.target.value);
                  setFieldErrors((prev) => ({
                    ...prev,
                    eventTime: "",
                    timeWindowEnd: "",
                  }));
                }}
                aria-describedby={
                  fieldErrors.eventTime ? "lost-start-error" : undefined
                }
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 disabled:bg-slate-100"
              />
              {fieldErrors.eventTime ? (
                <p
                  id="lost-start-error"
                  role="alert"
                  className="mt-1 text-xs font-medium text-red-700"
                >
                  {fieldErrors.eventTime}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="timeWindowEnd"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                End time
              </label>
              <input
                id="timeWindowEnd"
                type="datetime-local"
                required
                disabled={submitting}
                value={timeWindowEnd}
                onChange={(e) => {
                  setTimeWindowEnd(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, timeWindowEnd: "" }));
                }}
                aria-describedby={
                  fieldErrors.timeWindowEnd ? "lost-end-error" : undefined
                }
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 disabled:bg-slate-100"
              />
              {fieldErrors.timeWindowEnd ? (
                <p
                  id="lost-end-error"
                  role="alert"
                  className="mt-1 text-xs font-medium text-red-700"
                >
                  {fieldErrors.timeWindowEnd}
                </p>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="max-w-sm">
            <label
              htmlFor="eventTime"
              className="mb-1 block text-xs font-medium text-slate-700"
            >
              Date &amp; time found
            </label>
            <input
              id="eventTime"
              type="datetime-local"
              required
              disabled={submitting}
              value={eventTime}
              onChange={(e) => {
                setEventTime(e.target.value);
                setFieldErrors((prev) => ({ ...prev, eventTime: "" }));
              }}
              aria-describedby={
                fieldErrors.eventTime ? "found-time-error" : undefined
              }
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 disabled:bg-slate-100"
            />
            {fieldErrors.eventTime ? (
              <p
                id="found-time-error"
                role="alert"
                className="mt-1 text-xs font-medium text-red-700"
              >
                {fieldErrors.eventTime}
              </p>
            ) : null}
          </div>
        )}
      </section>

      {/* Found-only custody */}
      {isFound ? (
        <section className="space-y-3">
          <div>
            <label
              htmlFor="custody"
              className="mb-1.5 block text-sm font-semibold text-slate-900"
            >
              Where is the item now?
            </label>
            <select
              id="custody"
              disabled={submitting}
              value={custody}
              onChange={(e) => {
                setCustody(e.target.value as FoundCustody);
                setFieldErrors((prev) => ({ ...prev, pickupPointId: "" }));
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 disabled:bg-slate-100"
            >
              <option value="With me">With me</option>
              <option value="Left at a pickup point">
                Left at a pickup point
              </option>
              <option value="Left where I found it">
                Left where I found it
              </option>
            </select>
          </div>

          {custody === "Left at a pickup point" ? (
            <div>
              <label
                htmlFor="pickupPointId"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                Select pickup point
              </label>
              <select
                id="pickupPointId"
                disabled={submitting || loadingPickupPoints}
                value={pickupPointId}
                onChange={(e) => {
                  setPickupPointId(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, pickupPointId: "" }));
                }}
                aria-describedby={
                  fieldErrors.pickupPointId ? "pickup-point-error" : undefined
                }
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 disabled:bg-slate-100"
              >
                {loadingPickupPoints ? (
                  <option value="">Loading pickup points...</option>
                ) : pickupPoints.length === 0 ? (
                  <option value="">No pickup points available</option>
                ) : (
                  pickupPoints.map((point) => (
                    <option key={point.id} value={point.id}>
                      {point.name}
                      {point.description ? ` — ${point.description}` : ""}
                    </option>
                  ))
                )}
              </select>
              {fieldErrors.pickupPointId ? (
                <p
                  id="pickup-point-error"
                  role="alert"
                  className="mt-1 text-xs font-medium text-red-700"
                >
                  {fieldErrors.pickupPointId}
                </p>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Submit */}
      <div className="space-y-3 border-t border-slate-200 pt-5">
        {submitting && submitStage ? (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm font-medium text-indigo-900"
          >
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-indigo-600" />
            <span>{submitStage}...</span>
          </div>
        ) : null}

        <button
          type="submit"
          disabled={submitting || compressingPhoto}
          className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          {submitting
            ? `${submitStage ?? "Submitting report"}...`
            : compressingPhoto
              ? "Processing photo..."
              : isLost
                ? "Submit Lost Report"
                : "Submit Found Report"}
        </button>
      </div>
    </form>
  );
}
