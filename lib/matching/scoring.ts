import {
  MATCH_RADIUS_KM,
  NOTIFY_BOTH_THRESHOLD,
  POSSIBLE_THRESHOLD,
  WEIGHTS,
} from "@/lib/config";

export interface ComparableAttributes {
  brand?: string | null;
  color?: string | null;
  material?: string | null;
  condition?: string | null;
  distinguishing_marks?: string[];
  public_summary?: string | null;
}

export interface TimeWindowSubject {
  event_time: string | null;
  time_window_end: string | null;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function normalizeText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeMarks(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => normalizeText(entry))
    .filter((entry): entry is string => entry !== null);
}

/**
 * Computes Jaccard token overlap between two lists of public distinguishing marks.
 */
export function computeMarksOverlap(marksA: string[], marksB: string[]): number {
  const tokensA = new Set(
    marksA.flatMap((m) => m.split(/[^a-z0-9]+/).filter((t) => t.length > 1))
  );
  const tokensB = new Set(
    marksB.flatMap((m) => m.split(/[^a-z0-9]+/).filter((t) => t.length > 1))
  );

  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) intersection += 1;
  }
  const union = new Set([...tokensA, ...tokensB]).size;
  return union > 0 ? intersection / union : 0;
}

/**
 * Compares brand, color, material, and distinguishing marks case-insensitively.
 * Ignores nulls on either side; returns neutral 0.5 when no attributes overlap.
 */
export function computeAttributesScore(
  attrsA: ComparableAttributes | null,
  attrsB: ComparableAttributes | null
): number {
  const a = attrsA ?? {};
  const b = attrsB ?? {};

  let total = 0;
  let count = 0;

  for (const field of ["brand", "color", "material"] as const) {
    const valA = normalizeText(a[field]);
    const valB = normalizeText(b[field]);
    if (valA && valB) {
      count += 1;
      total += valA === valB ? 1 : 0;
    }
  }

  const marksA = normalizeMarks(a.distinguishing_marks);
  const marksB = normalizeMarks(b.distinguishing_marks);
  if (marksA.length > 0 && marksB.length > 0) {
    count += 1;
    total += computeMarksOverlap(marksA, marksB);
  }

  return count === 0 ? 0.5 : total / count;
}

/**
 * Computes location score: 1 at distance 0, decaying linearly to 0 at MATCH_RADIUS_KM,
 * or neutral 0.5 when coordinates are missing.
 */
export function computeLocationScore(distanceKm: number | null): number {
  if (distanceKm === null || !Number.isFinite(distanceKm)) return 0.5;
  return clamp(1 - distanceKm / MATCH_RADIUS_KM, 0, 1);
}

/**
 * Computes time score: 1 inside the lost window, decaying linearly to 0 over 48 hours
 * after the window end.
 */
export function computeTimeMetrics(
  lostItem: TimeWindowSubject,
  foundItem: TimeWindowSubject
): { timeScore: number; timeGapHours: number | null } {
  const lostStartMs = lostItem.event_time
    ? new Date(lostItem.event_time).getTime()
    : null;
  const lostEndMs = lostItem.time_window_end
    ? new Date(lostItem.time_window_end).getTime()
    : lostStartMs;
  const foundMs = foundItem.event_time
    ? new Date(foundItem.event_time).getTime()
    : null;

  if (
    foundMs === null ||
    lostStartMs === null ||
    lostEndMs === null ||
    Number.isNaN(foundMs) ||
    Number.isNaN(lostStartMs) ||
    Number.isNaN(lostEndMs)
  ) {
    return { timeScore: 0.5, timeGapHours: null };
  }

  const timeGapHours = Math.max(0, (foundMs - lostStartMs) / 3_600_000);

  if (foundMs <= lostEndMs) {
    return { timeScore: 1, timeGapHours };
  }

  const hoursAfterEnd = (foundMs - lostEndMs) / 3_600_000;
  const timeScore = clamp(1 - hoursAfterEnd / 48, 0, 1);
  return { timeScore, timeGapHours };
}

/**
 * Combines normalized 0-1 per-signal scores using WEIGHTS into an integer 0-100 score.
 */
export function combineWeightedScore(signals: {
  embedding: number;
  attributes: number;
  location: number;
  time: number;
}): number {
  return Math.round(
    100 *
      (clamp(signals.embedding, 0, 1) * WEIGHTS.embedding +
        clamp(signals.attributes, 0, 1) * WEIGHTS.attributes +
        clamp(signals.location, 0, 1) * WEIGHTS.location +
        clamp(signals.time, 0, 1) * WEIGHTS.time)
  );
}

/**
 * Applies Gemini re-rank adjustment (-20..+10) and caps score at 49 when a conflict exists.
 */
export function applyRerankAdjustment(
  deterministicScore: number,
  adjustment: number,
  hasConflict: boolean
): number {
  const adjusted = clamp(deterministicScore + adjustment, 0, 100);
  return hasConflict ? Math.min(adjusted, POSSIBLE_THRESHOLD - 1) : adjusted;
}

/**
 * Classifies a match score into notification/action tier.
 */
export function classifyMatchScore(
  score: number
): "notify_both" | "notify_owner" | "ignore" {
  if (score >= NOTIFY_BOTH_THRESHOLD) return "notify_both";
  if (score >= POSSIBLE_THRESHOLD) return "notify_owner";
  return "ignore";
}
