import type { SupabaseClient } from "@supabase/supabase-js";

export async function loadAccountPreferences(
  db: SupabaseClient,
  employeeId: string,
) {
  const { data, error } = await db
    .from("employee_preferences")
    .select("email_updates")
    .eq("employee_id", employeeId)
    .maybeSingle();
  return {
    emailUpdates: error ? null : (data?.email_updates ?? true),
    error: Boolean(error),
  };
}
