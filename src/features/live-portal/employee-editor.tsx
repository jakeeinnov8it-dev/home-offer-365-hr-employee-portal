"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { mutate } from "./actions";
import type { EmployeeEditorData, EditChoice } from "./employee-editor-data";
import { ProfilePhotoForm } from "./profile-photo-form";

export function EmployeeEditor({
  data,
  actor,
}: {
  data: EmployeeEditorData;
  actor: string;
}) {
  const [original] = useState(data);
  const employee = original.employee;
  const [draft, setDraft] = useState(() => ({
    job_title: employee?.job_title ?? "",
    start_date: employee?.start_date ?? "",
    department_id: employee?.department_id ?? "",
    location_id: employee?.location_id ?? "",
    manager_id: employee?.manager_id ?? "",
    status: employee?.employment_status ?? "",
    roles: original.roles.filter((role) => role !== "employee").sort(),
  }));
  const [reviewing, setReviewing] = useState(false);
  const [state, action, pending] = useActionState(mutate, {
    ok: false,
    message: "",
  });
  if (original.error || !employee)
    return (
      <section id="employee-editor" className="panel employee-editor">
        <h2>Employee editor unavailable</h2>
        <p role="alert">
          The employee or current assignments could not load. Refresh before
          making changes.
        </p>
        <Link href="/portal/invitations">Back to employee access</Link>
      </section>
    );
  if (employee.id === actor || original.roles.includes("admin"))
    return (
      <section id="employee-editor" className="panel employee-editor">
        <h2>Access is managed separately</h2>
        <p>
          {employee.id === actor
            ? "Ask another HR administrator to change your employment or access details."
            : "Reserved system administrator accounts require operator-managed changes."}
        </p>
        <Link href="/portal/invitations">Back to employee access</Link>
      </section>
    );
  if (state.ok)
    return (
      <section id="employee-editor" className="panel employee-editor">
        <h2>Employee updated</h2>
        <p role="status">
          Changes for {employee.first_name} {employee.last_name} were saved.
          Unchanged assignments were preserved.
        </p>
        <Link href="/portal/invitations" className="action secondary">
          Back to employee access
        </Link>
      </section>
    );
  const label = (choices: EditChoice[], value: string | null) =>
    choices.find((choice) => choice.id === value)?.label || "None";
  const changes = [
    ["Job title", employee.job_title, draft.job_title],
    [
      "Employment start date",
      employee.start_date || "Not set",
      draft.start_date,
    ],
    [
      "Department",
      label(original.departments, employee.department_id),
      label(original.departments, draft.department_id),
    ],
    [
      "Location",
      label(original.locations, employee.location_id),
      label(original.locations, draft.location_id),
    ],
    [
      "Manager",
      label(original.managers, employee.manager_id),
      label(original.managers, draft.manager_id),
    ],
    ["Employment status", employee.employment_status, draft.status],
    [
      "Additional roles",
      original.roles
        .filter((role) => role !== "employee")
        .sort()
        .join(", ") || "None",
      draft.roles.join(", ") || "None",
    ],
  ].filter(([, before, after]) => before !== after);
  const update = (key: string, value: string) => {
    setDraft({ ...draft, [key]: value });
    setReviewing(false);
  };
  const picker = (
    name: "department_id" | "location_id" | "manager_id",
    title: string,
    choices: EditChoice[],
  ) => (
    <label className="field">
      <span>{title}</span>
      <select
        name={name}
        value={draft[name]}
        onChange={(event) => update(name, event.target.value)}
        disabled={pending}
      >
        <option value="">None</option>
        {choices.map((choice) => (
          <option key={choice.id} value={choice.id}>
            {choice.label}
          </option>
        ))}
      </select>
      {name === "manager_id" && (
        <small>
          Only active or on-leave accounts with Manager access can be newly
          assigned. An existing assignment is preserved until you change it.
        </small>
      )}
    </label>
  );
  return (
    <section
      id="employee-editor"
      className="panel employee-editor"
      aria-labelledby="employee-editor-title"
    >
      <div className="employee-editor-heading">
        <div>
          <p className="eyebrow">Employee access</p>
          <h2 id="employee-editor-title">
            Edit {employee.first_name} {employee.last_name}
          </h2>
          <p>{employee.work_email}</p>
        </div>
        <Link href="/portal/invitations" className="text-button">
          Close editor
        </Link>
      </div>
      <p>
        Current assignments and roles are already selected. Review your changes
        before saving.
      </p>
      {original.limited && (
        <p className="helper">
          Pickers show up to 1,000 choices plus current assignments. Existing
          selections are preserved.
        </p>
      )}
      <details className="employee-photo-panel">
        <summary>Manage profile photo</summary>
        <p className="helper">
          Photo changes are saved separately. Save other edits first, then
          reload the employee editor after changing a photo.
        </p>
        {data.photoAvailable !== false ? (
          <ProfilePhotoForm
            employeeId={employee.id}
            photoKey={data.employee?.profile_photo_key}
            name={`${employee.first_name} ${employee.last_name}`}
          />
        ) : (
          <p className="feedback" role="status">
            Profile photos are unavailable. Apply migration 006 if needed, then
            refresh. You can still manage this employee’s account below.
          </p>
        )}
      </details>
      <form
        action={action}
        className="auth-fields"
        aria-busy={pending}
        onSubmit={(event) => {
          if (!reviewing) {
            event.preventDefault();
            if (changes.length && draft.job_title.trim() && draft.start_date)
              setReviewing(true);
          }
        }}
      >
        <input type="hidden" name="_action" value="employee.manage" />
        <input type="hidden" name="target" value={employee.id} />
        <input
          type="hidden"
          name="expected_updated_at"
          value={employee.updated_at}
        />
        <input
          type="hidden"
          name="expected_roles"
          value={JSON.stringify(original.roles)}
        />
        <div className="two-grid">
          <label className="field">
            <span>Job title</span>
            <input
              name="job_title"
              required
              maxLength={120}
              value={draft.job_title}
              onChange={(event) => update("job_title", event.target.value)}
              disabled={pending}
            />
          </label>
          <label className="field">
            <span>Employment start date</span>
            <input
              type="date"
              name="start_date"
              required
              value={draft.start_date}
              onChange={(event) => update("start_date", event.target.value)}
              disabled={pending}
            />
            <small>Used for onboarding dates and employee reporting.</small>
          </label>
          {picker("department_id", "Department", original.departments)}
          {picker("location_id", "Work location", original.locations)}
          {picker("manager_id", "Manager", original.managers)}
          <label className="field">
            <span>Employment status</span>
            <select
              name="status"
              value={draft.status}
              onChange={(event) => update("status", event.target.value)}
              disabled={pending}
            >
              {["active", "leave", "terminated", "invited"].map((status) => (
                <option key={status} value={status}>
                  {status === "leave"
                    ? "On leave"
                    : status.charAt(0).toUpperCase() + status.slice(1)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <fieldset className="field">
          <legend>Additional roles</legend>
          <div className="role-options">
            {["manager", "hr", "recruiter"].map((role) => (
              <label key={role}>
                <input
                  type="checkbox"
                  name="roles"
                  value={role}
                  checked={draft.roles.includes(role)}
                  disabled={pending}
                  onChange={(event) => {
                    setDraft({
                      ...draft,
                      roles: (event.target.checked
                        ? [...draft.roles, role]
                        : draft.roles.filter((item) => item !== role)
                      ).sort(),
                    });
                    setReviewing(false);
                  }}
                />
                {role === "hr"
                  ? "HR"
                  : role.charAt(0).toUpperCase() + role.slice(1)}
              </label>
            ))}
          </div>
          <small>
            Employee access is always included. Unchecking a role removes that
            capability.
          </small>
        </fieldset>
        {state.message && (
          <p className="feedback error" role="alert">
            {state.message}
          </p>
        )}
        {reviewing && (
          <div className="employee-change-review">
            <h3>
              Review {changes.length}{" "}
              {changes.length === 1 ? "change" : "changes"}
            </h3>
            <dl>
              {changes.map(([title, before, after]) => (
                <div key={title}>
                  <dt>{title}</dt>
                  <dd>
                    <span>{before}</span>
                    <strong>→ {after}</strong>
                  </dd>
                </div>
              ))}
            </dl>
            {draft.status === "terminated" && (
              <p>
                Terminating this employee removes portal access and records an
                employment end date.
              </p>
            )}
            <label className="review-confirm">
              <input
                type="checkbox"
                name="confirm_changes"
                value="yes"
                required
                disabled={pending}
              />
              I reviewed these role, assignment and status changes.
            </label>
          </div>
        )}
        <div className="employee-editor-buttons">
          {!reviewing ? (
            <button
              type="button"
              className="action"
              disabled={
                pending ||
                !changes.length ||
                !draft.job_title.trim() ||
                !draft.start_date ||
                Boolean(state.message)
              }
              onClick={() => setReviewing(true)}
            >
              Review changes
            </button>
          ) : (
            <button
              type="submit"
              className="action"
              disabled={
                pending ||
                !changes.length ||
                !draft.start_date ||
                Boolean(state.message)
              }
            >
              {pending ? "Saving…" : "Confirm and save changes"}
            </button>
          )}
          {state.message && (
            <button
              type="button"
              className="action secondary"
              onClick={() => window.location.reload()}
            >
              Reload latest record
            </button>
          )}
          <Link href="/portal/invitations" className="text-button">
            Cancel
          </Link>
        </div>
      </form>
    </section>
  );
}
