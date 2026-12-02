import type { SupabaseClient } from "@supabase/supabase-js";

export function companyCalendar(now: Date, timezone: string) {
  let zone = timezone;
  let fallback = false;
  try {
    if (!timezone) throw new Error("Missing organization timezone");
    new Intl.DateTimeFormat("en-US", { timeZone: zone }).format(now);
  } catch {
    zone = "UTC";
    fallback = true;
  }
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (name: string) =>
    parts.find((entry) => entry.type === name)!.value;
  const today = `${part("year")}-${part("month")}-${part("day")}`;
  const end = new Date(`${today}T12:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 14);
  return {
    today,
    monthStart: `${today.slice(0, 7)}-01`,
    through: end.toISOString().slice(0, 10),
    timezone: zone,
    fallback,
  };
}

export type HrHomeData = Awaited<ReturnType<typeof loadHrHome>>;
export async function loadHrHome(
  db: SupabaseClient,
  organizationId: string,
  actor: string,
  timezone: string,
  now = new Date(),
) {
  // Invoked only after verified employee access and the request-bound client.
  const calendar = companyCalendar(now, timezone);
  const count = (table: string) =>
    db
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId);
  const [
    active,
    newHires,
    positions,
    enrollments,
    leave,
    corrections,
    benefits,
    overdue,
    starters,
    tasks,
  ] = await Promise.all([
    count("employees").eq("employment_status", "active"),
    count("employees")
      .in("employment_status", ["active", "leave"])
      .gte("start_date", calendar.monthStart)
      .lte("start_date", calendar.today),
    count("internal_job_postings")
      .eq("status", "published")
      .or(`closes_at.is.null,closes_at.gt.${now.toISOString()}`),
    count("employee_benefit_enrollments").eq("status", "pending"),
    count("time_off_requests")
      .eq("status", "pending")
      .neq("employee_id", actor),
    count("attendance_correction_requests")
      .eq("status", "pending")
      .neq("employee_id", actor),
    count("benefit_change_requests")
      .eq("status", "pending")
      .neq("employee_id", actor),
    count("employee_onboarding_tasks")
      .eq("status", "pending")
      .lt("due_on", calendar.today),
    db
      .from("employees")
      .select("id,first_name,last_name,job_title,start_date")
      .eq("organization_id", organizationId)
      .in("employment_status", ["invited", "active", "leave"])
      .gte("start_date", calendar.today)
      .lte("start_date", calendar.through)
      .order("start_date")
      .order("id")
      .limit(5),
    db
      .from("employee_onboarding_tasks")
      .select("id,employee_id,title,due_on")
      .eq("organization_id", organizationId)
      .eq("status", "pending")
      .gte("due_on", calendar.today)
      .lte("due_on", calendar.through)
      .order("due_on")
      .order("id")
      .limit(5),
  ]);
  const value = (result: { error: unknown; count: number | null }) =>
    result.error ? null : result.count;
  const metrics = [
    {
      label: "Active employees",
      value: value(active),
      detail: "Currently active team members",
      href: "/portal/people",
    },
    {
      label: "New hires this month",
      value: value(newHires),
      detail: "Started this month · active or on leave",
      href: "/portal/people",
    },
    {
      label: "Open positions",
      value: value(positions),
      detail: "Published and accepting applications",
      href: "/portal/recruiting",
    },
    {
      label: "Pending enrollments",
      value: value(enrollments),
      detail: "Benefits awaiting activation",
      href: "/portal/benefits#records-employee_benefit_enrollments",
    },
  ];
  const focus = [
    {
      key: "leave",
      title: "Review time-off requests",
      count: value(leave),
      detail: "Pending requests from other employees",
      href: "/portal/time-off?q=pending#records-time_off_requests",
    },
    {
      key: "onboarding",
      title: "Check onboarding readiness",
      count: value(overdue),
      detail: "Pending tasks past their due date",
      href: "/portal/onboarding?q=pending#records-employee_onboarding_tasks",
    },
    {
      key: "attendance",
      title: "Review attendance corrections",
      count: value(corrections),
      detail: "Pending corrections from other employees",
      href: "/portal/attendance?q=pending#records-attendance_correction_requests",
    },
    {
      key: "benefits",
      title: "Review benefit changes",
      count: value(benefits),
      detail: "Pending changes from other employees",
      href: "/portal/benefits?q=pending#records-benefit_change_requests",
    },
  ];
  const upcoming = [
    ...(starters.error ? [] : starters.data || []).map((person) => ({
      id: `starter-${person.id}`,
      date: String(person.start_date),
      title: `${person.first_name} ${person.last_name}`,
      detail: `New starter · ${person.job_title}`,
      href: "/portal/people",
    })),
    ...(tasks.error ? [] : tasks.data || []).map((task) => ({
      id: `task-${task.id}`,
      date: String(task.due_on),
      title: String(task.title),
      detail: "Onboarding task due",
      href: "/portal/onboarding#records-employee_onboarding_tasks",
    })),
  ]
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .slice(0, 5);
  return {
    calendar,
    metrics,
    focus,
    upcoming,
    error: [
      active,
      newHires,
      positions,
      enrollments,
      leave,
      corrections,
      benefits,
      overdue,
      starters,
      tasks,
    ].some((result) => Boolean(result.error)),
    upcomingError: Boolean(starters.error || tasks.error),
  };
}
