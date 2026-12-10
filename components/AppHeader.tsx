import { createClient } from "@/lib/supabase/server";
import { Navbar } from "@/components/Navbar";
import { hasPublicEnv } from "@/lib/env";

/**
 * Server wrapper that reads the verified Supabase user and profile name
 * inside a Suspense boundary (required when cacheComponents is enabled).
 */
export async function AppHeader() {
  if (!hasPublicEnv()) {
    return null;
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, role")
    .eq("id", user.id)
    .maybeSingle();

  const metadataName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : "";

  const userName = profile?.full_name || metadataName || user.email || "User";
  const isAdmin = profile?.role === "admin";

  return (
    <Navbar
      userId={user.id}
      userName={userName}
      userEmail={user.email ?? ""}
      isAdmin={isAdmin}
    />
  );
}
