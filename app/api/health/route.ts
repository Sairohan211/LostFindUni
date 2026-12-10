import { connection, NextResponse } from "next/server";
import { hasPublicEnv, hasServerEnv } from "@/lib/env";

/**
 * GET /api/health
 * Lightweight runtime health check for Vercel deployment verification.
 * Exposes booleans only—never secrets or env values.
 */
export async function GET() {
  await connection();
  const publicEnv = hasPublicEnv();
  const serverEnv = hasServerEnv();

  return NextResponse.json({
    ok: publicEnv && serverEnv,
    publicEnvConfigured: publicEnv,
    serverEnvConfigured: serverEnv,
  });
}
