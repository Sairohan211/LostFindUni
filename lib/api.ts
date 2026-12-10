import type { SupabaseClient, User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { API_RATE_LIMIT_PER_MINUTE } from "@/lib/config";
import { checkRateLimit } from "@/lib/rateLimit";
import { createClient } from "@/lib/supabase/server";

/**
 * Consistent JSON error response shape `{ error: { code, message } }`.
 */
export function apiError(
  code: string,
  message: string,
  status: number
): NextResponse {
  return NextResponse.json({ error: { code, message } }, { status });
}

/**
 * Structured domain error thrown by agent modules and mapped to HTTP responses.
 */
export class AgentError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number = 400) {
    super(message);
    this.name = "AgentError";
    this.code = code;
    this.status = status;
  }
}

/**
 * Authenticates the incoming request using the cookie-bound Supabase client.
 */
export async function requireAuth(): Promise<
  | { user: User; supabase: SupabaseClient; errorResponse?: never }
  | { user?: never; supabase?: never; errorResponse: NextResponse }
> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      errorResponse: apiError("UNAUTHORIZED", "Authentication required.", 401),
    };
  }

  return { user, supabase };
}

/**
 * Applies per-user, per-route in-memory rate limiting and returns a 429 response when exceeded.
 */
export function requireRateLimit(
  userId: string,
  routeKey: string,
  limit: number = API_RATE_LIMIT_PER_MINUTE
): NextResponse | null {
  const result = checkRateLimit(`${routeKey}:${userId}`, limit);
  if (!result.allowed) {
    return apiError(
      "RATE_LIMITED",
      "Too many requests. Please wait a moment before trying again.",
      429
    );
  }
  return null;
}

/**
 * Safely parses and validates a JSON request body against a zod schema.
 */
export async function parseJsonBody<T extends z.ZodTypeAny>(
  request: Request,
  schema: T
): Promise<
  | { data: z.infer<T>; errorResponse?: never }
  | { data?: never; errorResponse: NextResponse }
> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return {
      errorResponse: apiError("INVALID_JSON", "Invalid JSON body.", 400),
    };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      errorResponse: apiError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Invalid request payload.",
        400
      ),
    };
  }

  return { data: parsed.data };
}

const uuidSchema = z.string().uuid("Invalid identifier.");

/**
 * Validates a UUID route parameter with zod.
 */
export function parseUuidParam(
  value: string,
  message: string = "Invalid identifier."
):
  | { id: string; errorResponse?: never }
  | { id?: never; errorResponse: NextResponse } {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) {
    return {
      errorResponse: apiError("VALIDATION_ERROR", message, 400),
    };
  }
  return { id: parsed.data };
}

/**
 * Maps known AgentErrors cleanly and shields unexpected internal errors.
 */
export function handleRouteError(
  err: unknown,
  fallbackMessage: string
): NextResponse {
  if (err instanceof AgentError) {
    return apiError(err.code, err.message, err.status);
  }
  return apiError("INTERNAL_ERROR", fallbackMessage, 500);
}
