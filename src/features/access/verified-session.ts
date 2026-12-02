import type { SupabaseClient } from "@supabase/supabase-js";

const invalidSessionCodes = new Set([
  "bad_jwt",
  "invalid_jwt",
  "session_not_found",
  "session_expired",
  "refresh_token_not_found",
  "refresh_token_already_used",
  "user_not_found",
  "user_banned",
]);

// Only a confirmed missing/rejected session should leave the current page.
// Unknown SDK, signing-key, rate-limit and network failures stay fail-closed
// with a retry, rather than masquerading as a successful sign-out.
export async function readVerifiedSession(db: SupabaseClient) {
  try {
    const { data, error } = await db.auth.getClaims();
    if (error) {
      const invalid =
        error.name === "AuthSessionMissingError" ||
        error.name === "AuthInvalidJwtError" ||
        (error.code !== undefined && invalidSessionCodes.has(error.code));
      return {
        status: invalid ? ("signed-out" as const) : ("unavailable" as const),
      };
    }
    const id = data?.claims?.sub;
    return typeof id === "string" && id.length > 0
      ? { status: "ready" as const, id }
      : { status: "signed-out" as const };
  } catch {
    return { status: "unavailable" as const };
  }
}
