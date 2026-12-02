import { getEmployeeAccess } from "@/features/access/employee-access";
import { createClient } from "@/lib/supabase/server";
import { hasAccess } from "@/features/live-portal/catalog";
export async function GET() {
  const access = await getEmployeeAccess();
  if (access.status !== "ready" || !hasAccess(access.roles, "hr"))
    return new Response("Access denied", { status: 403 });
  const db = await createClient();
  const { data, error } = await db
    .from("time_off_requests")
    .select(
      "employee_id,leave_type_id,starts_on,ends_on,requested_days,status,created_at",
    )
    .eq("organization_id", access.employee.organization_id)
    .order("created_at", { ascending: false })
    .limit(10000);
  if (error) return new Response("Report unavailable", { status: 503 });
  const keys = [
    "employee_id",
    "leave_type_id",
    "starts_on",
    "ends_on",
    "requested_days",
    "status",
    "created_at",
  ];
  const cell = (value: unknown) => {
    let text = String(value ?? "");
    if (/^[=+@-]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const csv = [
    keys.map(cell).join(","),
    ...data.map((row) =>
      keys.map((key) => cell(row[key as keyof typeof row])).join(","),
    ),
  ].join("\r\n");
  return new Response(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition":
        'attachment; filename="leave-report-latest-10000.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
