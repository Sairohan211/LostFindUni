interface BucketEntry {
  timestamps: number[];
}

const buckets = new Map<string, BucketEntry>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
}

/**
 * Simple in-memory sliding-window rate limiter keyed by user + route.
 *
 * Limitation: state is stored in Node.js process memory per serverless instance,
 * so counts are not shared across multiple horizontal Vercel instances.
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number = 60_000,
  nowMs: number = Date.now()
): RateLimitResult {
  const cutoff = nowMs - windowMs;
  const existing = buckets.get(key);
  const recent = existing
    ? existing.timestamps.filter((ts) => ts > cutoff)
    : [];

  if (recent.length >= limit) {
    const oldest = recent[0] ?? nowMs;
    buckets.set(key, { timestamps: recent });
    return {
      allowed: false,
      remaining: 0,
      resetAtMs: oldest + windowMs,
    };
  }

  recent.push(nowMs);
  buckets.set(key, { timestamps: recent });

  return {
    allowed: true,
    remaining: Math.max(0, limit - recent.length),
    resetAtMs: (recent[0] ?? nowMs) + windowMs,
  };
}

/** Clears all rate-limit buckets (for unit testing). */
export function resetRateLimits(): void {
  buckets.clear();
}
