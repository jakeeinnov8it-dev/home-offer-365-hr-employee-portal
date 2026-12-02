import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  ClipboardCheck,
  FileText,
  ShieldCheck,
  ChartNoAxesCombined,
} from "lucide-react";
import type { ModuleHighlights } from "./module-highlights";
import type { ModulePresentation } from "./module-presentation";
import type { Options } from "./action-form";
import type { Dataset } from "./record-loader";
import { ActionShortcut, RecordJump } from "./action-shortcut";

export function ModuleOverview({
  section,
  presentation,
  highlights,
  options,
  datasets,
  actions,
}: {
  section: string;
  presentation: ModulePresentation;
  highlights: ModuleHighlights;
  options: Options;
  datasets: Record<string, Dataset>;
  actions: { action: string; title: string }[];
}) {
  const primary = actions.find((form) => form.action === presentation.primary);
  return (
    <div className={`module-overview module-${section}`}>
      <div className="module-command-row">
        {primary && (
          <ActionShortcut action={primary.action}>
            <ArrowRight size={17} aria-hidden="true" />
            {presentation.primaryLabel}
          </ActionShortcut>
        )}
        {section === "reports" && (
          <a className="action" href="/portal/export" download>
            Download leave CSV
          </a>
        )}
        {section === "onboarding" && (
          <Link href="/portal/academy" className="action secondary">
            <BookOpen size={17} aria-hidden="true" /> Open Academy
          </Link>
        )}
        {section === "recruiting" && (
          <Link href="/portal/internal-jobs" className="action secondary">
            Manage job postings
          </Link>
        )}
        <RecordJump
          id={`records-${presentation.primaryTable}`}
          className="text-button"
        >
          Browse {presentation.collection.toLowerCase()}{" "}
          <ArrowRight size={15} aria-hidden="true" />
        </RecordJump>
      </div>
      {highlights.error && (
        <p role="alert" className="feedback error">
          Some overview data could not load. Unavailable counts are shown as —.
          Refresh to retry.
        </p>
      )}
      {highlights.metrics.length > 0 && (
        <div className="module-metrics">
          {highlights.metrics.map((metric) => (
            <div className="metric" key={metric.label}>
              <p>{metric.label}</p>
              <strong>
                {metric.value === null
                  ? "—"
                  : metric.value.toLocaleString("en-US")}
              </strong>
              <small>{metric.detail}</small>
            </div>
          ))}
        </div>
      )}
      {section === "time-off" && (
        <section className="module-balances" aria-label="Your leave balances">
          {highlights.balances.length ? (
            highlights.balances.map((balance) => (
              <div className="module-balance-card" key={balance.leave_type_id}>
                <span>YOUR BALANCE</span>
                <h2>
                  {options.leave_types?.find(
                    (type) => type.id === balance.leave_type_id,
                  )?.label || "Leave type"}
                </h2>
                <strong>
                  {Number(balance.available_days).toLocaleString("en-US")}{" "}
                  <small>days</small>
                </strong>
                <ActionShortcut
                  action="leave.request"
                  defaults={{ type_id: balance.leave_type_id }}
                  className="text-button"
                >
                  Request this leave <ArrowRight size={14} aria-hidden="true" />
                </ActionShortcut>
              </div>
            ))
          ) : (
            <div className="module-soft-note">
              <ClipboardCheck size={21} aria-hidden="true" />
              <p>
                {highlights.error
                  ? "Leave balances are unavailable."
                  : "No leave balances have been granted to you yet. HR can configure leave types and grant your allowance."}
              </p>
            </div>
          )}
          <p className="helper">
            Up to six personal balances shown. Browse Leave balances below for
            all permitted records.
          </p>
        </section>
      )}
      {section === "onboarding" && highlights.progress && (
        <section
          className="module-progress"
          aria-label="Your onboarding progress"
        >
          <div>
            <h2>
              {highlights.progress.done} of {highlights.progress.total} tasks
              resolved
            </h2>
            <span>Completed or waived</span>
          </div>
          {highlights.progress.total > 0 ? (
            <progress
              value={highlights.progress.done}
              max={highlights.progress.total}
              aria-label="Your completed or waived onboarding tasks"
            />
          ) : (
            <p>No onboarding tasks have been assigned to you yet.</p>
          )}
        </section>
      )}
      {section === "reports" && (
        <div className="module-report-tiles">
          {[
            {
              key: "employee_turnover_monthly",
              title: "Monthly turnover",
              detail: "Departures as a percentage of average headcount",
              icon: ChartNoAxesCombined,
            },
            {
              key: "employee_benefit_enrollments",
              title: "Benefits enrollments",
              detail: "Permitted coverage and participation records",
              icon: ShieldCheck,
            },
            {
              key: "time_off_requests",
              title: "Leave activity",
              detail: "Request dates, duration, and decisions",
              icon: ClipboardCheck,
            },
          ].map(({ key, title, detail, icon: Icon }) => (
            <RecordJump
              id={`records-${key}`}
              className="module-report-tile"
              key={key}
            >
              <Icon size={27} aria-hidden="true" />
              <h2>{title}</h2>
              <p>{detail}</p>
              <strong>
                {datasets[key]?.error
                  ? "—"
                  : (datasets[key]?.count ?? 0).toLocaleString("en-US")}{" "}
                matching records
              </strong>
              <span>
                View report <ArrowRight size={14} aria-hidden="true" />
              </span>
            </RecordJump>
          ))}
        </div>
      )}
      <details
        className={`module-guidance ${section === "invitations" ? "navy" : ""}`}
      >
        <summary>
          <span className="module-guidance-icon">
            {section === "documents" ? (
              <FileText size={23} aria-hidden="true" />
            ) : (
              <ShieldCheck size={23} aria-hidden="true" />
            )}
          </span>
          <strong>
            {section === "invitations"
              ? "A clear start for every teammate"
              : section === "documents"
                ? "Private files, clear access"
                : "Good to know"}
          </strong>
          <span className="module-guidance-label">Read guidance</span>
        </summary>
        <p>{presentation.hint}</p>
      </details>
      <nav
        className="module-record-nav"
        aria-label={`${presentation.collection} sections`}
      >
        {Object.entries(datasets)
          .filter(
            ([key]) =>
              !["employees", "departments", "work_locations"].includes(key) ||
              key === presentation.primaryTable,
          )
          .map(([key]) => (
            <RecordJump key={key} id={`records-${key}`}>
              {key
                .replaceAll("employee_", "")
                .replaceAll("recruiting_", "")
                .replaceAll("learning_", "")
                .replaceAll("internal_", "")
                .replaceAll("_", " ")}
            </RecordJump>
          ))}
      </nav>
    </div>
  );
}
