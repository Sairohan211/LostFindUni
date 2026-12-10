import { describe, expect, it } from "vitest";
import { HANDOVER_MIN_LEAD_MINUTES } from "@/lib/config";
import { nearestPickupPoint, suggestTime } from "@/lib/handover/pickup";

describe("handover pickup helpers", () => {
  const samplePoints = [
    { id: "p1", name: "Security Desk", lat: 17.445, lng: 78.349 },
    { id: "p2", name: "Library Counter", lat: 17.448, lng: 78.352 },
    { id: "p3", name: "Main Gate", lat: 17.441, lng: 78.345 },
  ];

  it("finds the nearest pickup point using haversine distance", () => {
    const nearest = nearestPickupPoint(17.4479, 78.3519, samplePoints);
    expect(nearest?.id).toBe("p2");

    const nearGate = nearestPickupPoint(17.4412, 78.3451, samplePoints);
    expect(nearGate?.id).toBe("p3");
  });

  it("returns null when pickup points array is empty", () => {
    expect(nearestPickupPoint(17.445, 78.349, [])).toBeNull();
  });

  it("suggests the next full hour at least HANDOVER_MIN_LEAD_MINUTES ahead", () => {
    const cases = [
      new Date("2026-12-10T14:10:00.000Z"),
      new Date("2026-12-10T14:30:00.000Z"),
      new Date("2026-12-10T14:31:00.000Z"),
      new Date("2026-12-10T23:45:00.000Z"),
    ];

    for (const now of cases) {
      const suggested = suggestTime(now);
      expect(suggested.getMinutes()).toBe(0);
      expect(suggested.getSeconds()).toBe(0);
      expect(suggested.getMilliseconds()).toBe(0);

      const leadMinutes = (suggested.getTime() - now.getTime()) / 60_000;
      expect(leadMinutes).toBeGreaterThanOrEqual(HANDOVER_MIN_LEAD_MINUTES);
      expect(leadMinutes).toBeLessThan(HANDOVER_MIN_LEAD_MINUTES + 60);
    }
  });
});
