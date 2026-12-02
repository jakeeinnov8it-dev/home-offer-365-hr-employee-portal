"use server";

import { revalidatePath } from "next/cache";
import { getEmployeeAccess } from "@/features/access/employee-access";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { saveProfilePhoto } from "./profile-photo-actions";
import { finishEmployeeCreation } from "./employee-creation-workflow";
import { invitationFailure } from "./invitation-errors";
import { modules, hasAccess } from "./catalog";

export type ActionResult = {
  ok: boolean;
  message: string;
  employeeId?: string;
  warning?: boolean;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function failure(error: { code?: string; message: string } | null) {
  if (!error) return;
  if (error.code === "P0001") throw new Error(error.message);
  if (error.code === "23505")
    throw new Error(
      "This record already exists. Refresh and check before submitting again.",
    );
  throw new Error(
    "The change could not be saved. Check the selected records, permissions and required fields. Confirm the latest database migration has been applied.",
  );
}

export async function mutate(
  _previous: ActionResult,
  form: FormData,
): Promise<ActionResult> {
  const access = await getEmployeeAccess();
  if (access.status !== "ready")
    return { ok: false, message: "Active employee access is required." };
  const action = String(form.get("_action") ?? "");
  const spec = Object.values(modules)
    .flatMap((m) => m.forms)
    .find((f) => f.action === action);
  if (!spec || !hasAccess(access.roles, spec.access))
    return {
      ok: false,
      message: "You do not have permission for this action.",
    };
  const db = await createClient();
  const org = access.employee.organization_id as string;
  const actor = access.employee.id as string;
  const v: Record<string, string> = {};
  try {
    for (const field of spec.fields) {
      if (field.type === "roles" || field.type === "file") continue;
      const value = String(form.get(field.name) ?? "").trim();
      if ((!value && !field.optional) || value.length > 4000)
        throw new Error(`Check ${field.label}.`);
      if (value && field.source && !uuid.test(value))
        throw new Error(`Choose a valid ${field.label}.`);
      if (value && field.options && !field.options.includes(value))
        throw new Error(`Choose a valid ${field.label}.`);
      if (
        value &&
        field.type === "email" &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
      )
        throw new Error("Enter a valid email.");
      if (value && field.type === "number" && !Number.isFinite(Number(value)))
        throw new Error(`Enter a valid ${field.label}.`);
      if (
        value &&
        field.type === "date" &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)))
      )
        throw new Error("Choose a valid date.");
      if (value && field.type === "url" && !value.startsWith("https://"))
        throw new Error("Use an HTTPS media URL.");
      v[field.name] = value;
    }
    const nullable = (key: string) => v[key] || null;
    const rpc = async (name: string, args: Record<string, unknown>) => {
      const result = await db.rpc(name, args);
      failure(result.error);
      return result.data;
    };
    const insert = async (
      table: string,
      values: Record<string, unknown> | Record<string, unknown>[],
    ) => {
      const { error } = await db.from(table).insert(values);
      failure(error);
    };
    const update = async (table: string, values: Record<string, unknown>) => {
      const { data, error } = await db
        .from(table)
        .update(values)
        .eq("id", v.target)
        .eq("organization_id", org)
        .select("id");
      failure(error);
      if (!data?.length)
        throw new Error("The record is unavailable or you do not have access.");
    };
    const utc = (key: string) => {
      const value = new Date(`${v[key]}Z`);
      if (Number.isNaN(value.getTime()))
        throw new Error("Choose valid UTC dates and times.");
      return value.toISOString();
    };
    const roles = () => {
      const result = Array.from(
        new Set(["employee", ...form.getAll("roles").map(String)]),
      );
      if (
        !result.every((r) =>
          ["employee", "manager", "hr", "recruiter"].includes(r),
        )
      )
        throw new Error("Invalid role assignment.");
      return result;
    };
    const invite = async (target: string) => {
      const admin = createAdminClient();
      const { data: person, error } = await db
        .from("employees")
        .select("id,work_email,auth_user_id,employment_status")
        .eq("id", target)
        .eq("organization_id", org)
        .single();
      failure(error);
      if (
        !person ||
        person.employment_status !== "invited" ||
        person.auth_user_id
      )
        throw new Error(
          "Use an unlinked employee with invited status. Linked accounts can use password recovery.",
        );
      const site = process.env.APP_URL;
      if (!site || !/^https?:\/\//.test(site))
        throw new Error(
          "Configure APP_URL on the server before sending invitations.",
        );
      const { data, error: inviteError } =
        await admin.auth.admin.inviteUserByEmail(person.work_email, {
          redirectTo: `${site}/account/password`,
        });
      if (inviteError || !data?.user)
        throw new Error(invitationFailure(inviteError));
      // Service role only links the already-authorized organization/employee.
      const linked = await admin
        .from("employees")
        .update({ auth_user_id: data.user.id })
        .eq("id", target)
        .eq("organization_id", org)
        .eq("employment_status", "invited")
        .is("auth_user_id", null)
        .select("id");
      if (linked.error || !linked.data?.length)
        throw new Error(
          "Email was sent but account linking failed. Ask the system operator to link the Auth user to this employee before acceptance.",
        );
    };
    switch (action) {
      case "employee.create": {
        createAdminClient();
        if (!process.env.APP_URL)
          throw new Error("Configure APP_URL before creating invitations.");
        const target = await rpc("provision_employee", {
          given_name: v.first_name,
          family_name: v.last_name,
          email_address: v.email,
          number_value: v.employee_number,
          title_value: v.job_title,
          start_value: v.start_date,
          assigned_roles: roles(),
          manager_value: nullable("manager_id"),
          department_value: nullable("department_id"),
          location_value: nullable("location_id"),
        });
        const selectedPhoto = form.get("creation_photo");
        const result = await finishEmployeeCreation({
          employeeId: target,
          photo:
            selectedPhoto instanceof File &&
            (selectedPhoto.name || selectedPhoto.size)
              ? selectedPhoto
              : null,
          savePhoto: (upload) =>
            saveProfilePhoto({ ok: false, message: "" }, upload),
          sendInvitation: invite,
        });
        revalidatePath("/portal", "layout");
        return result;
      }
      case "employee.invite":
        await invite(v.target);
        break;
      case "employee.manage": {
        const expectedVersion = String(form.get("expected_updated_at") ?? "");
        let expectedRoles: unknown;
        try {
          expectedRoles = JSON.parse(String(form.get("expected_roles") ?? ""));
        } catch {
          throw new Error("Reload the employee editor before saving.");
        }
        if (
          form.get("confirm_changes") !== "yes" ||
          !expectedVersion ||
          !Array.isArray(expectedRoles) ||
          !expectedRoles.every((role) => typeof role === "string")
        )
          throw new Error(
            "Open the employee editor and review your changes before saving.",
          );
        await rpc("manage_employee_if_current", {
          target_id: v.target,
          expected_updated_at: expectedVersion,
          expected_roles: expectedRoles,
          title_value: v.job_title,
          start_value: v.start_date,
          manager_value: nullable("manager_id"),
          department_value: nullable("department_id"),
          location_value: nullable("location_id"),
          status_value: v.status,
          assigned_roles: roles(),
        });
        break;
      }
      case "department.create":
        await insert("departments", { organization_id: org, name: v.name });
        break;
      case "location.create": {
        try {
          new Intl.DateTimeFormat("en", { timeZone: v.timezone });
        } catch {
          throw new Error("Enter a valid IANA time zone.");
        }
        await insert("work_locations", {
          organization_id: org,
          name: v.name,
          timezone: v.timezone,
        });
        break;
      }
      case "leave.request":
        await rpc("submit_time_off", {
          type_id: v.type_id,
          first_day: v.start,
          last_day: v.end,
          note_value: nullable("note"),
        });
        break;
      case "leave.withdraw":
        await rpc("withdraw_time_off_request", { target_id: v.target });
        break;
      case "leave.review":
        await rpc("decide_time_off_request", {
          target_id: v.target,
          decision: v.decision,
          reason: nullable("reason"),
        });
        break;
      case "leave.type":
        await insert("leave_types", {
          organization_id: org,
          name: v.name,
          description: nullable("description"),
        });
        break;
      case "leave.grant": {
        if (!Number(v.days)) throw new Error("Enter a nonzero number of days.");
        const { error } = await db.rpc("adjust_leave_balance", {
          target_employee: v.employee_id,
          type_id: v.type_id,
          days_value: Number(v.days),
          reason_value: v.note,
        });
        failure(error);
        break;
      }
      case "attendance.punch":
        await rpc("record_attendance_event", { event_name: v.event });
        break;
      case "attendance.correction": {
        const start = utc("start"),
          end = utc("end");
        if (
          end <= start ||
          Number(v.break_minutes) < 0 ||
          !Number.isInteger(Number(v.break_minutes)) ||
          Number(v.break_minutes) >=
            (Date.parse(end) - Date.parse(start)) / 60000
        )
          throw new Error("Check shift times and break duration.");
        await insert("attendance_correction_requests", {
          organization_id: org,
          employee_id: actor,
          work_date: v.date,
          proposed_clock_in: start,
          proposed_clock_out: end,
          break_minutes: Number(v.break_minutes),
          employee_reason: v.reason,
        });
        break;
      }
      case "attendance.review":
        await rpc("review_attendance_correction", {
          target_id: v.target,
          decision: v.decision,
          reason: nullable("reason"),
        });
        break;
      case "schedule.create": {
        try {
          new Intl.DateTimeFormat("en", { timeZone: v.timezone });
        } catch {
          throw new Error("Enter a valid IANA time zone.");
        }
        await insert("work_schedules", {
          organization_id: org,
          name: v.name,
          timezone: v.timezone,
          weekday: Number(v.weekday),
          starts_at: v.start,
          ends_at: v.end,
          effective_from: v.effective_from,
        });
        break;
      }
      case "schedule.assign":
        await insert("employee_schedule_assignments", {
          organization_id: org,
          employee_id: v.employee_id,
          schedule_id: v.schedule_id,
          effective_from: v.effective_from,
          effective_to: nullable("effective_to"),
          assigned_by: actor,
        });
        break;
      case "benefit.request":
        await insert("benefit_change_requests", {
          organization_id: org,
          employee_id: actor,
          benefit_plan_id: v.plan_id,
          enrollment_id: nullable("enrollment_id"),
          requested_tier: v.tier,
          reason: v.reason,
        });
        break;
      case "benefit.review":
        await rpc("review_benefit_change", {
          target_id: v.target,
          decision: v.decision,
          reason: nullable("reason"),
        });
        break;
      case "benefit.plan":
        await insert("benefit_plans", {
          organization_id: org,
          name: v.name,
          category: v.category,
          provider_name: v.provider,
          summary: v.summary,
        });
        break;
      case "task.complete":
        await rpc("complete_onboarding_task", { target_id: v.target });
        break;
      case "task.assign":
        if (v.lesson_id && v.owner_role !== "employee")
          throw new Error(
            "Only employee-owned onboarding tasks can link to an Academy lesson.",
          );
        await insert("employee_onboarding_tasks", {
          organization_id: org,
          employee_id: v.employee_id,
          title: v.title,
          instructions: v.instructions,
          owner_role: v.owner_role,
          due_on: v.due_on,
          assigned_by: actor,
          learning_lesson_id: nullable("lesson_id"),
        });
        break;
      case "template.create":
        await insert("onboarding_templates", {
          organization_id: org,
          name: v.name,
          created_by: actor,
        });
        break;
      case "template.task":
        if (v.lesson_id && v.owner_role !== "employee")
          throw new Error(
            "Only employee-owned onboarding tasks can link to an Academy lesson.",
          );
        await insert("onboarding_template_tasks", {
          organization_id: org,
          template_id: v.template_id,
          title: v.title,
          instructions: v.instructions,
          owner_role: v.owner_role,
          days_from_start: Number(v.days),
          learning_lesson_id: nullable("lesson_id"),
        });
        break;
      case "template.assign":
        await rpc("assign_onboarding_template", {
          template_value: v.template_id,
          employee_value: v.employee_id,
          start_value: v.start,
        });
        break;
      case "course.create":
        await insert("learning_courses", {
          organization_id: org,
          title: v.title,
          description: v.description,
          is_published: true,
          created_by: actor,
        });
        break;
      case "lesson.create":
        await insert("learning_lessons", {
          organization_id: org,
          course_id: v.course_id,
          title: v.title,
          content_markdown: v.content,
          media_url: nullable("media_url"),
          sort_order: Number(v.order),
        });
        break;
      case "course.enroll":
        await rpc("enroll_in_course", { course: v.course_id });
        break;
      case "lesson.complete":
        await rpc("complete_learning_lesson", {
          target_enrollment_id: v.enrollment_id,
          target_lesson_id: v.lesson_id,
        });
        break;
      case "job.create":
        await insert("internal_job_postings", {
          organization_id: org,
          title: v.title,
          description: v.description,
          department_id: nullable("department_id"),
          location_id: nullable("location_id"),
          employment_type: v.employment_type,
          status: "published",
          posted_by: actor,
          published_at: new Date().toISOString(),
          closes_at: v.closes_at ? utc("closes_at") : null,
        });
        break;
      case "job.status":
        await update("internal_job_postings", { status: v.status });
        break;
      case "job.apply":
        await rpc("apply_internal_job", {
          posting: v.posting_id,
          statement: v.statement,
        });
        break;
      case "application.status":
        await rpc("set_internal_application_status", {
          target: v.target,
          new_status: v.status,
        });
        break;
      case "candidate.create":
        await insert("recruiting_candidates", {
          organization_id: org,
          first_name: v.first_name,
          last_name: v.last_name,
          email: v.email,
          phone: nullable("phone"),
          source: v.source,
          created_by: actor,
        });
        break;
      case "candidate.apply":
        await insert("recruiting_applications", {
          organization_id: org,
          candidate_id: v.candidate_id,
          posting_id: v.posting_id,
        });
        break;
      case "candidate.stage":
        await rpc("update_recruiting_stage", {
          target_id: v.target,
          new_stage: v.stage,
          stage_note: v.note,
        });
        break;
      case "interview.create": {
        const start = utc("start"),
          end = utc("end");
        if (end <= start) throw new Error("Interview end must be after start.");
        await insert("recruiting_interviews", {
          organization_id: org,
          application_id: v.application_id,
          starts_at: start,
          ends_at: end,
          format: v.format,
          interviewer_id: nullable("interviewer_id"),
        });
        break;
      }
      case "offer.create":
        await insert("recruiting_offers", {
          organization_id: org,
          application_id: v.application_id,
          proposed_start_date: v.start,
          created_by: actor,
        });
        break;
      case "offer.status":
        await update("recruiting_offers", {
          status: v.status,
          accepted_at:
            v.status === "accepted" ? new Date().toISOString() : null,
        });
        break;
      case "notice.read":
        await rpc("mark_notification_read", { target_id: v.target });
        break;
      case "profile.save":
        await rpc("update_my_profile", {
          new_preferred_name: v.preferred_name,
          new_phone: v.phone,
        });
        break;
      case "preferences.save": {
        const { error } = await db.from("employee_preferences").upsert({
          employee_id: actor,
          email_updates: v.email_updates === "true",
        });
        failure(error);
        break;
      }
      case "document.hr-upload":
      case "document.upload": {
        const file = form.get("file");
        const allowed = [
          "application/pdf",
          "image/jpeg",
          "image/png",
          "application/msword",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ];
        if (
          !(file instanceof File) ||
          file.size === 0 ||
          file.size > 10485760 ||
          !allowed.includes(file.type)
        )
          throw new Error("Choose an allowed document up to 10 MB.");
        const name = file.name.replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 180);
        const employee =
          action === "document.hr-upload" ? v.employee_id : actor;
        const path = `${org}/${employee}/${crypto.randomUUID()}/${name}`;
        const { data: metadata, error } = await db
          .from("employee_documents")
          .insert({
            organization_id: org,
            employee_id: employee,
            document_type: v.document_type,
            file_name: name,
            storage_key: path,
            content_type: file.type,
            file_size_bytes: file.size,
            uploaded_by: actor,
            visibility:
              action === "document.hr-upload"
                ? v.visibility
                : "employee_and_hr",
          })
          .select("id")
          .single();
        failure(error);
        const uploaded = await db.storage
          .from("employee-documents")
          .upload(path, file, { contentType: file.type, upsert: false });
        if (uploaded.error) {
          await db.rpc("discard_failed_document", { target: metadata!.id });
          throw new Error("File upload failed. Please retry.");
        }
        break;
      }
      default:
        throw new Error("Unsupported action.");
    }
    revalidatePath("/portal", "layout");
    return {
      ok: true,
      message:
        action.startsWith("employee.") && action !== "employee.manage"
          ? "Employee invitation sent. They can use the email link to choose their password."
          : "Saved successfully.",
    };
  } catch (error) {
    revalidatePath("/portal", "layout");
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Unable to save this change. Please try again.",
    };
  }
}
