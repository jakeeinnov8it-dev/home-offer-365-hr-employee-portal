import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { readVerifiedSession } from "./verified-session";

export async function getEmployeeAccess() {
  const supabase = await createClient();
  const session = await readVerifiedSession(supabase);
  if (session.status === "signed-out") redirect("/sign-in");
  if (session.status !== "ready") return { status: "unavailable" as const };
  const authUserId = session.id;

  const { data: employee, error } = await supabase
    .from("employees")
    .select(
      "id, organization_id, first_name, last_name, preferred_name, phone, work_email, job_title, employee_number, employment_status",
    )
    .eq("auth_user_id", authUserId)
    .in("employment_status", ["active", "leave"])
    .maybeSingle();
  if (error) return { status: "unavailable" as const };
  if (!employee) return { status: "unassigned" as const };

  const [roleResult, orgResult, photoResult] = await Promise.all([
    supabase
      .from("employee_roles")
      .select("role")
      .eq("employee_id", employee.id)
      .eq("organization_id", employee.organization_id),
    supabase
      .from("organizations")
      .select("name,timezone")
      .eq("id", employee.organization_id)
      .single(),
    supabase
      .from("employees")
      .select("profile_photo_key")
      .eq("id", employee.id)
      .eq("organization_id", employee.organization_id)
      .maybeSingle(),
  ]);
  if (roleResult.error || orgResult.error)
    return { status: "unavailable" as const };
  if (!roleResult.data.length) return { status: "unassigned" as const };
  return {
    status: "ready" as const,
    employee: {
      ...employee,
      profile_photo_key: photoResult.error
        ? null
        : (photoResult.data?.profile_photo_key ?? null),
    },
    photoAvailable: !photoResult.error,
    organizationName: orgResult.data.name as string,
    organizationTimezone: orgResult.data.timezone as string,
    roles: roleResult.data.map((row) => row.role as string),
  };
}
