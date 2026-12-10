import { describe, expect, it } from "vitest";
import { haversineKm } from "@/lib/geo";

describe("haversineKm", () => {
  it("returns 0 for identical coordinates", () => {
    expect(haversineKm(17.445, 78.349, 17.445, 78.349)).toBe(0);
  });

  it("calculates ~111.19 km per degree of latitude at the equator", () => {
    const dist = haversineKm(0, 0, 1, 0);
    expect(dist).toBeGreaterThan(110.5);
    expect(dist).toBeLessThan(111.5);
  });

  it("is symmetric between points", () => {
    const d1 = haversineKm(17.445, 78.349, 17.455, 78.359);
    const d2 = haversineKm(17.455, 78.359, 17.445, 78.349);
    expect(d1).toBeCloseTo(d2, 10);
  });
});
