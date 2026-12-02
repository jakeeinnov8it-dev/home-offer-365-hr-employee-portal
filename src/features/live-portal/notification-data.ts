import type { SupabaseClient } from "@supabase/supabase-js";

export type NotificationItem = {
  id: string;
  title: string;
  message: string;
  category: string;
  read_at: string | null;
  created_at: string;
  resource_type: string | null;
  resource_id: string | null;
};
export type NotificationPreview = {
  items: NotificationItem[];
  unreadCount: number | null;
  error: boolean;
};
export async function loadNotificationPreview(
  db: SupabaseClient,
  org: string,
  employee: string,
  unreadOnly = false,
): Promise<NotificationPreview> {
  let list = db
    .from("employee_notifications")
    .select(
      "id,title,message,category,read_at,created_at,resource_type,resource_id",
    )
    .eq("organization_id", org)
    .eq("employee_id", employee);
  if (unreadOnly) list = list.is("read_at", null);
  const [rows, count] = await Promise.all([
    list
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(10),
    db
      .from("employee_notifications")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org)
      .eq("employee_id", employee)
      .is("read_at", null),
  ]);
  return {
    items: rows.error ? [] : (rows.data ?? []),
    unreadCount: count.error ? null : (count.count ?? 0),
    error: Boolean(rows.error || count.error),
  };
}
export function notificationDestination(item: NotificationItem) {
  const sections: Record<string, string> = {
    time_off_requests: "time-off",
    attendance_correction_requests: "attendance",
    benefit_change_requests: "benefits",
    internal_job_applications: "internal-jobs",
    recruiting_offers: "recruiting",
  };
  const section = sections[item.resource_type ?? ""];
  return section &&
    item.resource_id &&
    /^[0-9a-f-]{36}$/i.test(item.resource_id)
    ? `/portal/${section}?q=${encodeURIComponent(item.resource_id)}`
    : "/portal/updates";
}
