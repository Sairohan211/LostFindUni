import { z } from "zod";

const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z
    .string()
    .trim()
    .url("NEXT_PUBLIC_SUPABASE_URL must be a valid URL."),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z
    .string()
    .trim()
    .min(1, "NEXT_PUBLIC_SUPABASE_ANON_KEY is required."),
});

const serverEnvSchema = publicEnvSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: z
    .string()
    .trim()
    .min(1, "SUPABASE_SERVICE_ROLE_KEY is required."),
  GEMINI_API_KEY: z.string().trim().min(1, "GEMINI_API_KEY is required."),
  GEMINI_VISION_MODEL: z
    .string()
    .trim()
    .min(1, "GEMINI_VISION_MODEL is required."),
  GEMINI_EMBEDDING_MODEL: z
    .string()
    .trim()
    .min(1, "GEMINI_EMBEDDING_MODEL is required."),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedPublicEnv: PublicEnv | null = null;
let cachedServerEnv: ServerEnv | null = null;

function formatZodEnvError(scope: string, error: z.ZodError): Error {
  const keys = Array.from(
    new Set(error.issues.map((issue) => String(issue.path[0] ?? "unknown")))
  );
  // Never include environment values in thrown errors
  return new Error(
    `Missing or invalid ${scope} environment variable(s): ${keys.join(", ")}`
  );
}

/**
 * Returns true if public Supabase browser env vars are configured.
 * Uses literal process.env references so Next.js inlines them in client bundles.
 */
export function hasPublicEnv(): boolean {
  return publicEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  }).success;
}

/**
 * Returns true if all server-only env vars pass zod validation.
 */
export function hasServerEnv(): boolean {
  if (typeof window !== "undefined") return false;
  return serverEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_VISION_MODEL: process.env.GEMINI_VISION_MODEL,
    GEMINI_EMBEDDING_MODEL: process.env.GEMINI_EMBEDDING_MODEL,
  }).success;
}

/**
 * Validates and returns public client environment variables using zod.
 * Fails fast with variable names only (never prints secret values).
 */
export function getPublicEnv(): PublicEnv {
  if (cachedPublicEnv) return cachedPublicEnv;

  const parsed = publicEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });

  if (!parsed.success) {
    throw formatZodEnvError("public", parsed.error);
  }

  cachedPublicEnv = parsed.data;
  return cachedPublicEnv;
}

/**
 * Validates and returns all server-only environment variables using zod.
 * Must only be called in server code (route handlers, server actions, server modules).
 */
export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv() cannot be called in the browser.");
  }
  if (cachedServerEnv) return cachedServerEnv;

  const parsed = serverEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_VISION_MODEL: process.env.GEMINI_VISION_MODEL,
    GEMINI_EMBEDDING_MODEL: process.env.GEMINI_EMBEDDING_MODEL,
  });

  if (!parsed.success) {
    throw formatZodEnvError("server", parsed.error);
  }

  cachedServerEnv = parsed.data;
  return cachedServerEnv;
}
