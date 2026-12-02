import type { SupabaseClient } from "@supabase/supabase-js";

// A reporting assignment does not grant Manager access. Candidates must already
// have that role, an active/leave employee record and a linked login.
export function managerChoices(
  db: SupabaseClient,
  org?: string,
  exclude?: string,
) {
  let query = db
    .from("employees")
    .select(
      "id,first_name,last_name,work_email,manager_role:employee_roles!employee_roles_organization_id_employee_id_fkey!inner(role)",
      { count: "exact" },
    )
    .eq("manager_role.role", "manager")
    .in("employment_status", ["active", "leave"])
    .not("auth_user_id", "is", null)
    .order("last_name")
    .order("id")
    .limit(1000);
  if (org) query = query.eq("organization_id", org);
  if (exclude) query = query.neq("id", exclude);
  return query;
}
