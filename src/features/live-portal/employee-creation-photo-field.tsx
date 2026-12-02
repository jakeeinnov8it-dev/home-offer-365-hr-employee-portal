"use client";
/* eslint-disable @next/next/no-img-element -- Local file preview uses a browser blob URL. */
import { Camera, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
export type PhotoSelection = { file: File; preview: string } | null;
export function EmployeeCreationPhotoField({
  selection,
  pending,
  onSelect,
}: {
  selection: PhotoSelection;
  pending: boolean;
  onSelect: (next: PhotoSelection) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [error, setError] = useState("");
  useEffect(() => {
    const form = input.current?.form;
    const reset = () => setError("");
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, []);
  return (
    <section
      className="employee-creation-photo"
      aria-labelledby={`${id}-title`}
    >
      <div className="employee-creation-photo-preview" aria-hidden="true">
        {selection ? (
          <img src={selection.preview} alt="" width={72} height={72} />
        ) : (
          <Camera size={26} />
        )}
      </div>
      <div className="employee-creation-photo-fields">
        <h3 id={`${id}-title`}>
          Profile photo{" "}
          <span className="creation-photo-optional">(optional)</span>
        </h3>
        <p id={`${id}-hint`} className="helper">
          JPG, PNG or WebP, up to 2 MB. You can add or change this later. The
          photo saves when you create the employee.
        </p>
        <input
          ref={input}
          hidden
          type="file"
          name="creation_photo"
          aria-label="Profile photo (optional)"
          accept="image/jpeg,image/png,image/webp"
          disabled={pending}
          onChange={(event) => {
            const file = event.target.files?.[0] ?? null;
            const invalid =
              file &&
              (!file.size ||
                file.size > 2097152 ||
                !["image/jpeg", "image/png", "image/webp"].includes(file.type));
            setError(
              invalid
                ? "Photo not selected. Choose a JPG, PNG or WebP image up to 2 MB."
                : "",
            );
            if (invalid) event.target.value = "";
            onSelect(
              file && !invalid
                ? { file, preview: URL.createObjectURL(file) }
                : null,
            );
          }}
        />
        <div className="creation-photo-actions">
          <button
            type="button"
            className="action secondary compact"
            aria-describedby={`${id}-hint`}
            disabled={pending}
            onClick={() => input.current?.click()}
          >
            <Camera size={17} aria-hidden="true" />
            {selection ? "Change photo" : "Add photo"}
          </button>
          {selection && (
            <button
              type="button"
              className="text-button"
              disabled={pending}
              onClick={() => {
                if (input.current) input.current.value = "";
                setError("");
                onSelect(null);
              }}
            >
              <X size={15} aria-hidden="true" /> Remove selection
            </button>
          )}
        </div>
        {selection && (
          <p className="profile-photo-filename" role="status">
            {selection.file.name} -{" "}
            {Math.max(1, Math.round(selection.file.size / 1024))} KB -{" "}
            {pending
              ? "Creating employee and saving photo..."
              : "Selected, not saved yet"}
          </p>
        )}
        {error && (
          <p className="feedback error" role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
