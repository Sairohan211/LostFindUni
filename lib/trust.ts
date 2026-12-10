import {
  TRUST_MAX,
  TRUST_MIN_CLAIM,
  TRUST_PENALTY_FAILED_VERIFY,
  TRUST_PENALTY_SPAM_CLAIMS,
  TRUST_REWARD_RETURN,
  TRUST_SPAM_CLAIMS_THRESHOLD,
} from "@/lib/config";

const TRUST_MIN = 0;

/** Returns true if a user with `trustScore` is permitted to initiate claims. */
export function canClaimWithTrustScore(trustScore: number): boolean {
  return trustScore >= TRUST_MIN_CLAIM;
}

/** Subtracts TRUST_PENALTY_FAILED_VERIFY (10), floored at 0. */
export function applyVerificationFailurePenalty(trustScore: number): number {
  return Math.max(TRUST_MIN, trustScore - TRUST_PENALTY_FAILED_VERIFY);
}

/** Subtracts TRUST_PENALTY_SPAM_CLAIMS (20) when claims in 24h >= threshold (5). */
export function applySpamClaimsPenalty(
  trustScore: number,
  claimsInLast24h: number
): number {
  if (claimsInLast24h < TRUST_SPAM_CLAIMS_THRESHOLD) {
    return trustScore;
  }
  return Math.max(TRUST_MIN, trustScore - TRUST_PENALTY_SPAM_CLAIMS);
}

/** Adds TRUST_REWARD_RETURN (5), capped at TRUST_MAX (100). */
export function applyReturnReward(trustScore: number): number {
  return Math.min(TRUST_MAX, trustScore + TRUST_REWARD_RETURN);
}
