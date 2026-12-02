import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "./config";

// This privileged client is used only for Auth invitations and identity linking,
// after the request's current employee/HR authorization has been verified.
export function createAdminClient() {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret)
    throw new Error(
      "Account invitations need SUPABASE_SECRET_KEY configured on the server.",
    );
  return createClient(getSupabaseConfig().url, secret, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
