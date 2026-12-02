import Link from "next/link";
import {
  ArrowRight,
  Clock3,
  ClipboardCheck,
  UsersRound,
  BriefcaseBusiness,
} from "lucide-react";
import type { RoleHomeData } from "./role-home-data";
import { RecordValue, StatusBadge, readable } from "./record-value";

export function RoleHome({
  data,
  name,
  organization,
}: {
  data: RoleHomeData;
  name: string;
  organization: string;
}) {
  const metrics = (items: RoleHomeData["personal"]) => (
    <div className="role-home-metrics">
      {items.map((item) => (
        <Link href={item.href} className="role-home-metric" key={item.label}>
          <span>{item.label}</span>
          <strong>{item.value ?? "—"}</strong>
          <small>
            View details <ArrowRight size={13} aria-hidden="true" />
          </small>
        </Link>
      ))}
    </div>
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">{organization}</p>
          <h1>Welcome back, {name}</h1>
          <p>
            {data.team && data.recruiting
              ? "Your workday, your team and your hiring priorities."
              : data.team
                ? "Your workday and the people you support."
                : data.recruiting
                  ? "Your workday and your next great hires."
                  : "Your tasks, time and progress in one place."}
          </p>
        </div>
      </div>
      {data.error && (
        <p role="alert" className="feedback error">
          Some workspace data is unavailable. A dash means the count could not
          load; refresh before acting on these summaries.
        </p>
      )}
      {data.timezoneFallback && (
        <p className="feedback">
          The organization timezone is unavailable. Dates use UTC.
        </p>
      )}
      <div className="role-home-intro">
        <div>
          <span className="eyebrow">My workspace</span>
          <h2>Make today a good day</h2>
          <p>Take care of your time and the next task on your list.</p>
        </div>
        <div className="role-home-shortcuts">
          <Link href="/portal/attendance" className="action">
            <Clock3 size={18} aria-hidden="true" />
            Open attendance
          </Link>
          <Link href="/portal/time-off" className="action secondary">
            Request time off
          </Link>
        </div>
      </div>
      {metrics(data.personal)}
      {data.team && (
        <section
          className="panel role-home-section"
          aria-labelledby="manager-home-title"
        >
          <div className="role-home-section-heading">
            <UsersRound size={24} aria-hidden="true" />
            <div>
              <h2 id="manager-home-title">Your team needs you</h2>
              <p>
                Review queues for your direct reports. Personal requests are
                excluded.
              </p>
            </div>
          </div>
          {metrics(data.team)}
          <p className="helper">
            Open the module to review a request. Decisions require an explicit
            submission.
          </p>
        </section>
      )}
      {data.recruiting && (
        <section
          className="panel role-home-section"
          aria-labelledby="recruiter-home-title"
        >
          <div className="role-home-section-heading">
            <BriefcaseBusiness size={24} aria-hidden="true" />
            <div>
              <h2 id="recruiter-home-title">Keep hiring moving</h2>
              <p>
                Your organization’s hiring pipeline, within your assigned
                access.
              </p>
            </div>
          </div>
          {metrics(data.recruiting)}
          <div className="role-home-stages">
            {data.stages.map((stage) => (
              <Link
                href={`/portal/recruiting?q=${stage.name}`}
                key={stage.name}
              >
                <span>{readable(stage.name)}</span>
                <strong>{stage.value ?? "—"}</strong>
              </Link>
            ))}
          </div>
          <p className="helper">
            Stage totals cover all permitted applications, including historical
            hires. Accepted offers go to HR for account creation; they do not
            automatically create employees.
          </p>
        </section>
      )}
      <div className="two-grid role-home-lists">
        <section className="panel">
          <div className="role-home-list-heading">
            <h2>My next steps</h2>
            <ClipboardCheck size={23} aria-hidden="true" />
          </div>
          <p className="helper">
            Up to five pending tasks assigned to you as an employee.
          </p>
          {data.tasks.length ? (
            <ul>
              {data.tasks.map((task) => (
                <li key={task.id}>
                  <Link href={`/portal/onboarding?q=${task.id}`}>
                    <strong>{task.title}</strong>
                    <span>
                      Due{" "}
                      <RecordValue
                        column="due_on"
                        value={task.due_on}
                        text=""
                        timezone={data.timezone}
                      />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty-state">
              {data.error
                ? "No tasks available to display. Check Onboarding for the current records."
                : "You have no pending employee-owned onboarding tasks."}
            </p>
          )}
          <Link href="/portal/onboarding" className="text-button">
            View onboarding <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </section>
        <section className="panel">
          <div className="role-home-list-heading">
            <h2>My recent time off</h2>
            <Clock3 size={23} aria-hidden="true" />
          </div>
          <p className="helper">Your three most recent requests.</p>
          {data.requests.length ? (
            <ul>
              {data.requests.map((request) => (
                <li key={request.id}>
                  <Link href={`/portal/time-off?q=${request.id}`}>
                    <strong>
                      <RecordValue
                        column="starts_on"
                        value={request.starts_on}
                        text=""
                        timezone={data.timezone}
                      />{" "}
                      –{" "}
                      <RecordValue
                        column="ends_on"
                        value={request.ends_on}
                        text=""
                        timezone={data.timezone}
                      />
                    </strong>
                    <StatusBadge value={request.status} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty-state">
              {data.error
                ? "No requests available to display. Check Time off for current records."
                : "Your submitted requests will appear here."}
            </p>
          )}
          <Link href="/portal/time-off" className="text-button">
            View time off <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </section>
      </div>
      <p className="helper">
        Summaries refresh after actions, navigation or reload. They are not live
        notifications.
      </p>
    </>
  );
}
