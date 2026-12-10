import "server-only";

import { createServerClient } from "@supabase/ssr";
import {
  createClient as createSupabaseClient,
  type SupabaseClient,
} from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { getPublicEnv, getServerEnv } from "@/lib/env";

/**
 * Creates a cookie-bound Supabase client for Server Components, Server Actions,
 * and Route Handlers using the public anon key and the caller's session cookies.
 */
export async function createClient(): Promise<SupabaseClient> {
  // Read cookies before env validation so Next.js 16 Cache Components treats callers as dynamic
  const cookieStore = await cookies();
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY } =
    getPublicEnv();

  return createServerClient(
    NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Called from a Server Component where mutating response cookies is not allowed.
            // Proxy or Route Handlers handle session cookie refreshes when needed.
          }
        },
      },
    }
  );
}

/**
 * Creates a privileged Supabase admin client using the service-role key.
 * Bypasses Row Level Security — use strictly in trusted server-side route handlers and agents.
 */
export function createAdminClient(): SupabaseClient {
  const { NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } =
    getServerEnv();

  return createSupabaseClient(
    NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}
