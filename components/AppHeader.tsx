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

  let headerUser: {
    userId: string;
    userName: string;
    userEmail: string;
    isAdmin: boolean;
  } | null = null;

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name, role")
        .eq("id", user.id)
        .maybeSingle();

      const metadataName =
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : "";

      headerUser = {
        userId: user.id,
        userName: profile?.full_name || metadataName || user.email || "User",
        userEmail: user.email ?? "",
        isAdmin: profile?.role === "admin",
      };
    }
  } catch {
    headerUser = null;
  }

  if (!headerUser) {
    return null;
  }

  return (
    <Navbar
      userId={headerUser.userId}
      userName={headerUser.userName}
      userEmail={headerUser.userEmail}
      isAdmin={headerUser.isAdmin}
    />
  );
}
