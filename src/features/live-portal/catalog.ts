export type FieldSpec = {
  name: string;
  label: string;
  type?: string;
  source?: string;
  options?: string[];
  optional?: boolean;
};
export type FormSpec = {
  action: string;
  title: string;
  access?: "hr" | "reviewer" | "recruiter";
  fields: FieldSpec[];
};
export type TableSpec = {
  key: string;
  title: string;
  columns: string;
  relation?: string;
  access?: FormSpec["access"];
};
export type ModuleSpec = {
  title: string;
  access?: "hr" | "recruiter";
  tables: TableSpec[];
  forms: FormSpec[];
};
const field = (
  name: string,
  label: string,
  type = "text",
  optional = false,
): FieldSpec => ({ name, label, type, optional });
const select = (
  name: string,
  label: string,
  source: string,
  optional = false,
): FieldSpec => ({ name, label, source, optional });
const choice = (name: string, label: string, options: string[]): FieldSpec => ({
  name,
  label,
  options,
});
const labeledChoice = (
  name: string,
  label: string,
  options: { value: string; label: string }[],
): FieldSpec => ({
  name,
  label,
  options: options.map(
    ({ value, label: optionLabel }) => `${value}|${optionLabel}`,
  ),
});
const table = (
  key: string,
  title: string,
  columns: string,
  access?: FormSpec["access"],
): TableSpec => ({
  key,
  title,
  columns,
  access,
});
const reviewFields = (source: string): FieldSpec[] => [
  select("target", "Request", source),
  choice("decision", "Decision", ["approved", "declined"]),
  field("reason", "Reason (required when declining)", "textarea", true),
];
export const modules: Record<string, ModuleSpec> = {
  search: {
    title: "Workspace search",
    tables: [
      {
        ...table(
          "employees",
          "People",
          "id,first_name,last_name,work_email,job_title",
        ),
        relation: "employee_directory",
      },
      table(
        "employee_documents",
        "Documents",
        "id,employee_id,document_type,file_name,created_at",
      ),
      table("learning_courses", "Courses", "id,title,description,is_published"),
      table(
        "internal_job_postings",
        "Job openings",
        "id,title,description,status",
      ),
    ],
    forms: [],
  },
  people: {
    title: "Employee directory",
    tables: [
      {
        ...table(
          "employees",
          "People",
          "id,first_name,last_name,work_email,job_title,department_id,location_id,manager_id,profile_photo_key",
        ),
        relation: "employee_directory",
      },
    ],
    forms: [],
  },
  invitations: {
    title: "Employee accounts & access",
    access: "hr",
    tables: [
      table(
        "employees",
        "Employee accounts",
        "id,first_name,last_name,work_email,job_title,employee_number,start_date,manager_id,department_id,location_id,employment_status,auth_user_id,profile_photo_key",
      ),
      table("employee_roles", "Assigned roles", "employee_id,role"),
    ],
    forms: [
      {
        action: "employee.create",
        title: "Create employee and send invitation",
        access: "hr",
        fields: [
          field("creation_photo", "Profile photo (optional)", "file", true),
          field("first_name", "First name"),
          field("last_name", "Last name"),
          field("email", "Work email", "email"),
          field("employee_number", "Employee number"),
          field("job_title", "Job title"),
          field("start_date", "Employment start date", "date"),
          select("department_id", "Department", "departments", true),
          select("location_id", "Location", "work_locations", true),
          select("manager_id", "Reports to (manager)", "managers", true),
          {
            name: "roles",
            label: "Additional roles",
            type: "roles",
            optional: true,
          },
        ],
      },
      {
        action: "employee.invite",
        title: "Send invitation for an existing invited employee",
        access: "hr",
        fields: [select("target", "Employee", "employees")],
      },
      {
        action: "employee.manage",
        title: "Update employee and roles",
        access: "hr",
        fields: [
          select("target", "Employee", "employees"),
          field("job_title", "Job title"),
          field("start_date", "Employment start date", "date"),
          select("department_id", "Department", "departments", true),
          select("location_id", "Location", "work_locations", true),
          select("manager_id", "Reports to (manager)", "managers", true),
          choice("status", "Employment status", [
            "active",
            "leave",
            "terminated",
            "invited",
          ]),
          {
            name: "roles",
            label: "Additional roles (replaces current roles)",
            type: "roles",
            optional: true,
          },
        ],
      },
      {
        action: "department.create",
        title: "Add department",
        access: "hr",
        fields: [field("name", "Department name")],
      },
      {
        action: "location.create",
        title: "Add work location",
        access: "hr",
        fields: [
          field("name", "Location name"),
          field("timezone", "IANA time zone (e.g. America/New_York)"),
        ],
      },
    ],
  },
  "time-off": {
    title: "Time off",
    tables: [
      table("leave_types", "Leave types", "id,name,description,is_active"),
      table(
        "employee_time_off_balances",
        "Leave balances",
        "employee_id,leave_type_id,available_days",
      ),
      table(
        "time_off_requests",
        "Requests",
        "id,employee_id,leave_type_id,starts_on,ends_on,requested_days,status,employee_note,created_at",
      ),
      table(
        "time_off_reviews",
        "Decision history",
        "request_id,reviewer_id,decision,reason,reviewed_at",
      ),
    ],
    forms: [
      {
        action: "leave.request",
        title: "Request time off",
        fields: [
          select("type_id", "Leave type", "leave_types"),
          field("start", "Start date", "date"),
          field("end", "End date", "date"),
          field("note", "Note", "textarea", true),
        ],
      },
      {
        action: "leave.withdraw",
        title: "Withdraw your pending request",
        fields: [select("target", "Request", "time_off_requests")],
      },
      {
        action: "leave.review",
        title: "Review team request",
        access: "reviewer",
        fields: reviewFields("time_off_requests"),
      },
      {
        action: "leave.type",
        title: "Add leave type",
        access: "hr",
        fields: [
          field("name", "Name"),
          field("description", "Description", "textarea", true),
        ],
      },
      {
        action: "leave.grant",
        title: "Grant or adjust leave balance",
        access: "hr",
        fields: [
          select("employee_id", "Employee", "employees"),
          select("type_id", "Leave type", "leave_types"),
          field("days", "Days (negative for deduction)", "number"),
          field("note", "Adjustment reason", "textarea"),
        ],
      },
    ],
  },
  attendance: {
    title: "Attendance",
    tables: [
      table(
        "employee_timesheets",
        "Worked time and approved corrections",
        "employee_id,work_date,first_clock_in,last_clock_out,worked_minutes,corrected",
      ),
      table(
        "attendance_events",
        "Clock events",
        "id,employee_id,event_type,occurred_at,source",
      ),
      table(
        "attendance_correction_requests",
        "Corrections",
        "id,employee_id,work_date,proposed_clock_in,proposed_clock_out,break_minutes,employee_reason,status",
      ),
      table(
        "attendance_correction_reviews",
        "Correction decisions",
        "request_id,reviewer_id,decision,reason,reviewed_at",
      ),
      table(
        "work_schedules",
        "Schedules",
        "id,name,timezone,weekday,starts_at,ends_at,effective_from,effective_to",
      ),
      table(
        "employee_schedule_assignments",
        "Schedule assignments",
        "employee_id,schedule_id,effective_from,effective_to",
      ),
    ],
    forms: [
      {
        action: "attendance.punch",
        title: "Clock in, break or clock out",
        fields: [
          choice("event", "Action", [
            "clock_in",
            "break_start",
            "break_end",
            "clock_out",
          ]),
        ],
      },
      {
        action: "attendance.correction",
        title: "Request time correction",
        fields: [
          field("date", "Work date", "date"),
          field("start", "Proposed clock in (UTC)", "datetime-local"),
          field("end", "Proposed clock out (UTC)", "datetime-local"),
          field("break_minutes", "Break minutes", "number"),
          field("reason", "Reason", "textarea"),
        ],
      },
      {
        action: "attendance.review",
        title: "Review correction",
        access: "reviewer",
        fields: reviewFields("attendance_correction_requests"),
      },
      {
        action: "schedule.create",
        title: "Add shift schedule",
        access: "hr",
        fields: [
          field("name", "Name"),
          field("timezone", "IANA time zone"),
          labeledChoice("weekday", "Weekday", [
            { value: "0", label: "Sunday" },
            { value: "1", label: "Monday" },
            { value: "2", label: "Tuesday" },
            { value: "3", label: "Wednesday" },
            { value: "4", label: "Thursday" },
            { value: "5", label: "Friday" },
            { value: "6", label: "Saturday" },
          ]),
          field("start", "Start time", "time"),
          field("end", "End time", "time"),
          field("effective_from", "Effective from", "date"),
        ],
      },
      {
        action: "schedule.assign",
        title: "Assign a schedule",
        access: "hr",
        fields: [
          select("employee_id", "Employee", "employees"),
          select("schedule_id", "Schedule", "work_schedules"),
          field("effective_from", "Effective from", "date"),
          field("effective_to", "Effective to", "date", true),
        ],
      },
    ],
  },
  benefits: {
    title: "Benefits",
    tables: [
      table(
        "benefit_plans",
        "Plans",
        "id,name,category,provider_name,summary,is_active",
      ),
      table(
        "employee_benefit_enrollments",
        "Coverage",
        "id,employee_id,benefit_plan_id,coverage_tier,status,starts_on,ends_on",
      ),
      table(
        "benefit_change_requests",
        "Change requests",
        "id,employee_id,benefit_plan_id,enrollment_id,requested_tier,reason,status",
      ),
      table(
        "benefit_change_reviews",
        "Decision history",
        "request_id,reviewer_id,decision,reason,reviewed_at",
      ),
    ],
    forms: [
      {
        action: "benefit.request",
        title: "Request coverage",
        fields: [
          select("plan_id", "Plan", "benefit_plans"),
          select(
            "enrollment_id",
            "Existing enrollment (if changing)",
            "employee_benefit_enrollments",
            true,
          ),
          field("tier", "Requested coverage tier"),
          field("reason", "Reason", "textarea"),
        ],
      },
      {
        action: "benefit.review",
        title: "Review coverage change",
        access: "hr",
        fields: reviewFields("benefit_change_requests"),
      },
      {
        action: "benefit.plan",
        title: "Add benefit plan",
        access: "hr",
        fields: [
          field("name", "Name"),
          field("category", "Category"),
          field("provider", "Provider"),
          field("summary", "Summary", "textarea"),
        ],
      },
    ],
  },
  onboarding: {
    title: "Onboarding",
    tables: [
      table(
        "employee_onboarding_tasks",
        "Assigned tasks",
        "id,employee_id,title,instructions,owner_role,due_on,status,completed_at,learning_lesson_id",
      ),
      table(
        "onboarding_templates",
        "Templates",
        "id,name,employment_type,is_active",
        "hr",
      ),
      table(
        "onboarding_template_tasks",
        "Template tasks",
        "id,template_id,title,instructions,owner_role,days_from_start,sort_order",
        "hr",
      ),
    ],
    forms: [
      {
        action: "task.complete",
        title: "Complete assigned task",
        fields: [select("target", "Task", "employee_onboarding_tasks")],
      },
      {
        action: "task.assign",
        title: "Assign employee task",
        access: "hr",
        fields: [
          select("employee_id", "Employee", "employees"),
          field("title", "Title"),
          field("instructions", "Instructions", "textarea"),
          choice("owner_role", "Task owner", ["employee", "manager", "hr"]),
          field("due_on", "Due date", "date"),
          select(
            "lesson_id",
            "Linked Academy lesson (employee-owned tasks only)",
            "learning_lessons",
            true,
          ),
        ],
      },
      {
        action: "template.create",
        title: "Create template",
        access: "hr",
        fields: [field("name", "Name")],
      },
      {
        action: "template.task",
        title: "Add template task",
        access: "hr",
        fields: [
          select("template_id", "Template", "onboarding_templates"),
          field("title", "Title"),
          field("instructions", "Instructions", "textarea"),
          choice("owner_role", "Owner", ["employee", "manager", "hr"]),
          field("days", "Days after start", "number"),
          select(
            "lesson_id",
            "Linked Academy lesson (employee-owned tasks only)",
            "learning_lessons",
            true,
          ),
        ],
      },
      {
        action: "template.assign",
        title: "Apply template to employee",
        access: "hr",
        fields: [
          select("template_id", "Template", "onboarding_templates"),
          select("employee_id", "Employee", "employees"),
          field("start", "Onboarding start date", "date"),
        ],
      },
    ],
  },
  documents: {
    title: "Employee documents",
    tables: [
      table(
        "employee_documents",
        "Private documents",
        "id,employee_id,document_type,file_name,file_size_bytes,visibility,created_at",
      ),
    ],
    forms: [
      {
        action: "document.upload",
        title: "Upload a document",
        fields: [
          field("document_type", "Document category"),
          field("file", "File (PDF, Word, JPG or PNG; maximum 10 MB)", "file"),
        ],
      },
      {
        action: "document.hr-upload",
        title: "Upload an employee document",
        access: "hr",
        fields: [
          select("employee_id", "Employee", "employees"),
          field("document_type", "Document category"),
          choice("visibility", "Visibility", ["employee_and_hr", "hr_only"]),
          field("file", "File (maximum 10 MB)", "file"),
        ],
      },
    ],
  },
  academy: {
    title: "Academy",
    tables: [
      table("learning_courses", "Courses", "id,title,description,is_published"),
      table(
        "learning_lessons",
        "Lessons",
        "id,course_id,title,content_markdown,media_url,sort_order,estimated_minutes",
      ),
      table(
        "learning_enrollments",
        "Enrollments",
        "id,course_id,employee_id,completed_at",
      ),
      table(
        "learning_lesson_progress",
        "Completed lessons",
        "enrollment_id,lesson_id,completed_at",
      ),
    ],
    forms: [
      {
        action: "course.enroll",
        title: "Enroll in a course",
        fields: [select("course_id", "Course", "learning_courses")],
      },
      {
        action: "lesson.complete",
        title: "Mark lesson complete",
        fields: [
          select("enrollment_id", "Your enrollment", "learning_enrollments"),
          select("lesson_id", "Lesson", "learning_lessons"),
        ],
      },
      {
        action: "course.create",
        title: "Publish course",
        access: "hr",
        fields: [
          field("title", "Title"),
          field("description", "Description", "textarea"),
        ],
      },
      {
        action: "lesson.create",
        title: "Add lesson or prerecorded training",
        access: "hr",
        fields: [
          select("course_id", "Course", "learning_courses"),
          field("title", "Title"),
          field("content", "Lesson text", "textarea"),
          field("media_url", "HTTPS training-video URL", "url", true),
          field("order", "Lesson order", "number"),
        ],
      },
    ],
  },
  "internal-jobs": {
    title: "Internal opportunities",
    tables: [
      table(
        "internal_job_postings",
        "Jobs",
        "id,title,description,department_id,location_id,employment_type,status,published_at,closes_at",
      ),
      table(
        "internal_job_applications",
        "Applications",
        "id,posting_id,employee_id,cover_note,status,applied_at",
      ),
    ],
    forms: [
      {
        action: "job.apply",
        title: "Apply for an internal role",
        fields: [
          select("posting_id", "Job", "internal_job_postings"),
          field("statement", "Application statement", "textarea"),
        ],
      },
      {
        action: "job.create",
        title: "Publish a job",
        access: "recruiter",
        fields: [
          field("title", "Title"),
          field("description", "Description", "textarea"),
          select("department_id", "Department", "departments", true),
          select("location_id", "Location", "work_locations", true),
          choice("employment_type", "Employment type", [
            "full_time",
            "part_time",
            "contractor",
            "temporary",
            "intern",
          ]),
          field("closes_at", "Closing date (UTC)", "datetime-local", true),
        ],
      },
      {
        action: "job.status",
        title: "Update job status",
        access: "recruiter",
        fields: [
          select("target", "Job", "internal_job_postings"),
          choice("status", "Status", ["published", "closed", "draft"]),
        ],
      },
      {
        action: "application.status",
        title: "Review an internal application",
        access: "recruiter",
        fields: [
          select("target", "Application", "internal_job_applications"),
          choice("status", "Status", [
            "reviewing",
            "interview",
            "offered",
            "declined",
          ]),
        ],
      },
    ],
  },
  recruiting: {
    title: "Recruiting",
    access: "recruiter",
    tables: [
      table(
        "recruiting_candidates",
        "Candidates",
        "id,first_name,last_name,email,phone,source",
      ),
      table(
        "recruiting_applications",
        "Pipeline",
        "id,candidate_id,posting_id,stage,applied_at",
      ),
      table(
        "recruiting_stage_events",
        "Stage history",
        "application_id,from_stage,to_stage,note,created_at",
      ),
      table(
        "recruiting_interviews",
        "Interviews",
        "id,application_id,starts_at,ends_at,format,interviewer_id,status",
      ),
      table(
        "recruiting_offers",
        "Offers",
        "id,application_id,status,proposed_start_date,accepted_at",
      ),
    ],
    forms: [
      {
        action: "candidate.create",
        title: "Add candidate",
        access: "recruiter",
        fields: [
          field("first_name", "First name"),
          field("last_name", "Last name"),
          field("email", "Email", "email"),
          field("phone", "Phone", "tel", true),
          field("source", "Source"),
        ],
      },
      {
        action: "candidate.apply",
        title: "Add candidate to job pipeline",
        access: "recruiter",
        fields: [
          select("candidate_id", "Candidate", "recruiting_candidates"),
          select("posting_id", "Job", "internal_job_postings"),
        ],
      },
      {
        action: "candidate.stage",
        title: "Move hiring stage",
        access: "recruiter",
        fields: [
          select("target", "Application", "recruiting_applications"),
          choice("stage", "Stage", [
            "applied",
            "screening",
            "interview",
            "offer",
            "hired",
            "rejected",
            "withdrawn",
          ]),
          field("note", "Stage note", "textarea"),
        ],
      },
      {
        action: "interview.create",
        title: "Schedule interview",
        access: "recruiter",
        fields: [
          select("application_id", "Application", "recruiting_applications"),
          field("start", "Start (UTC)", "datetime-local"),
          field("end", "End (UTC)", "datetime-local"),
          field("format", "Format / meeting location"),
          select("interviewer_id", "Interviewer", "employees", true),
        ],
      },
      {
        action: "offer.create",
        title: "Create offer record",
        access: "recruiter",
        fields: [
          select("application_id", "Application", "recruiting_applications"),
          field("start", "Proposed start date", "date"),
        ],
      },
      {
        action: "offer.status",
        title: "Record offer response",
        access: "recruiter",
        fields: [
          select("target", "Offer", "recruiting_offers"),
          choice("status", "Status", [
            "sent",
            "accepted",
            "declined",
            "withdrawn",
          ]),
        ],
      },
    ],
  },
  reports: {
    title: "HR reports",
    access: "hr",
    tables: [
      table(
        "employee_turnover_monthly",
        "Monthly turnover",
        "month,departures,starting_headcount,ending_headcount,average_headcount,turnover_rate,missing_start_dates",
      ),
      table(
        "employee_benefit_enrollments",
        "Benefit enrollment report",
        "employee_id,benefit_plan_id,coverage_tier,status,starts_on,ends_on",
      ),
      table(
        "time_off_requests",
        "Leave report",
        "employee_id,leave_type_id,starts_on,ends_on,requested_days,status",
      ),
    ],
    forms: [],
  },
  updates: {
    title: "Updates",
    tables: [
      table(
        "employee_notifications",
        "Your notifications",
        "id,title,message,category,read_at,created_at,resource_type,resource_id",
      ),
    ],
    forms: [
      {
        action: "notice.read",
        title: "Mark notification read",
        fields: [select("target", "Notification", "employee_notifications")],
      },
    ],
  },
  settings: {
    title: "Account settings",
    tables: [],
    forms: [
      {
        action: "profile.save",
        title: "Update your profile",
        fields: [
          field("preferred_name", "Preferred name", "text", true),
          field("phone", "Phone", "tel", true),
        ],
      },
      {
        action: "preferences.save",
        title: "Notification preference",
        fields: [choice("email_updates", "Email updates", ["true", "false"])],
      },
    ],
  },
};
export function isEmployeeOnly(roles: string[] | null) {
  return Boolean(
    roles?.includes("employee") &&
    !roles.some((role) =>
      ["manager", "hr", "recruiter", "admin"].includes(role),
    ),
  );
}

export function hasAccess(roles: string[], access?: string) {
  if (!access) return true;
  if (roles.includes("admin") || roles.includes("hr")) return true;
  if (access === "recruiter") return roles.includes("recruiter");
  if (access === "reviewer") return roles.includes("manager");
  return false;
}
