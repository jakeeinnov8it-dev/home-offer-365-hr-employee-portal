import type { SupabaseClient } from "@supabase/supabase-js";
import { managerChoices } from "./manager-choices";

export type EmployeeEditRecord = {
  id: string;
  first_name: string;
  last_name: string;
  work_email: string;
  job_title: string;
  start_date: string | null;
  manager_id: string | null;
  department_id: string | null;
  location_id: string | null;
  employment_status: string;
  updated_at: string;
  profile_photo_key?: string | null;
};
export type EditChoice = { id: string; label: string };
export type EmployeeEditorData = {
  employee: EmployeeEditRecord | null;
  roles: string[];
  departments: EditChoice[];
  locations: EditChoice[];
  managers: EditChoice[];
  error: boolean;
  limited: boolean;
  photoAvailable?: boolean;
};
export async function loadEmployeeEditor(
  db: SupabaseClient,
  org: string,
  id: string,
): Promise<EmployeeEditorData> {
  const [person, roles, departments, locations, managers, photo] =
    await Promise.all([
      db
        .from("employees")
        .select(
          "id,first_name,last_name,work_email,job_title,start_date,manager_id,department_id,location_id,employment_status,updated_at",
        )
        .eq("organization_id", org)
        .eq("id", id)
        .maybeSingle(),
      db
        .from("employee_roles")
        .select("role")
        .eq("organization_id", org)
        .eq("employee_id", id),
      db
        .from("departments")
        .select("id,name", { count: "exact" })
        .eq("organization_id", org)
        .order("name")
        .order("id")
        .limit(1000),
      db
        .from("work_locations")
        .select("id,name", { count: "exact" })
        .eq("organization_id", org)
        .order("name")
        .order("id")
        .limit(1000),
      managerChoices(db, org, id),
      db
        .from("employees")
        .select("profile_photo_key")
        .eq("organization_id", org)
        .eq("id", id)
        .maybeSingle(),
    ]);
  const employee = person.data as EmployeeEditRecord | null;
  const choices: Record<string, unknown>[][] = [
    departments,
    locations,
    managers,
  ].map((result) => [...(result.data ?? [])]);
  let error = [person, roles, departments, locations, managers].some((result) =>
    Boolean(result.error),
  );
  // A bounded picker must still preserve a saved assignment outside its first page.
  await Promise.all(
    [
      {
        table: "departments",
        id: employee?.department_id,
        columns: "id,name",
        index: 0,
      },
      {
        table: "work_locations",
        id: employee?.location_id,
        columns: "id,name",
        index: 1,
      },
      {
        table: "employees",
        id: employee?.manager_id,
        columns: "id,first_name,last_name,work_email",
        index: 2,
      },
    ].map(async (item) => {
      if (!item.id || choices[item.index].some((row) => row.id === item.id))
        return;
      const result = await db
        .from(item.table)
        .select(item.columns)
        .eq("organization_id", org)
        .eq("id", item.id)
        .maybeSingle();
      if (result.error || !result.data) error = true;
      else
        choices[item.index].push({
          ...(result.data as unknown as Record<string, unknown>),
          currentAssignmentOnly: item.index === 2,
        });
    }),
  );
  const named = (rows: Record<string, unknown>[]) =>
    rows.map((row) => ({ id: String(row.id), label: String(row.name) }));
  return {
    employee: employee
      ? {
          ...employee,
          profile_photo_key: photo.error
            ? null
            : (photo.data?.profile_photo_key ?? null),
        }
      : null,
    photoAvailable: !photo.error,
    roles: (roles.data ?? []).map((row) => String(row.role)),
    departments: named(choices[0]),
    locations: named(choices[1]),
    managers: choices[2].map((row) => ({
      id: String(row.id),
      label: `${row.first_name} ${row.last_name} · ${row.work_email}${row.currentAssignmentOnly ? " (current assignment)" : ""}`,
    })),
    error,
    limited: [departments, locations, managers].some(
      (result) => (result.count ?? 0) > 1000,
    ),
  };
}
