export const PAGE_SIZE = 25;
export type RecordSearchParams = Record<string, string | string[] | undefined>;

export function searchValue(value: string | string[] | undefined) {
  return (typeof value === "string" ? value : "").trim().slice(0, 100);
}

export function recordPage(value: string | string[] | undefined) {
  if (typeof value !== "string" || !/^[1-9]\d{0,6}$/.test(value)) return 1;
  return Math.min(Number(value), 1000000);
}

const textColumns = new Set([
  "first_name",
  "last_name",
  "work_email",
  "email",
  "phone",
  "job_title",
  "employee_number",
  "employment_status",
  "name",
  "description",
  "title",
  "status",
  "employee_note",
  "decision",
  "reason",
  "event_type",
  "source",
  "employee_reason",
  "timezone",
  "category",
  "provider_name",
  "summary",
  "coverage_tier",
  "requested_tier",
  "instructions",
  "owner_role",
  "employment_type",
  "document_type",
  "file_name",
  "visibility",
  "content_markdown",
  "media_url",
  "cover_note",
  "stage",
  "from_stage",
  "to_stage",
  "note",
  "format",
  "message",
  "role",
]);
const dateColumns = new Set([
  "start_date",
  "starts_on",
  "ends_on",
  "work_date",
  "effective_from",
  "effective_to",
  "due_on",
  "proposed_start_date",
  "interview_date",
  "month",
]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Column names only come from the server-owned module catalog. Values are quoted
// for PostgREST's OR grammar; user input cannot become a column or operator.
export function recordFilters(columns: string, term: string) {
  const fields = columns.split(",");
  if (!term) return [];
  if (uuid.test(term))
    return [
      fields
        .filter((c) => c === "id" || c.endsWith("_id"))
        .map((c) => `${c}.eq.${term}`)
        .join(","),
    ].filter(Boolean);
  if (/^\d{4}-\d{2}-\d{2}$/.test(term)) {
    const date = new Date(`${term}T00:00:00Z`);
    if (
      !Number.isNaN(date.valueOf()) &&
      date.toISOString().slice(0, 10) === term
    ) {
      const dates = fields.filter((c) => dateColumns.has(c));
      if (dates.length) return [dates.map((c) => `${c}.eq.${term}`).join(",")];
    }
  }
  const searchable = fields.filter((c) => textColumns.has(c));
  if (!searchable.length) return [];
  // Multiple words can match different fields, e.g. an employee's full name.
  return term
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 10)
    .map((word) => {
      const pattern = `%${word.replace(/[\\%_]/g, "\\$&")}%`;
      const quoted = `"${pattern.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
      return searchable.map((c) => `${c}.ilike.${quoted}`).join(",");
    });
}

const compositeKeys: Record<string, string[]> = {
  learning_lesson_progress: ["enrollment_id", "lesson_id"],
  employee_roles: ["employee_id", "role"],
  employee_time_off_balances: ["employee_id", "leave_type_id"],
  employee_timesheets: ["employee_id", "work_date"],
  employee_turnover_monthly: ["month"],
};
export function recordIdentity(key: string) {
  return compositeKeys[key] || ["id"];
}

export function paginationHref(
  section: string,
  params: RecordSearchParams,
  key: string,
  page: number,
) {
  const values = new URLSearchParams();
  const term = searchValue(params.q);
  if (term) values.set("q", term);
  for (const [name, value] of Object.entries(params)) {
    if (/^page_[a-z_]+$/.test(name) && recordPage(value) > 1)
      values.set(name, String(recordPage(value)));
  }
  if (page > 1) values.set(`page_${key}`, String(page));
  else values.delete(`page_${key}`);
  return `/portal/${encodeURIComponent(section)}${values.size ? `?${values}` : ""}#records-${key}`;
}
