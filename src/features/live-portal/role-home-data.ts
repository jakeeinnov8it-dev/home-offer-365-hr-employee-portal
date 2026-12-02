import type { SupabaseClient } from "@supabase/supabase-js";
import { companyCalendar } from "./hr-home-data";

type Metric = { label: string; value: number | null; href: string };
export type RoleHomeData = {
  personal: Metric[];
  team: Metric[] | null;
  recruiting: Metric[] | null;
  stages: { name: string; value: number | null }[];
  tasks: { id: string; title: string; due_on: string | null }[];
  requests: {
    id: string;
    starts_on: string;
    ends_on: string;
    status: string;
  }[];
  error: boolean;
  timezoneFallback: boolean;
  timezone: string;
};
export async function loadRoleHome(
  db: SupabaseClient,
  org: string,
  actor: string,
  roles: string[],
  timezone: string,
  now = new Date(),
): Promise<RoleHomeData> {
  const calendar = companyCalendar(now, timezone);
  let error = false;
  const count = (table: string) =>
    db
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org);
  const metric = async (
    label: string,
    href: string,
    query: PromiseLike<{ count: number | null; error: unknown }>,
  ): Promise<Metric> => {
    const result = await query;
    if (result.error) error = true;
    return { label, href, value: result.error ? null : (result.count ?? 0) };
  };
  const teamCount = (table: string) =>
    db
      .from(table)
      .select(
        `id,employees!${table}_organization_id_employee_id_fkey!inner(manager_id)`,
        { count: "exact", head: true },
      )
      .eq("organization_id", org)
      .eq("employees.manager_id", actor)
      .neq("employee_id", actor)
      .eq("status", "pending");
  const [personal, team, recruiting, tasks, requests, stages] =
    await Promise.all([
      Promise.all([
        metric(
          "My pending leave",
          "/portal/time-off",
          count("time_off_requests")
            .eq("employee_id", actor)
            .eq("status", "pending"),
        ),
        metric(
          "My onboarding tasks",
          "/portal/onboarding",
          count("employee_onboarding_tasks")
            .eq("employee_id", actor)
            .eq("owner_role", "employee")
            .eq("status", "pending"),
        ),
        metric(
          "My active courses",
          "/portal/academy",
          count("learning_enrollments")
            .eq("employee_id", actor)
            .is("completed_at", null),
        ),
      ]),
      roles.includes("manager")
        ? Promise.all([
            metric(
              "Direct reports",
              "/portal/people",
              count("employees")
                .eq("manager_id", actor)
                .in("employment_status", ["active", "leave"]),
            ),
            metric(
              "Leave awaiting review",
              "/portal/time-off#action-leave-review",
              teamCount("time_off_requests"),
            ),
            metric(
              "Corrections awaiting review",
              "/portal/attendance#action-attendance-review",
              teamCount("attendance_correction_requests"),
            ),
            metric(
              "Team onboarding tasks",
              "/portal/onboarding",
              teamCount("employee_onboarding_tasks").eq(
                "owner_role",
                "manager",
              ),
            ),
          ])
        : null,
      roles.includes("recruiter")
        ? Promise.all([
            metric(
              "Open positions",
              "/portal/internal-jobs",
              count("internal_job_postings")
                .eq("status", "published")
                .or(`closes_at.is.null,closes_at.gt.${now.toISOString()}`),
            ),
            metric(
              "Active applications",
              "/portal/recruiting",
              count("recruiting_applications").in("stage", [
                "applied",
                "screening",
                "interview",
                "offer",
              ]),
            ),
            metric(
              "Upcoming interviews · 14 days",
              "/portal/recruiting#records-recruiting_interviews",
              count("recruiting_interviews")
                .eq("status", "scheduled")
                .gte("starts_at", now.toISOString())
                .lt(
                  "starts_at",
                  new Date(now.getTime() + 14 * 86400000).toISOString(),
                ),
            ),
            metric(
              "Offers awaiting response",
              "/portal/recruiting#records-recruiting_offers",
              count("recruiting_offers").eq("status", "sent"),
            ),
          ])
        : null,
      db
        .from("employee_onboarding_tasks")
        .select("id,title,due_on")
        .eq("organization_id", org)
        .eq("employee_id", actor)
        .eq("owner_role", "employee")
        .eq("status", "pending")
        .order("due_on", { nullsFirst: false })
        .order("id")
        .limit(5),
      db
        .from("time_off_requests")
        .select("id,starts_on,ends_on,status")
        .eq("organization_id", org)
        .eq("employee_id", actor)
        .order("created_at", { ascending: false })
        .order("id")
        .limit(3),
      roles.includes("recruiter")
        ? Promise.all(
            ["applied", "screening", "interview", "offer", "hired"].map(
              async (name) => {
                const result = await count("recruiting_applications").eq(
                  "stage",
                  name,
                );
                if (result.error) error = true;
                return {
                  name,
                  value: result.error ? null : (result.count ?? 0),
                };
              },
            ),
          )
        : [],
    ]);
  if (tasks.error || requests.error) error = true;
  return {
    personal,
    team,
    recruiting,
    stages,
    tasks: tasks.error ? [] : (tasks.data ?? []),
    requests: requests.error ? [] : (requests.data ?? []),
    error,
    timezone: calendar.timezone,
    timezoneFallback: calendar.fallback,
  };
}
