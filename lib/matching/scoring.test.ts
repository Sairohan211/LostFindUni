import { describe, expect, it } from "vitest";
import {
  applyRerankAdjustment,
  canonicalizeCategory,
  classifyMatchScore,
  combineWeightedScore,
  computeAttributesScore,
  computeLocationScore,
  computeTimeMetrics,
} from "@/lib/matching/scoring";

describe("matching scoring helpers", () => {
  it("computes weighted score combination across all 4 signals", () => {
    // 0.4*1 + 0.25*0.8 + 0.2*0.5 + 0.15*1 = 0.4 + 0.2 + 0.1 + 0.15 = 0.85 -> 85
    const score = combineWeightedScore({
      embedding: 1,
      attributes: 0.8,
      location: 0.5,
      time: 1,
    });
    expect(score).toBe(85);
  });

  it("applies rerank adjustment and caps conflicting matches at 49", () => {
    expect(applyRerankAdjustment(75, 10, false)).toBe(85);
    expect(applyRerankAdjustment(95, 10, false)).toBe(100);
    expect(applyRerankAdjustment(5, -20, false)).toBe(0);
    expect(applyRerankAdjustment(85, 5, true)).toBe(49);
  });

  it("classifies match thresholds accurately (80+, 50-79, <50)", () => {
    expect(classifyMatchScore(80)).toBe("notify_both");
    expect(classifyMatchScore(79)).toBe("notify_owner");
    expect(classifyMatchScore(50)).toBe("notify_owner");
    expect(classifyMatchScore(49)).toBe("ignore");
  });

  it("scores attributes case-insensitively and ignores nulls without penalty", () => {
    // All nulls -> neutral 0.5
    expect(computeAttributesScore(null, null)).toBe(0.5);
    expect(
      computeAttributesScore({ brand: "Apple", color: null }, { brand: null })
    ).toBe(0.5);

    // Matching brand + color despite casing, ignoring missing material
    expect(
      computeAttributesScore(
        { brand: "Samsung", color: "Black", material: null },
        { brand: "samsung", color: "BLACK", material: "Plastic" }
      )
    ).toBe(1);

    // 1 match (brand) + 1 mismatch (color) = 0.5
    expect(
      computeAttributesScore(
        { brand: "Samsung", color: "Black" },
        { brand: "Samsung", color: "Blue" }
      )
    ).toBe(0.5);
  });

  it("computes location decay and neutral fallback", () => {
    expect(computeLocationScore(null)).toBe(0.5);
    expect(computeLocationScore(0)).toBe(1);
    expect(computeLocationScore(1)).toBe(0.5);
    expect(computeLocationScore(2)).toBe(0);
    expect(computeLocationScore(5)).toBe(0);
  });

  it("computes time score inside lost window and 48h linear decay after end", () => {
    const inside = computeTimeMetrics(
      {
        event_time: "2026-12-10T10:00:00.000Z",
        time_window_end: "2026-12-10T12:00:00.000Z",
      },
      {
        event_time: "2026-12-10T11:00:00.000Z",
        time_window_end: null,
      }
    );
    expect(inside.timeScore).toBe(1);

    const after24h = computeTimeMetrics(
      {
        event_time: "2026-12-10T10:00:00.000Z",
        time_window_end: "2026-12-10T12:00:00.000Z",
      },
      {
        event_time: "2026-12-11T12:00:00.000Z",
        time_window_end: null,
      }
    );
    expect(after24h.timeScore).toBeCloseTo(0.5, 5);
  });

  it("canonicalizes synonymous categories and gives partial token overlap credit", () => {
    expect(canonicalizeCategory("Smartphone")).toBe("phone");
    expect(canonicalizeCategory("mobile_phone")).toBe("phone");
    expect(canonicalizeCategory("Backpack")).toBe("bag");
    expect(canonicalizeCategory(null)).toBeNull();

    expect(
      computeAttributesScore(
        { brand: "Vivo", color: "Navy Blue" },
        { brand: "Vivo", color: "Blue" }
      )
    ).toBe(0.75);
  });
});
