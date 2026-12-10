import crypto from "node:crypto";
import { HANDOVER_CODE_LENGTH } from "@/lib/config";

/** Crockford Base32 alphabet (excludes ambiguous I, L, O, U). */
export const CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/**
 * Normalizes a handover code by uppercasing and stripping whitespace and dashes.
 */
export function normalizeCode(code: string): string {
  return code.toUpperCase().replace(/[\s-]+/g, "");
}

/**
 * Generates a cryptographically random HANDOVER_CODE_LENGTH-character token
 * from the Crockford Base32 alphabet using uniform byte mapping (256 = 8 * 32).
 */
export function generateCode(length: number = HANDOVER_CODE_LENGTH): string {
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += CROCKFORD_ALPHABET[bytes[i] % CROCKFORD_ALPHABET.length];
  }
  return out;
}

/**
 * Computes the SHA-256 hex digest of the normalized handover code.
 */
export function hashCode(code: string): string {
  const normalized = normalizeCode(code);
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

/**
 * Formats a handover code into 4-character hyphenated groups (XXXX-XXXX-XXXX)
 * for clear human reading and manual entry.
 */
export function formatCode(code: string): string {
  const normalized = normalizeCode(code);
  const groups = normalized.match(/.{1,4}/g);
  return groups ? groups.join("-") : normalized;
}

/**
 * Returns true if the given expiration timestamp is missing, invalid, or at/past `now`.
 */
export function isExpired(
  expiresAt: string | Date | null | undefined,
  now: Date = new Date()
): boolean {
  if (!expiresAt) return true;
  const expiresMs =
    expiresAt instanceof Date
      ? expiresAt.getTime()
      : new Date(expiresAt).getTime();
  if (Number.isNaN(expiresMs)) return true;
  return expiresMs <= now.getTime();
}
