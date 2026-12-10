import type { NextConfig } from "next";

function getSupabaseOriginInfo() {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!rawUrl) {
    return {
      httpsOrigin: "https://*.supabase.co",
      wssOrigin: "wss://*.supabase.co",
      hostname: "*.supabase.co",
    };
  }
  try {
    const parsed = new URL(rawUrl);
    return {
      httpsOrigin: parsed.origin,
      wssOrigin: `wss://${parsed.host}`,
      hostname: parsed.hostname,
    };
  } catch {
    return {
      httpsOrigin: "https://*.supabase.co",
      wssOrigin: "wss://*.supabase.co",
      hostname: "*.supabase.co",
    };
  }
}

const isDev = process.env.NODE_ENV !== "production";
const supabaseOrigin = getSupabaseOriginInfo();

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' blob: data: https://*.tile.openstreetmap.org ${supabaseOrigin.httpsOrigin}`,
  `connect-src 'self' ${supabaseOrigin.httpsOrigin} ${supabaseOrigin.wssOrigin}`,
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  // Allow self, Vercel dashboard previews, and local/IDE preview webviews while blocking arbitrary sites
  "frame-ancestors 'self' https://vercel.com https://*.vercel.app http://localhost:* http://127.0.0.1:* vscode-webview:",
].join("; ");

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: supabaseOrigin.hostname,
        pathname: "/storage/v1/object/**",
      },
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy,
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(self), geolocation=(self)",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
