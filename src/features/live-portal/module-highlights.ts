import type { SupabaseClient } from "@supabase/supabase-js";
import { companyCalendar } from "./hr-home-data";

export type Highlight = { label: string; value: number | null; detail: string };
export type ModuleHighlights = {
  metrics: Highlight[];
  balances: { leave_type_id: string; available_days: number | string }[];
  error: boolean;
  progress: { done: number; total: number } | null;
};
export async function loadModuleHighlights(
  db: SupabaseClient,
  section: string,
  org: string,
  employee: string,
  now = new Date(),
  timezone = "UTC",
): Promise<ModuleHighlights> {
  const count = (table: string, personal = false) => {
    const query = db
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org);
    return personal ? query.eq("employee_id", employee) : query;
  };
  const result: ModuleHighlights = {
    metrics: [],
    balances: [],
    error: false,
    progress: null,
  };
  const add = (
    label: string,
    data: { error: unknown; count: number | null },
    detail: string,
  ) => {
    result.metrics.push({
      label,
      value: data.error ? null : data.count,
      detail,
    });
    result.error ||= Boolean(data.error);
  };
  switch (section) {
    case "time-off": {
      const [pending, approved, balances] = await Promise.all([
        count("time_off_requests", true).eq("status", "pending"),
        count("time_off_requests", true).eq("status", "approved"),
        db
          .from("employee_time_off_balances")
          .select("leave_type_id,available_days")
          .eq("organization_id", org)
          .eq("employee_id", employee)
          .order("leave_type_id")
          .limit(6),
      ]);
      add("Pending requests", pending, "Your requests awaiting a decision");
      add("Approved requests", approved, "Your approved request history");
      result.balances = balances.error ? [] : balances.data || [];
      result.error ||= Boolean(balances.error);
      break;
    }
    case "benefits": {
      const [active, pending, plans] = await Promise.all([
        count("employee_benefit_enrollments", true).eq("status", "active"),
        count("benefit_change_requests", true).eq("status", "pending"),
        count("benefit_plans").eq("is_active", true),
      ]);
      add(
        "Your active enrollments",
        active,
        "Coverage currently marked active",
      );
      add("Your pending changes", pending, "Awaiting HR review");
      add("Available plans", plans, "Active company benefit plans");
      break;
    }
    case "onboarding": {
      const [completed, waived, pending] = await Promise.all([
        count("employee_onboarding_tasks", true).eq("status", "completed"),
        count("employee_onboarding_tasks", true).eq("status", "waived"),
        count("employee_onboarding_tasks", true).eq("status", "pending"),
      ]);
      add("Completed", completed, "Your completed onboarding tasks");
      add("Pending", pending, "Your remaining onboarding tasks");
      add("Waived", waived, "Your tasks waived by HR");
      if (
        ![completed, waived, pending].some(
          (item) => item.error || item.count === null,
        )
      )
        result.progress = {
          done: completed.count! + waived.count!,
          total: completed.count! + waived.count! + pending.count!,
        };
      break;
    }
    case "documents": {
      add(
        "Your documents",
        await count("employee_documents", true),
        "Documents linked to your employee record",
      );
      break;
    }
    case "academy": {
      const [enrolled, completed, courses] = await Promise.all([
        count("learning_enrollments", true),
        count("learning_enrollments", true).not("completed_at", "is", null),
        count("learning_courses").eq("is_published", true),
      ]);
      add("Your enrollments", enrolled, "Courses you are enrolled in");
      add("Your completed courses", completed, "Completed course enrollments");
      add("Published courses", courses, "Company courses ready to explore");
      break;
    }
    case "internal-jobs": {
      const [jobs, applied] = await Promise.all([
        count("internal_job_postings")
          .eq("status", "published")
          .or(`closes_at.is.null,closes_at.gt.${now.toISOString()}`),
        count("internal_job_applications", true),
      ]);
      add(
        "Open opportunities",
        jobs,
        "Published jobs still accepting applications",
      );
      add(
        "Your applications",
        applied,
        "Track your submitted applications below",
      );
      break;
    }
    case "invitations": {
      const [active, invited, departments] = await Promise.all([
        count("employees").eq("employment_status", "active"),
        count("employees").eq("employment_status", "invited"),
        count("departments"),
      ]);
      add("Active employees", active, "Active employee accounts");
      add("Invited employees", invited, "Employee records awaiting activation");
      add("Departments", departments, "Configured company departments");
      break;
    }
    case "recruiting": {
      const [pipeline, interviews, offers] = await Promise.all([
        count("recruiting_applications").in("stage", [
          "applied",
          "screening",
          "interview",
          "offer",
        ]),
        count("recruiting_interviews")
          .eq("status", "scheduled")
          .gte("interview_date", companyCalendar(now, timezone).today),
        count("recruiting_offers").eq("status", "sent"),
      ]);
      add(
        "Active applications",
        pipeline,
        "Applications in the hiring pipeline",
      );
      add("Upcoming interviews", interviews, "Scheduled for today or later");
      add("Offers awaiting response", offers, "Offer records marked sent");
      break;
    }
  }
  return result;
}
