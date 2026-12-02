import "server-only";
import { cache } from "react";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getSupabaseConfig } from "./config";
import { createTimedFetch } from "./timed-fetch";

// Proxy refreshes sessions. Server Actions write auth cookies; Server Components
// may only read them. The data-access layer verifies identity and permissions.
export const createClient = cache(async function createRequestClient() {
  // Auth SDK initialization/expiry checks read the clock. Keep them out of all
  // static and partial prerenders, including speculative route prefetches.
  // Callers rendering UI already sit inside a Suspense boundary.
  await connection();
  const { url, publishableKey } = getSupabaseConfig();
  const cookieStore = await cookies();

  return createServerClient(url, publishableKey, {
    ...(process.env.NODE_ENV === "development"
      ? { global: { fetch: createTimedFetch(globalThis.fetch) } }
      : {}),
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
          // Server Components cannot write; the Proxy already refreshed cookies.
        }
      },
    },
  });
});
