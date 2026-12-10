import { HANDOVER_MIN_LEAD_MINUTES } from "@/lib/config";
import { haversineKm } from "@/lib/geo";

export interface PickupPointCandidate {
  id: string;
  name: string;
  lat: number;
  lng: number;
  description?: string | null;
}

/**
 * Returns the closest pickup point to (lat, lng) using Haversine distance,
 * or null when the points array is empty.
 */
export function nearestPickupPoint<T extends PickupPointCandidate>(
  lat: number,
  lng: number,
  points: T[]
): T | null {
  if (points.length === 0) return null;

  let best = points[0];
  let bestDistance = haversineKm(lat, lng, best.lat, best.lng);

  for (let i = 1; i < points.length; i += 1) {
    const candidate = points[i];
    const dist = haversineKm(lat, lng, candidate.lat, candidate.lng);
    if (dist < bestDistance) {
      best = candidate;
      bestDistance = dist;
    }
  }

  return best;
}

/**
 * Suggests the next full hour (:00) that is at least HANDOVER_MIN_LEAD_MINUTES
 * ahead of `now`.
 */
export function suggestTime(now: Date = new Date()): Date {
  const minTimeMs = now.getTime() + HANDOVER_MIN_LEAD_MINUTES * 60_000;
  const candidate = new Date(minTimeMs);
  const isExactHour =
    candidate.getMinutes() === 0 &&
    candidate.getSeconds() === 0 &&
    candidate.getMilliseconds() === 0;

  if (!isExactHour) {
    candidate.setHours(candidate.getHours() + 1, 0, 0, 0);
  } else {
    candidate.setMilliseconds(0);
  }

  return candidate;
}
