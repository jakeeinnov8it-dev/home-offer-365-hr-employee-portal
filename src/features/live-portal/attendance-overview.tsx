import Link from "next/link";
import {
  ArrowRight,
  CalendarDays,
  ClipboardCheck,
  Clock3,
  Coffee,
  FilePenLine,
} from "lucide-react";
import type { AttendanceData } from "./attendance-data";
import { workedTime } from "./attendance-state";
import { ClockActions } from "./clock-actions";

const states = {
  idle: "Not clocked in",
  working: "Working",
  break: "On break",
  out: "Clocked out",
  unavailable: "Status unavailable",
};
const activity: Record<string, string> = {
  clock_in: "Clocked in",
  break_start: "Started break",
  break_end: "Ended break",
  clock_out: "Clocked out",
};
export function AttendanceOverview({
  data,
  canReview,
  canSchedule,
}: {
  data: AttendanceData;
  canReview: boolean;
  canSchedule: boolean;
}) {
  const time = (stamp: string | null | undefined) =>
    stamp
      ? new Intl.DateTimeFormat("en-US", {
          timeZone: data.calendar.timezone,
          hour: "numeric",
          minute: "2-digit",
        }).format(new Date(stamp))
      : "—";
  const date = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date(`${data.calendar.today}T12:00:00Z`));
  return (
    <div className="attendance-overview">
      <p className="attendance-date">
        {date} · Times shown in {data.calendar.timezone}
      </p>
      <nav
        className="attendance-section-links"
        aria-label="Attendance sections"
      >
        <a href="#attendance-today" aria-current="location">
          <Clock3 size={16} aria-hidden="true" /> Today
        </a>
        <a href="#records-employee_timesheets">Timesheets</a>
        <a href="#action-attendance-correction">Request correction</a>
        {canReview && (
          <a href="#action-attendance-review">Review corrections</a>
        )}
        {canSchedule && <a href="#action-schedule-create">Schedules</a>}
      </nav>
      {(data.error || data.calendar.fallback) && (
        <p className="feedback error" role="alert">
          {data.calendar.fallback
            ? "Organization timezone unavailable; times are shown in UTC. "
            : ""}
          {data.error
            ? "Some attendance data could not load. Unavailable values are shown as —. Refresh to retry."
            : ""}
        </p>
      )}
      <div className="attendance-today-grid">
        <section
          id="attendance-today"
          className="panel attendance-today-card"
          aria-labelledby="attendance-today-title"
        >
          <div className="panel-heading">
            <h2 id="attendance-today-title">Your time today</h2>
            <span className={`attendance-status ${data.state}`}>
              <span aria-hidden="true" />
              {states[data.state]}
            </span>
          </div>
          <p
            className="attendance-worked"
            aria-label={`Worked today: ${workedTime(data.todayMinutes)}`}
          >
            {workedTime(data.todayMinutes)}
          </p>
          <p className="attendance-worked-caption">
            {data.today?.corrected
              ? "Approved correction applied to today's total"
              : "Worked time recorded for today"}
          </p>
          <ClockActions state={data.state} />
          <dl className="attendance-time-details">
            <div>
              <dt>Clock in</dt>
              <dd>{time(data.today?.first_clock_in)}</dd>
            </div>
            <div>
              <dt>
                <Coffee size={14} aria-hidden="true" /> Break status
              </dt>
              <dd>
                {data.state === "unavailable"
                  ? "—"
                  : data.state === "break"
                    ? "On break"
                    : "Not on break"}
              </dd>
            </div>
            <div>
              <dt>Clock out</dt>
              <dd>{time(data.today?.last_clock_out)}</dd>
            </div>
          </dl>
          <p className="helper">
            Clock status follows your latest punch, including overnight shifts.
            Today&apos;s total follows your timesheet work date. Totals update
            after an action or page refresh.
          </p>
        </section>
        <aside
          className="attendance-guidance"
          aria-labelledby="attendance-guidance-title"
        >
          <span className="attendance-guide-icon">
            <FilePenLine size={25} aria-hidden="true" />
          </span>
          <h2 id="attendance-guidance-title">A clear record of your day</h2>
          <p>
            Your punches are recorded securely. If a time is missing or
            incorrect, send a correction request for review.
          </p>
          <div className="attendance-guide-action">
            <small>NEED TO FIX AN ENTRY?</small>
            <a
              href="#action-attendance-correction"
              className="action secondary"
            >
              Request correction <ArrowRight size={15} aria-hidden="true" />
            </a>
          </div>
          <p className="helper">
            Correction form times currently use UTC. Check the field labels
            before submitting.
          </p>
        </aside>
      </div>
      <div className="attendance-summary-grid">
        {[
          {
            label: "Worked this week",
            value: workedTime(data.weekMinutes),
            detail: `From ${data.weekStart}`,
            icon: Clock3,
          },
          {
            label: "Days with records",
            value: data.recordedDays ?? "—",
            detail: "This week, through today",
            icon: CalendarDays,
          },
          {
            label: "Pending corrections",
            value: data.pendingCorrections ?? "—",
            detail: "Your requests awaiting review",
            icon: ClipboardCheck,
          },
        ].map(({ label, value, detail, icon: Icon }) => (
          <div className="metric" key={label}>
            <p>
              <Icon size={15} aria-hidden="true" /> {label}
            </p>
            <strong>{value}</strong>
            <small>{detail}</small>
          </div>
        ))}
      </div>
      <section
        className="panel attendance-activity"
        aria-labelledby="attendance-activity-title"
      >
        <div className="panel-heading">
          <h2 id="attendance-activity-title">Recent activity</h2>
          <a href="#records-attendance_events" className="text-button">
            View records <ArrowRight size={14} aria-hidden="true" />
          </a>
        </div>
        {data.historyError ? (
          <p role="alert">Unable to load recent clock activity.</p>
        ) : !data.history.length ? (
          <p className="empty-state">
            No clock activity yet. Clock in when you are ready to start your
            workday.
          </p>
        ) : (
          <ol>
            {data.history.map((event) => (
              <li key={event.id}>
                <span className="attendance-event-dot" aria-hidden="true" />
                <div>
                  <strong>
                    {activity[event.event_type] || "Attendance event"}
                  </strong>
                  <span>
                    {new Intl.DateTimeFormat("en-US", {
                      timeZone: data.calendar.timezone,
                      month: "short",
                      day: "numeric",
                    }).format(new Date(event.occurred_at))}
                  </span>
                </div>
                <time dateTime={event.occurred_at}>
                  {time(event.occurred_at)}
                </time>
              </li>
            ))}
          </ol>
        )}
      </section>
      <div className="attendance-records-heading">
        <div>
          <h2>Attendance tools & records</h2>
          <p>
            Request an adjustment, review permitted records, or manage
            schedules.
          </p>
        </div>
        <Link href="/portal/attendance" className="text-button">
          Reset record search
        </Link>
      </div>
    </div>
  );
}
