import Link from "next/link";
import { EmployeeAvatar } from "./employee-avatar";
import { NotificationCards } from "./notification-cards";
import type { NotificationItem } from "./notification-data";
import {
  ArrowRight,
  BookOpen,
  BriefcaseBusiness,
  CheckCheck,
  ClipboardCheck,
  Download,
  FileText,
  Gift,
  Play,
  UserRound,
} from "lucide-react";
import type { Row } from "./record-loader";
import type { Options } from "./action-form";
import { ActionShortcut } from "./action-shortcut";
import { byteSize, readable, RecordValue, StatusBadge } from "./record-value";

export function collectionLayout(section: string, key: string) {
  return (
    (
      {
        updates: "employee_notifications",
        benefits: "benefit_plans",
        academy: "learning_courses",
        "internal-jobs": "internal_job_postings",
        documents: "employee_documents",
        onboarding: "employee_onboarding_tasks",
        invitations: "employees",
        recruiting: "recruiting_applications",
        reports: "employee_turnover_monthly",
      } as Record<string, string>
    )[section] === key
  );
}
export function RecordCollection({
  section,
  rows,
  options,
  actor,
  roles,
  actions,
  timezone,
  now,
}: {
  section: string;
  rows: Row[];
  options: Options;
  actor: string;
  roles: string[];
  actions: string[];
  timezone: string;
  now: string;
}) {
  const label = (source: string, id: unknown) =>
    options[source]?.find((item) => item.id === id)?.label || "Not specified";
  const can = (action: string) => actions.includes(action);
  const date = (value: Row[string]) => (
    <RecordValue
      column="date"
      value={value}
      text={String(value || "—")}
      timezone={timezone}
    />
  );
  if (section === "recruiting")
    return (
      <div
        className="module-pipeline"
        tabIndex={0}
        role="region"
        aria-label="Hiring stages for applications on this results page"
      >
        {[
          "applied",
          "screening",
          "interview",
          "offer",
          "hired",
          "rejected",
          "withdrawn",
        ].map((stage) => {
          const cards = rows.filter((row) => row.stage === stage);
          return (
            <section className="pipeline-lane" data-stage={stage} key={stage}>
              <div className="pipeline-lane-heading">
                <h3>{readable(stage)}</h3>
                <span>{cards.length}</span>
              </div>
              {cards.length ? (
                cards.map((row, index) => (
                  <article
                    key={String(row.id || index)}
                    className="pipeline-card"
                  >
                    <header className="pipeline-card-header">
                      <span className="collection-avatar">
                        <UserRound size={16} aria-hidden="true" />
                      </span>
                      <div>
                        <h4>
                          {label("recruiting_candidates", row.candidate_id)}
                        </h4>
                        <p>
                          {row.public_posting_id
                            ? label(
                                "public_job_postings",
                                row.public_posting_id,
                              )
                            : label("internal_job_postings", row.posting_id)}
                        </p>
                      </div>
                    </header>
                    <small>Applied {date(row.applied_at)}</small>
                    {row.applicant_message && (
                      <p>{String(row.applicant_message)}</p>
                    )}
                    {(row.resume_key || can("candidate.stage")) && (
                      <footer className="pipeline-card-actions">
                        {row.resume_key && (
                          <a
                            className="action secondary"
                            href={`/portal/recruiting/resumes/${row.id}`}
                          >
                            <Download size={15} aria-hidden="true" /> Download
                            résumé
                          </a>
                        )}
                        {can("candidate.stage") && (
                          <ActionShortcut
                            action="candidate.stage"
                            defaults={{
                              target: String(row.id),
                              stage: String(row.stage),
                            }}
                            className="action"
                          >
                            Review stage
                          </ActionShortcut>
                        )}
                      </footer>
                    )}
                  </article>
                ))
              ) : (
                <p className="pipeline-empty">No applications</p>
              )}
            </section>
          );
        })}
      </div>
    );
  if (section === "reports") {
    const ordered = [...rows].sort((a, b) =>
      String(a.month).localeCompare(String(b.month)),
    );
    const maximum = Math.max(
      1,
      ...ordered.map((row) => Number(row.turnover_rate) || 0),
    );
    return (
      <div className="departure-report">
        <p className="helper">
          Monthly turnover uses departures divided by average beginning and
          ending headcount. Missing start dates are shown because they can
          weaken the result.
        </p>
        <div>
          {ordered.map((row, index) => (
            <div className="departure-row" key={String(row.month || index)}>
              <span>{date(row.month)}</span>
              <div className="departure-track" aria-hidden="true">
                <div
                  style={{
                    width: `${(Math.max(0, Number(row.turnover_rate) || 0) / maximum) * 100}%`,
                  }}
                />
              </div>
              <strong>
                {row.turnover_rate === null
                  ? "—"
                  : `${Number(row.turnover_rate).toFixed(2)}%`}{" "}
                <span className="sr-only">turnover rate</span>
              </strong>
              <small>
                {Number(row.departures).toLocaleString("en-US")} departures ·{" "}
                {Number(row.average_headcount).toFixed(2)} average headcount
                {Number(row.missing_start_dates) > 0
                  ? ` · ${Number(row.missing_start_dates)} missing start dates`
                  : ""}
              </small>
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (section === "documents")
    return (
      <div className="document-library">
        {rows.map((row, index) => (
          <article
            className="document-library-row"
            key={String(row.id || index)}
          >
            <span className="document-file-icon">
              <FileText size={23} aria-hidden="true" />
            </span>
            <div className="document-file-copy">
              <h3>
                <a
                  href={`/portal/documents/${row.id}/download?preview=1`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {row.file_name}
                </a>
              </h3>
              <p>
                {readable(row.document_type)} · {byteSize(row.file_size_bytes)}
              </p>
              <small>
                {label("employees", row.employee_id)} ·{" "}
                {row.visibility === "hr_only" ? "HR only" : "Employee & HR"} ·{" "}
                {date(row.created_at)}
              </small>
            </div>
            <div className="document-file-actions">
              <a
                className="action secondary"
                href={`/portal/documents/${row.id}/download?preview=1`}
                target="_blank"
                rel="noreferrer"
              >
                Preview<span className="sr-only"> {row.file_name}</span>
              </a>
              <a
                className="text-button"
                href={`/portal/documents/${row.id}/download`}
              >
                Download<span className="sr-only"> {row.file_name}</span>
              </a>
            </div>
          </article>
        ))}
      </div>
    );
  if (section === "onboarding")
    return (
      <div className="onboarding-checklist">
        {rows.map((row, index) => {
          const actionable =
            row.status === "pending" &&
            !row.learning_lesson_id &&
            ((row.owner_role === "employee" && row.employee_id === actor) ||
              (row.owner_role === "manager" &&
                row.employee_id !== actor &&
                roles.some((role) =>
                  ["manager", "hr", "admin"].includes(role),
                )) ||
              (row.owner_role === "hr" &&
                (roles.includes("hr") || roles.includes("admin"))));
          return (
            <article
              key={String(row.id || index)}
              className="onboarding-checklist-row"
            >
              <span
                className={`checklist-symbol ${row.status === "pending" ? "pending" : "done"}`}
              >
                {row.status === "pending" ? (
                  <ClipboardCheck size={21} aria-hidden="true" />
                ) : (
                  <CheckCheck size={21} aria-hidden="true" />
                )}
              </span>
              <div className="checklist-copy">
                <h3>{row.title}</h3>
                <p>
                  {label("employees", row.employee_id)} · Owner:{" "}
                  {readable(row.owner_role)}
                </p>
                {row.instructions && (
                  <details className="record-long-text">
                    <summary>Read instructions</summary>
                    <p>{row.instructions}</p>
                  </details>
                )}
              </div>
              <div className="checklist-state">
                <StatusBadge value={row.status} />
                <small>Due {date(row.due_on)}</small>
                {row.learning_lesson_id &&
                  row.owner_role === "employee" &&
                  row.employee_id === actor &&
                  row.status === "pending" && (
                    <Link href="/portal/academy" className="text-button">
                      Continue in Academy{" "}
                      <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                  )}
                {actionable && can("task.complete") && (
                  <ActionShortcut
                    action="task.complete"
                    defaults={{ target: String(row.id) }}
                    className="text-button"
                  >
                    Update task <ArrowRight size={14} aria-hidden="true" />
                  </ActionShortcut>
                )}
              </div>
            </article>
          );
        })}
      </div>
    );
  if (section === "updates")
    return (
      <NotificationCards
        items={rows as unknown as NotificationItem[]}
        timezone={timezone}
      />
    );
  if (section === "invitations")
    return (
      <div className="employee-account-list">
        {rows.map((row, index) => (
          <article
            key={String(row.id || index)}
            className="employee-account-row"
          >
            <span className="collection-avatar">
              <EmployeeAvatar
                name={`${row.first_name || ""} ${row.last_name || ""}`}
                id={String(row.id)}
                photoKey={
                  typeof row.profile_photo_key === "string"
                    ? row.profile_photo_key
                    : null
                }
                size={42}
              />
            </span>
            <div>
              <h3>
                {row.first_name} {row.last_name}
              </h3>
              <p>{row.work_email}</p>
              <small>
                {row.job_title} · {label("departments", row.department_id)}
              </small>
            </div>
            <div className="employee-account-state">
              <StatusBadge value={row.employment_status} />
              <small>
                {row.auth_user_id
                  ? "Company login linked"
                  : "Account setup pending"}
              </small>
              {row.id !== actor &&
                roles.some((role) => role === "hr" || role === "admin") && (
                  <Link
                    href={`/portal/invitations?edit=${row.id}#employee-editor`}
                    className="text-button"
                  >
                    Edit employee <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                )}
              {row.id !== actor &&
                row.employment_status === "invited" &&
                !row.auth_user_id &&
                can("employee.invite") && (
                  <ActionShortcut
                    action="employee.invite"
                    defaults={{ target: String(row.id) }}
                    className="text-button"
                  >
                    Send invitation
                  </ActionShortcut>
                )}
            </div>
          </article>
        ))}
      </div>
    );
  return (
    <div className="module-catalog-grid">
      {rows.map((row, index) => {
        const kind =
          section === "benefits"
            ? "benefits"
            : section === "academy"
              ? "academy"
              : "jobs";
        const Icon =
          kind === "benefits"
            ? Gift
            : kind === "academy"
              ? Play
              : BriefcaseBusiness;
        const accepting =
          kind === "jobs" &&
          row.status === "published" &&
          (!row.closes_at ||
            Date.parse(String(row.closes_at)) > Date.parse(now));
        return (
          <article
            className="module-catalog-card"
            key={String(row.id || index)}
          >
            <div
              className={`module-catalog-art ${index % 3 === 0 ? "navy" : ""}`}
            >
              <Icon size={kind === "academy" ? 35 : 28} aria-hidden="true" />
              <span>
                {kind === "benefits"
                  ? "Benefits"
                  : kind === "academy"
                    ? "Academy"
                    : "Internal opportunity"}
              </span>
            </div>
            <div className="module-catalog-copy">
              <h3>{row.name || row.title}</h3>
              <div>
                {kind === "benefits" ? (
                  <StatusBadge value={row.is_active ? "active" : "ended"} />
                ) : kind === "academy" ? (
                  <StatusBadge
                    value={row.is_published ? "published" : "draft"}
                  />
                ) : (
                  <StatusBadge
                    value={
                      accepting
                        ? "published"
                        : row.status === "published"
                          ? "closed"
                          : row.status
                    }
                  />
                )}
              </div>
              <p className="module-card-description">
                {row.summary ||
                  row.description ||
                  "No additional description has been supplied."}
              </p>
              {kind === "benefits" && (
                <small>
                  {row.provider_name || "Provider details not supplied"} ·{" "}
                  {readable(row.category)}
                </small>
              )}
              {kind === "jobs" && (
                <>
                  <small>
                    {label("departments", row.department_id)} ·{" "}
                    {readable(row.employment_type)} ·{" "}
                    {label("work_locations", row.location_id)}
                  </small>
                  {row.closes_at && <small>Closes {date(row.closes_at)}</small>}
                </>
              )}
              <details className="record-long-text">
                <summary>Read full details</summary>
                <p>
                  {row.summary ||
                    row.description ||
                    "No additional description has been supplied."}
                </p>
              </details>
              <div className="module-card-actions">
                {kind === "benefits" &&
                  row.is_active &&
                  can("benefit.request") && (
                    <ActionShortcut
                      action="benefit.request"
                      defaults={{ plan_id: String(row.id) }}
                      className="action secondary"
                    >
                      Request coverage{" "}
                      <ArrowRight size={14} aria-hidden="true" />
                    </ActionShortcut>
                  )}
                {kind === "academy" && (
                  <>
                    <a
                      className="action secondary"
                      href={`/portal/academy?q=${encodeURIComponent(String(row.id))}#records-learning_lessons`}
                    >
                      <BookOpen size={16} aria-hidden="true" /> View lessons
                    </a>
                    {row.is_published && can("course.enroll") && (
                      <ActionShortcut
                        action="course.enroll"
                        defaults={{ course_id: String(row.id) }}
                        className="text-button"
                      >
                        Enroll
                      </ActionShortcut>
                    )}
                  </>
                )}
                {accepting && can("job.apply") && (
                  <ActionShortcut
                    action="job.apply"
                    defaults={{ posting_id: String(row.id) }}
                    className="action secondary"
                  >
                    Apply for this role{" "}
                    <ArrowRight size={14} aria-hidden="true" />
                  </ActionShortcut>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
