import { describe, expect, it } from "vitest";
import { HANDOVER_CODE_LENGTH } from "@/lib/config";
import {
  CROCKFORD_ALPHABET,
  formatCode,
  generateCode,
  hashCode,
  isExpired,
  normalizeCode,
} from "@/lib/handover/token";

describe("handover token helpers", () => {
  it("generates codes of expected length from Crockford Base32 without ambiguous chars", () => {
    const code = generateCode();
    expect(code).toHaveLength(HANDOVER_CODE_LENGTH);

    for (const ch of code) {
      expect(CROCKFORD_ALPHABET.includes(ch)).toBe(true);
      expect(["I", "L", "O", "U"]).not.toContain(ch);
    }

    const another = generateCode();
    expect(another).not.toBe(code);
  });

  it("hashes consistently and normalizes case, spaces, and dashes", () => {
    const clean = "2A3B4C5D6E7F";
    const messy = " 2a3b-4c5d 6e7f ";

    expect(normalizeCode(messy)).toBe(clean);

    const h1 = hashCode(clean);
    const h2 = hashCode(messy);
    expect(h1).toHaveLength(64);
    expect(h1).toMatch(/^[0-9a-f]{64}$/);
    expect(h2).toBe(h1);
    expect(hashCode("2A3B4C5D6E7G")).not.toBe(h1);
  });

  it("formats normalized codes into 4-character hyphenated groups", () => {
    expect(formatCode("2a3b 4c5d-6e7f")).toBe("2A3B-4C5D-6E7F");
  });

  it("checks expiration accurately against reference time", () => {
    const now = new Date("2026-12-10T10:00:00.000Z");

    expect(isExpired("2026-12-10T10:00:01.000Z", now)).toBe(false);
    expect(isExpired("2026-12-10T10:00:00.000Z", now)).toBe(true);
    expect(isExpired("2026-12-10T09:59:59.000Z", now)).toBe(true);
    expect(isExpired(null, now)).toBe(true);
    expect(isExpired("not-a-date", now)).toBe(true);
  });
});
