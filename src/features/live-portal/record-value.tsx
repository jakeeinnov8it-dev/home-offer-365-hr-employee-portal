export function readable(value: unknown) {
  return String(value ?? "—")
    .replaceAll("_", " ")
    .replace(/^\w/, (letter) => letter.toUpperCase());
}
export function byteSize(value: unknown) {
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  return bytes >= 1048576
    ? `${(bytes / 1048576).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
export function StatusBadge({ value }: { value: unknown }) {
  const text = String(value || "Unknown");
  const tone = [
    "active",
    "approved",
    "completed",
    "hired",
    "accepted",
    "published",
  ].includes(text)
    ? "success"
    : [
          "pending",
          "invited",
          "screening",
          "interview",
          "offer",
          "submitted",
          "reviewing",
          "sent",
        ].includes(text)
      ? "pending"
      : ["declined", "rejected", "terminated"].includes(text)
        ? "danger"
        : "neutral";
  return <span className={`record-badge ${tone}`}>{readable(text)}</span>;
}
export function RecordValue({
  column,
  value,
  text,
  timezone,
}: {
  column: string;
  value: unknown;
  text: string;
  timezone: string;
}) {
  if (value === null || value === undefined || value === "")
    return <span className="record-muted">—</span>;
  if (["status", "employment_status", "stage", "decision"].includes(column))
    return <StatusBadge value={value} />;
  if (column === "file_size_bytes") return <>{byteSize(value)}</>;
  if (column === "turnover_rate") return <>{Number(value).toFixed(2)}%</>;
  if (
    [
      "role",
      "owner_role",
      "employment_type",
      "coverage_tier",
      "requested_tier",
      "visibility",
      "event_type",
      "source",
    ].includes(column)
  )
    return <>{column === "role" && value === "hr" ? "HR" : readable(text)}</>;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value)) {
    const dateOnly = value.length === 10;
    const date = new Date(dateOnly ? `${value}T12:00:00Z` : value);
    let zone = timezone || "UTC";
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: zone });
    } catch {
      zone = "UTC";
    }
    if (!Number.isNaN(date.valueOf()))
      return (
        <time dateTime={value}>
          {new Intl.DateTimeFormat("en-US", {
            timeZone: dateOnly ? "UTC" : zone,
            month: "short",
            day: "numeric",
            year: "numeric",
            ...(!dateOnly
              ? ({ hour: "numeric", minute: "2-digit" } as const)
              : {}),
          }).format(date)}
        </time>
      );
  }
  if (text.length > 160)
    return (
      <details className="record-long-text">
        <summary>{text.slice(0, 100)}…</summary>
        <p>{text}</p>
      </details>
    );
  return <>{text}</>;
}
export function columnLabel(column: string) {
  const labels: Record<string, string> = {
    employee_id: "Employee",
    reviewer_id: "Reviewed by",
    manager_id: "Manager",
    department_id: "Department",
    location_id: "Location",
    leave_type_id: "Leave type",
    benefit_plan_id: "Benefit plan",
    course_id: "Course",
    lesson_id: "Lesson",
    posting_id: "Job",
    candidate_id: "Candidate",
    application_id: "Application",
    template_id: "Template",
    schedule_id: "Schedule",
    auth_user_id: "Company login",
    starts_on: "Starts",
    ends_on: "Ends",
    first_name: "First name",
    last_name: "Last name",
    created_at: "Created",
    read_at: "Read",
    requested_days: "Days",
    available_days: "Available days",
    worked_minutes: "Worked minutes",
    starting_headcount: "Starting headcount",
    ending_headcount: "Ending headcount",
    average_headcount: "Average headcount",
    turnover_rate: "Turnover rate",
    missing_start_dates: "Missing start dates",
    is_published: "Published",
    is_active: "Active",
  };
  return labels[column] || readable(column);
}
