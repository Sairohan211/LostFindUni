import { beforeEach, describe, expect, it } from "vitest";
import { checkRateLimit, resetRateLimits } from "@/lib/rateLimit";

describe("in-memory rate limiter", () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it("blocks requests exceeding the limit within the window and resets after window", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 5; i += 1) {
      const res = checkRateLimit("user1:confirm", 5, 60_000, t0 + i * 1000);
      expect(res.allowed).toBe(true);
    }

    const blocked = checkRateLimit("user1:confirm", 5, 60_000, t0 + 10_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);

    // Independent key is unaffected
    const otherUser = checkRateLimit("user2:confirm", 5, 60_000, t0 + 10_000);
    expect(otherUser.allowed).toBe(true);

    // After 60 seconds from t0, slots expire
    const afterWindow = checkRateLimit("user1:confirm", 5, 60_000, t0 + 60_001);
    expect(afterWindow.allowed).toBe(true);
  });
});
