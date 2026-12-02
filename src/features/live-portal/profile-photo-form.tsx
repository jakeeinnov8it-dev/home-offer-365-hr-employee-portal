"use client";
/* eslint-disable @next/next/no-img-element -- Authenticated photo routes and local blob previews must bypass the public image optimizer. */
import { useActionState, useEffect, useRef, useState } from "react";
import { saveProfilePhoto } from "./profile-photo-actions";
import { Camera } from "lucide-react";
import { EmployeeAvatar } from "./employee-avatar";

export function ProfilePhotoForm({
  employeeId,
  photoKey = null,
  name,
  anchorId,
}: {
  employeeId: string;
  photoKey?: string | null;
  name: string;
  anchorId?: string;
}) {
  const [state, action, pending] = useActionState(saveProfilePhoto, {
    ok: false,
    message: "",
  });
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const selectPhoto = (next: File | null) => {
    setFile(next);
    setPreview(next ? URL.createObjectURL(next) : null);
  };
  return (
    <section
      id={anchorId}
      tabIndex={anchorId ? -1 : undefined}
      className="profile-photo-control"
      aria-label={`Profile photo for ${name}`}
    >
      <div className="profile-photo-preview">
        <button
          type="button"
          className="profile-photo-picker"
          aria-label={`Choose profile photo for ${name}`}
          disabled={pending}
          onClick={() => input.current?.click()}
        >
          {preview ? (
            <img
              src={preview}
              alt="Selected profile photo preview"
              width={80}
              height={80}
            />
          ) : (
            <EmployeeAvatar
              id={employeeId}
              photoKey={photoKey}
              name={name}
              size={80}
            />
          )}
          <span className="profile-photo-camera" aria-hidden="true">
            <Camera size={16} />
          </span>
        </button>
      </div>
      <div className="profile-photo-fields">
        <h3>Profile photo</h3>
        <p>
          JPG, PNG or WebP, up to 2 MB. Your image is cropped to a square and is
          visible to people in your organization.
        </p>
        <form
          action={action}
          onReset={() => selectPhoto(null)}
          aria-busy={pending}
        >
          <input type="hidden" name="employee_id" value={employeeId} />
          <input type="hidden" name="expected_key" value={photoKey || ""} />
          <label className="field">
            <span>Choose a photo for {name}</span>
            <input
              ref={input}
              name="photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={pending}
              onChange={(event) => {
                const selected = event.target.files?.[0] ?? null;
                const invalid =
                  selected &&
                  (!["image/jpeg", "image/png", "image/webp"].includes(
                    selected.type,
                  ) ||
                    selected.size > 2097152 ||
                    !selected.size);
                event.target.setCustomValidity(
                  invalid
                    ? "Choose a JPG, PNG or WebP image between 1 byte and 2 MB."
                    : "",
                );
                if (invalid) {
                  selectPhoto(null);
                  event.target.reportValidity();
                } else selectPhoto(selected);
              }}
            />
          </label>
          {file && (
            <p className="profile-photo-filename" role="status">
              {file.name} · {Math.max(1, Math.round(file.size / 1024))} KB ·{" "}
              {pending ? "Uploading…" : "Selected, not saved yet"}
            </p>
          )}
          <div className="profile-photo-buttons">
            {file && (
              <button
                className="action secondary"
                name="operation"
                value="upload"
                disabled={pending || !file}
              >
                {pending ? "Saving…" : "Save photo"}
              </button>
            )}
            {file && (
              <button
                type="button"
                className="text-button"
                disabled={pending}
                onClick={() => {
                  if (input.current) {
                    input.current.value = "";
                    input.current.setCustomValidity("");
                  }
                  selectPhoto(null);
                }}
              >
                Cancel selection
              </button>
            )}
            {photoKey && !file && (
              <button
                className="text-button"
                name="operation"
                value="remove"
                disabled={pending}
                formNoValidate
              >
                Remove photo
              </button>
            )}
          </div>
          {state.message && !file && (
            <p
              className={`feedback ${state.ok ? "" : "error"}`}
              role={state.ok ? "status" : "alert"}
            >
              {state.message}
            </p>
          )}
          {pending && (
            <p role="status" className="helper">
              Saving photo. Keep this page open until confirmation.
            </p>
          )}
        </form>
      </div>
    </section>
  );
}
