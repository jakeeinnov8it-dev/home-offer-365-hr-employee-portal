import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { ModuleSpec } from "./catalog";
import type { Options } from "./action-form";
import { loadRecordPage, type Dataset, type Row } from "./record-loader";
import { recordPage, type RecordSearchParams } from "./record-query";
import { managerChoices } from "./manager-choices";

export type { Row, Dataset } from "./record-loader";
export const referenceTables: Record<string, string> = {
  employee_id: "employees",
  reviewer_id: "employees",
  manager_id: "employees",
  interviewer_id: "employees",
  department_id: "departments",
  location_id: "work_locations",
  leave_type_id: "leave_types",
  benefit_plan_id: "benefit_plans",
  course_id: "learning_courses",
  lesson_id: "learning_lessons",
  posting_id: "internal_job_postings",
  public_posting_id: "public_job_postings",
  candidate_id: "recruiting_candidates",
  application_id: "recruiting_applications",
  template_id: "onboarding_templates",
  schedule_id: "work_schedules",
};
const sources: Record<string, string> = {
  employees: "id,first_name,last_name,work_email",
  departments: "id,name",
  work_locations: "id,name",
  internal_job_postings: "id,title,status",
  learning_lessons: "id,course_id,title",
  learning_courses: "id,title,is_published",
  leave_types: "id,name,is_active",
  benefit_plans: "id,name,is_active",
  managers: "id,first_name,last_name,work_email",
  public_job_postings: "id,title",
  recruiting_interviewers: "id,first_name,last_name",
};
export async function loadModule(
  spec: ModuleSpec,
  params: RecordSearchParams = {},
  term = "",
  organizationId?: string,
) {
  const db = await createClient();
  const tableColumns = new Map(spec.tables.map((t) => [t.key, t.columns]));
  const selections = new Map<string, string>();
  const choiceSources = new Set(
    spec.forms.flatMap((f) =>
      f.fields.flatMap((x) => (x.source ? [x.source] : [])),
    ),
  );
  const needed = new Set(choiceSources);
  for (const table of spec.tables)
    for (const column of table.columns.split(","))
      if (referenceTables[column]) needed.add(referenceTables[column]);
  // Choice labels can themselves reference an employee or another record.
  for (const key of choiceSources)
    for (const column of (tableColumns.get(key) || sources[key] || "").split(
      ",",
    ))
      if (referenceTables[column]) needed.add(referenceTables[column]);
  for (const key of needed) {
    const columns = (
      choiceSources.has(key)
        ? tableColumns.get(key) || sources[key]
        : sources[key] || tableColumns.get(key)
    )
      ?.split(",")
      .filter((column) => column !== "profile_photo_key")
      .join(",");
    if (columns) selections.set(key, columns);
  }
  const tableResults = Promise.all(
    spec.tables.map(
      async (table) =>
        [
          table.key,
          await loadRecordPage(
            db,
            table.key,
            table.columns,
            recordPage(params[`page_${table.key}`]),
            term,
            table.relation,
          ),
        ] as const,
    ),
  );
  // Form choices and display labels are independent of table pagination/search.
  // Merge the current table page below so a located record is actionable too.
  const results = await Promise.all(
    [...selections]
      .filter(([key]) => choiceSources.has(key))
      .map(async ([key, columns]) => {
        if (key === "recruiting_interviewers") {
          const { data, error, count } = await db
            .rpc(
              "recruiting_interviewer_choices",
              { target_org: organizationId },
              { count: "exact" },
            )
            .order("last_name")
            .order("first_name")
            .order("id")
            .limit(1000);
          return [
            key,
            {
              rows: (data ?? []) as Row[],
              error: Boolean(error),
              count,
              page: 1,
            },
          ] as const;
        }
        let query =
          key === "managers"
            ? managerChoices(db, organizationId)
            : db.from(key).select(columns, { count: "exact" }).limit(1000);
        const order = [
          "occurred_at",
          "created_at",
          "applied_at",
          "reviewed_at",
        ].find((c) => columns.split(",").includes(c));
        if (order) query = query.order(order, { ascending: false });
        for (const column of columns.split(",")) {
          if (
            [
              "id",
              "employee_id",
              "leave_type_id",
              "work_date",
              "month",
              "role",
              "lesson_id",
              "enrollment_id",
            ].includes(column)
          )
            query = query.order(column, { ascending: true });
        }
        const { data, error, count } = await query;
        return [
          key,
          {
            rows: (error ? [] : (data ?? [])) as unknown as Row[],
            error: Boolean(error),
            count,
            page: 1,
          },
        ] as const;
      }),
  );
  const datasets = Object.fromEntries(await tableResults) as Record<
    string,
    Dataset
  >;
  const optionDatasets = Object.fromEntries(results) as Record<string, Dataset>;
  // Display-only references need only the IDs used by these pages/choices,
  // rather than another 1,000-record query on every sidebar navigation.
  for (const key of selections.keys())
    optionDatasets[key] ??= { rows: [], error: false, count: null, page: 1 };
  for (const [key, dataset] of Object.entries(datasets)) {
    const source = optionDatasets[key];
    if (!source) {
      optionDatasets[key] = { ...dataset, rows: [...dataset.rows] };
      continue;
    }
    const known = new Set(source.rows.map((row) => row.id).filter(Boolean));
    source.rows.push(
      ...dataset.rows.filter((row) => row.id && !known.has(row.id)),
    );
  }
  // Resolve references from the visible page even when their labels fall beyond
  // the bounded form-choice list. All these lookups still use the user's RLS.
  const missingReferences = new Map<string, Set<string>>();
  const knownReferences = new Map(
    Object.entries(optionDatasets).map(([key, dataset]) => [
      key,
      new Set(dataset.rows.map((row) => row.id)),
    ]),
  );
  for (const dataset of [
    ...Object.values(datasets),
    ...Object.values(optionDatasets),
  ])
    for (const row of dataset.rows)
      for (const [column, value] of Object.entries(row)) {
        const target = referenceTables[column];
        if (!target || typeof value !== "string" || !selections.has(target))
          continue;
        if (knownReferences.get(target)?.has(value)) continue;
        if (!missingReferences.has(target))
          missingReferences.set(target, new Set());
        missingReferences.get(target)!.add(value);
      }
  const lookups = await Promise.all(
    [...missingReferences].flatMap(([key, ids]) => {
      const values = [...ids];
      return Array.from(
        { length: Math.ceil(values.length / 100) },
        async (_, index) => {
          const result = await db
            .from(key === "employees" ? "employee_directory" : key)
            .select(selections.get(key)!)
            .in("id", values.slice(index * 100, (index + 1) * 100));
          return { key, data: result.data, error: result.error };
        },
      );
    }),
  );
  for (const lookup of lookups)
    if (!lookup.error)
      optionDatasets[lookup.key].rows.push(
        ...((lookup.data || []) as unknown as Row[]),
      );
  const options: Options = {};
  for (const [key, { rows }] of Object.entries(optionDatasets)) {
    options[key] = rows
      .filter((r) => typeof r.id === "string")
      .map((r) => ({ id: String(r.id), label: label(r) }));
  }
  if (optionDatasets.recruiting_applications) {
    const labels = (key: string) =>
      new Map(options[key]?.map((entry) => [entry.id, entry.label]));
    const candidates = labels("recruiting_candidates");
    const publicJobs = labels("public_job_postings");
    const previousJobs = labels("internal_job_postings");
    options.recruiting_applications =
      optionDatasets.recruiting_applications.rows
        .filter((row) => typeof row.id === "string")
        .map((row) => ({
          id: String(row.id),
          label: `${candidates.get(String(row.candidate_id)) ?? "Candidate unavailable"} · ${
            (row.public_posting_id
              ? publicJobs.get(String(row.public_posting_id))
              : previousJobs.get(String(row.posting_id))) ??
            "Position unavailable"
          }`,
        }));
  }
  return {
    datasets,
    optionDatasets,
    options,
    optionsLimited: results.some(([, dataset]) => (dataset.count || 0) > 1000),
    optionsError:
      results.some(([, dataset]) => dataset.error) ||
      lookups.some((lookup) => Boolean(lookup.error)),
  };
}
export function label(row: Row) {
  const name = [row.first_name, row.last_name].filter(Boolean).join(" ");
  return String(
    name ||
      row.title ||
      row.name ||
      row.file_name ||
      [
        row.starts_on ||
          row.work_date ||
          row.course_id ||
          row.employee_id ||
          String(row.id).slice(0, 8),
        row.status || row.stage,
      ]
        .filter(Boolean)
        .join(" · "),
  );
}

export function optionsForAction(
  datasets: Record<string, Dataset>,
  base: Options,
  action: string,
  actor: string,
  roles: string[] = [],
): Options {
  const result = { ...base };
  const filtered = (key: string, predicate: (row: Row) => boolean) => {
    result[key] = (datasets[key]?.rows || [])
      .filter(predicate)
      .map((row) => ({ id: String(row.id), label: label(row) }));
  };
  if (action === "leave.request")
    filtered("leave_types", (r) => r.is_active === true);
  if (action === "leave.withdraw")
    filtered(
      "time_off_requests",
      (r) => r.employee_id === actor && r.status === "pending",
    );
  if (action === "leave.review")
    filtered(
      "time_off_requests",
      (r) => r.employee_id !== actor && r.status === "pending",
    );
  if (action === "attendance.review")
    filtered(
      "attendance_correction_requests",
      (r) => r.employee_id !== actor && r.status === "pending",
    );
  if (action === "benefit.review")
    filtered(
      "benefit_change_requests",
      (r) => r.employee_id !== actor && r.status === "pending",
    );
  if (action === "employee.manage")
    filtered("employees", (r) => r.id !== actor);
  if (action === "employee.invite")
    filtered(
      "employees",
      (r) => r.employment_status === "invited" && !r.auth_user_id,
    );
  if (action === "lesson.complete")
    filtered("learning_enrollments", (r) => r.employee_id === actor);
  if (action === "task.complete")
    filtered(
      "employee_onboarding_tasks",
      (r) =>
        r.status === "pending" &&
        !r.learning_lesson_id &&
        ((r.owner_role === "employee" && r.employee_id === actor) ||
          (r.owner_role === "manager" &&
            r.employee_id !== actor &&
            roles.some((role) => ["manager", "hr", "admin"].includes(role))) ||
          (r.owner_role === "hr" &&
            roles.some((role) => ["hr", "admin"].includes(role)))),
    );
  if (action === "job.apply")
    filtered("internal_job_postings", (r) => r.status === "published");
  if (action === "course.enroll")
    filtered("learning_courses", (r) => r.is_published === true);
  if (action === "notice.read")
    filtered("employee_notifications", (r) => !r.read_at);
  for (const key of Object.keys(result)) {
    result[key] = result[key].map((o) => {
      const row = datasets[key]?.rows.find((r) => r.id === o.id);
      const person = base.employees?.find((p) => p.id === row?.employee_id);
      if (action === "benefit.review" && key === "benefit_change_requests") {
        const plan = base.benefit_plans?.find(
          (p) => p.id === row?.benefit_plan_id,
        );
        return {
          id: o.id,
          label: `${person?.label ?? "Employee unavailable"} • ${plan?.label ?? "Benefit plan unavailable"} • ${row?.status ?? "Unknown status"}`,
        };
      }
      return {
        id: o.id,
        label: person ? `${person.label} · ${o.label}` : o.label,
      };
    });
  }
  return result;
}
