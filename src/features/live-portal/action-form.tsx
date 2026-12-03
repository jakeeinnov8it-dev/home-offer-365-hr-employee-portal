"use client";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { mutate, type ActionResult } from "./actions";
import type { FormSpec } from "./catalog";
import {
  EmployeeCreationPhotoField,
  type PhotoSelection,
} from "./employee-creation-photo-field";
import { DocumentUploadField } from "./document-upload-field";

export type Options = Record<string, { id: string; label: string }[]>;
export function ActionForm({
  spec,
  options,
  defaults = {},
  initiallyOpen = false,
  featured = false,
  embedded = false,
}: {
  spec: FormSpec;
  options: Options;
  defaults?: Record<string, string>;
  initiallyOpen?: boolean;
  featured?: boolean;
  embedded?: boolean;
}) {
  const isUpload =
    spec.action === "document.upload" || spec.action === "document.hr-upload";
  const isRequiredSourceUnavailable = (source?: string, optional?: boolean) =>
    Boolean(source && !optional && (options[source]?.length ?? 0) === 0);
  const unavailableRequiredChoices = spec.fields.filter((field) =>
    isRequiredSourceUnavailable(field.source, field.optional),
  );
  const hasUnavailableRequiredChoices = unavailableRequiredChoices.length > 0;
  const [selectedPhoto, setSelectedPhoto] = useState<PhotoSelection>(null);
  useEffect(
    () => () => {
      if (selectedPhoto) URL.revokeObjectURL(selectedPhoto.preview);
    },
    [selectedPhoto],
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [state, action, pending] = useActionState(
    async (previous: ActionResult & { fileName: string }, form: FormData) => {
      const file = form.get("file");
      const result = await mutate(previous, form);
      return {
        ...result,
        fileName: isUpload && file instanceof File ? file.name : "",
      };
    },
    {
      ok: false,
      message: "",
      fileName: "",
    },
  );
  const id = `action-${spec.action.replaceAll(".", "-")}`;
  const form = (
    <form
      action={action}
      className="auth-fields"
      onReset={() => {
        setSelectedFile(null);
        setSelectedPhoto(null);
      }}
      aria-busy={pending}
    >
      <input type="hidden" name="_action" value={spec.action} />
      {spec.action === "benefit.review" && (
        <p className="helper">
          Only pending requests from other employees appear here. Check Change
          requests for the full list.
        </p>
      )}
      {spec.fields.map((field) =>
        spec.action === "employee.create" && field.name === "creation_photo" ? (
          <EmployeeCreationPhotoField
            key={field.name}
            selection={selectedPhoto}
            pending={pending}
            onSelect={setSelectedPhoto}
          />
        ) : field.type === "file" ? (
          <DocumentUploadField
            key={field.name}
            id={`${spec.action.replaceAll(".", "-")}-${field.name}`}
            name={field.name}
            label={field.label}
            required={!field.optional}
            pending={pending}
            file={selectedFile}
            onSelect={setSelectedFile}
          />
        ) : field.type === "roles" ? (
          <fieldset className="field" key={field.name}>
            <legend>{field.label}</legend>
            <div className="role-options">
              {["manager", "hr", "recruiter"].map((role) => (
                <label key={role}>
                  <input
                    type="checkbox"
                    name="roles"
                    value={role}
                    disabled={pending}
                  />{" "}
                  {role === "hr" ? "HR" : role}
                </label>
              ))}
              <small>Employee access is included.</small>
            </div>
          </fieldset>
        ) : (
          <label className="field" key={field.name}>
            <span>{field.label}</span>
            {field.source || field.options ? (
              <select
                name={field.name}
                required={!field.optional}
                disabled={
                  pending ||
                  isRequiredSourceUnavailable(field.source, field.optional)
                }
                defaultValue={defaults[field.name] ?? ""}
              >
                <option value="">{field.optional ? "None" : "Choose…"}</option>
                {field.options?.map((o) => {
                  const [value, label] = o.includes("|")
                    ? o.split("|", 2)
                    : [o, o.replaceAll("_", " ")];
                  return (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  );
                })}
                {field.source &&
                  options[field.source]?.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
              </select>
            ) : field.type === "textarea" ? (
              <textarea
                name={field.name}
                required={!field.optional}
                rows={3}
                maxLength={4000}
                disabled={pending}
                defaultValue={defaults[field.name] ?? ""}
              />
            ) : (
              <input
                name={field.name}
                type={field.type || "text"}
                required={!field.optional}
                step={field.type === "number" ? "0.01" : undefined}
                disabled={pending}
                defaultValue={
                  field.type === "file"
                    ? undefined
                    : (defaults[field.name] ?? "")
                }
                accept={
                  field.type === "file"
                    ? ".pdf,.doc,.docx,.jpg,.jpeg,.png"
                    : undefined
                }
              />
            )}
            {field.name === "manager_id" && (
              <small>
                Select their supervisor. Only active or on-leave accounts with
                Manager access are listed. Leave None if not assigned.
              </small>
            )}
          </label>
        ),
      )}
      {state.message && !(isUpload && selectedFile) && (
        <p
          role={state.ok ? "status" : "alert"}
          className={`feedback ${state.warning ? "warning" : state.ok ? "" : "error"}`}
        >
          {state.fileName && (
            <strong className="upload-result-name">{state.fileName}</strong>
          )}
          {isUpload && state.ok
            ? "Document uploaded. You can find it in the document library."
            : state.message}
          {isUpload && !state.ok && " Choose the file again before retrying."}
        </p>
      )}
      {state.employeeId && (
        <Link
          className="text-button"
          href={`/portal/invitations?edit=${state.employeeId}#employee-editor`}
        >
          Edit created employee / manage photo
        </Link>
      )}
      {hasUnavailableRequiredChoices && (
        <p className="helper" role="status">
          {spec.action === "leave.request"
            ? "No active leave types are available. Contact HR to set up a leave type."
            : unavailableRequiredChoices.length === 1
              ? `No ${unavailableRequiredChoices[0].label.toLowerCase()} is available yet.`
              : "Required choices are not available yet."}{" "}
          {spec.action !== "leave.request" &&
            "Add or wait for the required record before submitting this action."}
        </p>
      )}
      <button
        className="action"
        type="submit"
        disabled={pending || hasUnavailableRequiredChoices}
      >
        {pending
          ? isUpload
            ? "Uploading…"
            : "Saving…"
          : isUpload
            ? "Upload document"
            : spec.title}
      </button>
    </form>
  );
  if (embedded)
    return (
      <div id={id} className="live-form">
        {form}
      </div>
    );
  return (
    <details
      id={id}
      className={`panel live-form ${featured ? "featured-form" : ""}`}
      open={initiallyOpen || undefined}
    >
      <summary>{spec.title}</summary>
      {form}
    </details>
  );
}
