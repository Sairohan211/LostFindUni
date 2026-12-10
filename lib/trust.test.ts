import { describe, expect, it } from "vitest";
import {
  applyReturnReward,
  applySpamClaimsPenalty,
  applyVerificationFailurePenalty,
  canClaimWithTrustScore,
} from "@/lib/trust";

describe("trust score rules", () => {
  it("blocks claims when trust score is below 40", () => {
    expect(canClaimWithTrustScore(39)).toBe(false);
    expect(canClaimWithTrustScore(40)).toBe(true);
    expect(canClaimWithTrustScore(100)).toBe(true);
  });

  it("applies verification failure penalty (-10, floored at 0)", () => {
    expect(applyVerificationFailurePenalty(100)).toBe(90);
    expect(applyVerificationFailurePenalty(5)).toBe(0);
  });

  it("applies spam claims penalty (-20) only when 24h claims >= 5", () => {
    expect(applySpamClaimsPenalty(100, 4)).toBe(100);
    expect(applySpamClaimsPenalty(100, 5)).toBe(80);
    expect(applySpamClaimsPenalty(15, 6)).toBe(0);
  });

  it("rewards completed returns (+5, capped at 100)", () => {
    expect(applyReturnReward(80)).toBe(85);
    expect(applyReturnReward(98)).toBe(100);
  });
});
