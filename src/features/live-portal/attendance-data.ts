import type { SupabaseClient } from "@supabase/supabase-js";
import { companyCalendar } from "./hr-home-data";

import { clockState } from "./attendance-state";
export type AttendanceData = Awaited<ReturnType<typeof loadAttendance>>;
export async function loadAttendance(
  db: SupabaseClient,
  org: string,
  employee: string,
  timezone: string,
  now = new Date(),
) {
  const calendar = companyCalendar(now, timezone);
  const monday = new Date(`${calendar.today}T12:00:00Z`);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const weekStart = monday.toISOString().slice(0, 10);
  const [events, timesheets, corrections] = await Promise.all([
    db
      .from("attendance_events")
      .select("id,event_type,occurred_at,source")
      .eq("organization_id", org)
      .eq("employee_id", employee)
      .order("occurred_at", { ascending: false })
      .order("recorded_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(6),
    db
      .from("employee_timesheets")
      .select(
        "work_date,first_clock_in,last_clock_out,worked_minutes,corrected",
      )
      .eq("organization_id", org)
      .eq("employee_id", employee)
      .gte("work_date", weekStart)
      .lte("work_date", calendar.today)
      .order("work_date", { ascending: false })
      .limit(7),
    db
      .from("attendance_correction_requests")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org)
      .eq("employee_id", employee)
      .eq("status", "pending"),
  ]);
  const history = (events.error ? [] : events.data || []) as {
    id: string;
    event_type: string;
    occurred_at: string;
    source: string;
  }[];
  const days = (timesheets.error ? [] : timesheets.data || []) as {
    work_date: string;
    first_clock_in: string | null;
    last_clock_out: string | null;
    worked_minutes: number | string | null;
    corrected: boolean;
  }[];
  const today = days.find((day) => day.work_date === calendar.today);
  const minutes = (value: number | string | null | undefined) =>
    value == null ? 0 : Number(value);
  const state = clockState(history[0]?.event_type, Boolean(events.error));
  return {
    calendar,
    weekStart,
    state,
    history,
    today,
    todayMinutes: timesheets.error ? null : minutes(today?.worked_minutes),
    weekMinutes: timesheets.error
      ? null
      : days.reduce((total, day) => total + minutes(day.worked_minutes), 0),
    recordedDays: timesheets.error ? null : days.length,
    pendingCorrections: corrections.error ? null : corrections.count,
    historyError: Boolean(events.error),
    error: Boolean(events.error || timesheets.error || corrections.error),
  };
}
