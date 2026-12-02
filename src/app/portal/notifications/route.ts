import { getEmployeeAccess } from "@/features/access/employee-access";
import { createClient } from "@/lib/supabase/server";
import { loadNotificationPreview } from "@/features/live-portal/notification-data";

export async function GET(request: Request) {
  const access = await getEmployeeAccess();
  if (access.status !== "ready")
    return Response.json(
      { error: true },
      { status: 403, headers: { "Cache-Control": "private, no-store" } },
    );
  const result = await loadNotificationPreview(
    await createClient(),
    access.employee.organization_id,
    access.employee.id,
    new URL(request.url).searchParams.get("filter") === "unread",
  );
  return Response.json(result, {
    status: result.error ? 503 : 200,
    headers: { "Cache-Control": "private, no-store" },
  });
}
