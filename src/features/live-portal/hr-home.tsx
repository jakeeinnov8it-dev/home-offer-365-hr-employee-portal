import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CheckCheck,
  ClipboardCheck,
  Clock3,
  Gift,
  Search,
  UserRoundPlus,
  UserSearch,
  ChartNoAxesCombined,
} from "lucide-react";
import type { HrHomeData } from "./hr-home-data";

const icons = {
  leave: CalendarCheck,
  onboarding: ClipboardCheck,
  attendance: Clock3,
  benefits: Gift,
};
function calendarDate(value: string) {
  return new Date(`${value}T12:00:00Z`);
}

export function HrHome({
  data,
  organizationName,
  name,
}: {
  data: HrHomeData;
  organizationName: string;
  name: string;
}) {
  const { calendar, metrics, focus, upcoming } = data;
  const attention = focus.filter(
    (item) => item.count !== null && item.count > 0,
  ).length;
  const headingDate = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(calendarDate(calendar.today));
  return (
    <div className="hr-home">
      <div className="page-heading">
        <div>
          <p className="eyebrow">{organizationName} · HR workspace</p>
          <h1>People operations, in focus</h1>
          <p>
            {headingDate} · Welcome, {name}
          </p>
        </div>
        <Link className="action secondary" href="/portal/search">
          <Search size={17} aria-hidden="true" /> Search workspace
        </Link>
      </div>
      {data.error && (
        <p className="feedback error" role="alert">
          Some dashboard records could not load. Unavailable counts are shown as
          —. Refresh or open the relevant module to retry.
        </p>
      )}
      {calendar.fallback && (
        <p className="feedback error" role="alert">
          Your organization timezone is unavailable. Dashboard dates are shown
          in UTC; ask your administrator to check the organization settings.
        </p>
      )}
      <section className="dashboard-banner" aria-labelledby="hr-hero-title">
        <div>
          <h2 id="hr-hero-title">Keep your people moving forward.</h2>
          <p>Your people, priorities, and next steps. All in one place.</p>
        </div>
        <Link className="action hr-invite" href="/portal/invitations">
          <UserRoundPlus size={18} aria-hidden="true" /> Invite employee
        </Link>
      </section>
      <div className="metric-grid four">
        {metrics.map((metric) => (
          <Link
            href={metric.href}
            className="metric hr-metric"
            key={metric.label}
          >
            <p>{metric.label}</p>
            <strong>
              {metric.value === null ? (
                <span aria-label="Unavailable">—</span>
              ) : (
                metric.value.toLocaleString("en-US")
              )}
            </strong>
            <small>{metric.detail}</small>
            <ArrowRight
              className="hr-metric-arrow"
              size={16}
              aria-hidden="true"
            />
          </Link>
        ))}
      </div>
      <div className="hr-home-columns">
        <section className="panel" aria-labelledby="hr-focus-title">
          <div className="panel-heading">
            <h2 id="hr-focus-title">Focus for today</h2>
            <span className="subtle-chip">
              {data.error
                ? "Review queues"
                : `${attention} ${attention === 1 ? "area needs" : "areas need"} attention`}
            </span>
          </div>
          {!data.error && attention === 0 && (
            <p className="hr-clear">
              <CheckCheck size={18} aria-hidden="true" /> You’re all caught up
              on these review queues.
            </p>
          )}
          <div className="hr-focus-list">
            {focus.map((item) => {
              const Icon = icons[item.key as keyof typeof icons];
              return (
                <div className="hr-focus-row" key={item.key}>
                  <span className="hr-row-icon">
                    <Icon size={21} aria-hidden="true" />
                  </span>
                  <div className="hr-focus-copy">
                    <h3>{item.title}</h3>
                    <p>
                      {item.count === null
                        ? "Unable to load this queue"
                        : item.count === 0
                          ? "Nothing pending here"
                          : `${item.count.toLocaleString("en-US")} ${item.count === 1 ? "item" : "items"} to review`}
                      <span>{item.detail}</span>
                    </p>
                  </div>
                  <Link
                    href={item.href}
                    className="action secondary"
                    aria-label={`Open: ${item.title}`}
                  >
                    Open <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              );
            })}
          </div>
          <Link href="/portal/reports" className="text-button hr-panel-link">
            Explore people reports <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </section>
        <section className="panel" aria-labelledby="hr-upcoming-title">
          <div className="panel-heading">
            <h2 id="hr-upcoming-title">Coming up</h2>
            <span className="subtle-chip">Next 14 days</span>
          </div>
          {upcoming.length === 0 ? (
            <div className="hr-upcoming-empty">
              <CalendarCheck size={28} aria-hidden="true" />
              <h3>
                {data.upcomingError
                  ? "Schedule unavailable"
                  : "A little room to plan ahead"}
              </h3>
              <p>
                {data.upcomingError
                  ? "Open onboarding to check upcoming dates."
                  : "No new starters or onboarding deadlines are scheduled in the next 14 days."}
              </p>
            </div>
          ) : (
            <ul className="hr-upcoming-list">
              {upcoming.map((item) => (
                <li key={item.id}>
                  <time dateTime={item.date} className="hr-date-pill">
                    <strong>{item.date.slice(8)}</strong>
                    <span>
                      {new Intl.DateTimeFormat("en-US", {
                        timeZone: "UTC",
                        month: "short",
                      }).format(calendarDate(item.date))}
                    </span>
                  </time>
                  <div>
                    <Link href={item.href}>{item.title}</Link>
                    <p>{item.detail}</p>
                    <small>
                      {item.date === calendar.today
                        ? "Today"
                        : new Intl.DateTimeFormat("en-US", {
                            timeZone: "UTC",
                            weekday: "short",
                            month: "short",
                            day: "numeric",
                          }).format(calendarDate(item.date))}
                    </small>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Link
            href="/portal/onboarding"
            className="action secondary hr-panel-link"
          >
            View onboarding <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </section>
      </div>
      <section
        className="panel hr-shortcuts"
        aria-labelledby="hr-shortcuts-title"
      >
        <div>
          <h2 id="hr-shortcuts-title">Your HR toolkit</h2>
          <p>Pick up where your team needs you.</p>
        </div>
        <div className="hr-shortcut-links">
          {[
            {
              href: "/portal/recruiting",
              label: "Recruiting pipeline",
              icon: UserSearch,
            },
            {
              href: "/portal/reports",
              label: "People reports",
              icon: ChartNoAxesCombined,
            },
            { href: "/portal/academy", label: "Academy", icon: BookOpen },
            {
              href: "/portal/settings",
              label: "My profile",
              icon: ClipboardCheck,
            },
          ].map(({ href, label, icon: Icon }) => (
            <Link href={href} key={href}>
              <Icon size={19} aria-hidden="true" />
              <span>{label}</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          ))}
        </div>
      </section>
      <p className="helper hr-home-footnote">
        Live company records · Dates use {calendar.timezone} · Your own requests
        are excluded from review counts.
      </p>
    </div>
  );
}
