import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  let response = NextResponse.next({ request });
  response.headers.set("Cache-Control", "private, no-store");
  // Allow the sign-in form to explain an unconfigured deployment gracefully.
  if (!url || !key) return response;
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });
  // Verify/refresh the token before Server Components read it. With asymmetric
  // signing keys getClaims verifies locally after the signing keys are fetched,
  // avoiding a remote user lookup on every navigation. The data-access layer
  // verifies claims again and checks current employee status and roles.
  try {
    await supabase.auth.getClaims();
  } catch {
    // Verification can throw when Auth/JWKS is unavailable. Let the protected
    // page's verified access boundary render its retry state; never grant access
    // or discard cookies just because the refresh service was unreachable.
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/portal/:path*", "/account/:path*", "/auth/:path*", "/sign-in"],
};
