export type ModulePresentation = {
  title: string;
  description: string;
  primary: string;
  primaryLabel: string;
  primaryTable: string;
  collection: string;
  hint: string;
};
export const modulePresentations: Record<string, ModulePresentation> = {
  "time-off": {
    title: "Make room for time away",
    description: "Your leave balances, requests, and decisions in one place.",
    primary: "leave.request",
    primaryLabel: "Request time off",
    primaryTable: "time_off_requests",
    collection: "Requests & leave records",
    hint: "Choose a leave type and check your balance before requesting time away. Current day calculations use Monday–Friday.",
  },
  benefits: {
    title: "Benefits that support you",
    description:
      "Explore your plans, check your coverage, and follow your requests.",
    primary: "benefit.request",
    primaryLabel: "Request coverage",
    primaryTable: "benefit_plans",
    collection: "Plans & coverage",
    hint: "Plan details come from your company. Submit a coverage request and HR will review it before your enrollment changes.",
  },
  onboarding: {
    title: "A great start, one step at a time",
    description: "Know what comes next, who owns it, and when it is due.",
    primary: "task.complete",
    primaryLabel: "Update a task",
    primaryTable: "employee_onboarding_tasks",
    collection: "Onboarding checklist",
    hint: "Your progress includes completed and waived tasks. Tasks owned by your manager or HR are handled by the assigned role.",
  },
  documents: {
    title: "Your documents, organized",
    description: "Keep employment files and important records close at hand.",
    primary: "document.upload",
    primaryLabel: "Upload document",
    primaryTable: "employee_documents",
    collection: "Document library",
    hint: "Upload PDF, Word, JPG or PNG files up to 10 MB. Access follows the visibility assigned to each document.",
  },
  academy: {
    title: "Keep growing with Academy",
    description:
      "Practical learning, clear lessons, and progress you can follow.",
    primary: "course.enroll",
    primaryLabel: "Enroll in a course",
    primaryTable: "learning_courses",
    collection: "Course catalog",
    hint: "Open a course to browse its lessons. Enroll before recording completion; approved course content comes from your company.",
  },
  "internal-jobs": {
    title: "Your next chapter could be here",
    description:
      "Explore opportunities and take the next step within your company.",
    primary: "job.apply",
    primaryLabel: "Apply for a role",
    primaryTable: "internal_job_postings",
    collection: "Internal opportunities",
    hint: "Review the job details and closing date before applying. Track submitted applications in the records below.",
  },
  invitations: {
    title: "Help your team get started",
    description:
      "Create employee access, manage assignments, and keep accounts organized.",
    primary: "employee.create",
    primaryLabel: "Invite employee",
    primaryTable: "employees",
    collection: "Employee accounts",
    hint: "Check for an existing account before inviting. Employee access is included; assign additional roles only when needed. Review all roles when editing an account.",
  },
  recruiting: {
    title: "Find your next great teammate",
    description:
      "Keep candidates, interviews, and hiring decisions moving forward.",
    primary: "candidate.create",
    primaryLabel: "Add candidate",
    primaryTable: "recruiting_applications",
    collection: "Hiring pipeline",
    hint: "The board shows applications on this results page. Stage changes are recorded through the review form; accepted offers are handed to HR for account creation.",
  },
  reports: {
    title: "Turn people data into clarity",
    description:
      "Explore workforce movement, benefits enrollment, and leave activity.",
    primary: "",
    primaryLabel: "",
    primaryTable: "employee_turnover_monthly",
    collection: "People reports",
    hint: "Report records follow your access and current search. Monthly turnover uses departures divided by average beginning and ending headcount; missing start dates are disclosed. CSV export is separate from the current table filters.",
  },
};
export function actionAnchor(action: string) {
  return `action-${action.replaceAll(".", "-")}`;
}
export function orderedTables<T extends { key: string }>(
  tables: T[],
  primary?: string,
) {
  return [...tables].sort(
    (a, b) => Number(b.key === primary) - Number(a.key === primary),
  );
}
