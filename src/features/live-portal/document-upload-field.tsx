"use client";

import { useRef } from "react";
import { FileText, LoaderCircle, UploadCloud, X } from "lucide-react";
import { byteSize } from "./record-value";

function fileError(file: File) {
  if (file.size === 0) return "This file is empty. Choose a file with content.";
  if (file.size > 10485760)
    return "This file is too large. Choose a file up to 10 MB.";
  if (
    ![
      "application/pdf",
      "image/jpeg",
      "image/png",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ].includes(file.type)
  )
    return "Choose a PDF, Word, JPG or PNG file.";
  return "";
}

export function DocumentUploadField({
  id,
  name,
  label,
  required,
  pending,
  file,
  onSelect,
}: {
  id: string;
  name: string;
  label: string;
  required: boolean;
  pending: boolean;
  file: File | null;
  onSelect: (file: File | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const error = file ? fileError(file) : "";
  return (
    <div className="field document-upload-field">
      <label htmlFor={id}>{label}</label>
      <div className="document-upload-picker">
        <UploadCloud size={24} aria-hidden="true" />
        <div>
          <strong>Choose a document</strong>
          <p>One PDF, Word, JPG or PNG file, up to 10 MB.</p>
        </div>
        <input
          ref={input}
          id={id}
          type="file"
          name={name}
          required={required}
          disabled={pending}
          accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-help${error ? ` ${id}-error` : ""}`}
          onChange={(event) => {
            const chosen = event.currentTarget.files?.[0] || null;
            event.currentTarget.setCustomValidity(
              chosen ? fileError(chosen) : "",
            );
            onSelect(chosen);
          }}
        />
      </div>
      <p id={`${id}-help`} className="upload-help">
        Selecting a file does not upload it. Complete the form, then choose
        Upload document.
      </p>
      {file && (
        <div
          className={`document-upload-selection ${error ? "invalid" : ""}`}
          role="status"
          aria-live="polite"
        >
          <FileText size={24} aria-hidden="true" />
          <div className="upload-file-details">
            <strong>{file.name}</strong>
            <span>
              {byteSize(file.size)} ·{" "}
              {pending
                ? "Uploading…"
                : error
                  ? "Needs attention"
                  : "Ready to upload"}
            </span>
          </div>
          <button
            type="button"
            className="upload-remove"
            aria-label={`Remove ${file.name}`}
            disabled={pending}
            onClick={() => {
              if (input.current) {
                input.current.value = "";
                input.current.setCustomValidity("");
                input.current.focus();
              }
              onSelect(null);
            }}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      )}
      {error && (
        <p id={`${id}-error`} className="feedback error" role="alert">
          {error}
        </p>
      )}
      {pending && (
        <div className="document-upload-progress" role="status">
          <LoaderCircle
            size={18}
            className="upload-spinner"
            aria-hidden="true"
          />
          <span>
            Uploading your file. Keep this page open until confirmation appears.
          </span>
        </div>
      )}
    </div>
  );
}
