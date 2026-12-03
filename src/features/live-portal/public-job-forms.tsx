"use client";

import { useActionState, useState } from "react";
import {
  publishPublicJob,
  submitPublicApplication,
} from "./public-job-actions";

export function JobLink({
  link,
  preview = link,
  compact = false,
}: {
  link: string;
  preview?: string;
  compact?: boolean;
}) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "manual">(
    "idle",
  );
  return (
    <div className="public-job-links">
      {(!compact || copyStatus === "manual") && (
        <label className="field">
          <span>Shareable link</span>
          <input
            readOnly
            value={link}
            onFocus={(event) => event.currentTarget.select()}
          />
        </label>
      )}
      <a
        className="action secondary"
        href={preview}
        target="_blank"
        rel="noreferrer"
      >
        Preview
      </a>{" "}
      <button
        type="button"
        className="action secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link);
            setCopyStatus("copied");
          } catch {
            setCopyStatus("manual");
          }
        }}
      >
        {copyStatus === "copied" ? "Copied" : "Copy link"}
      </button>
      {copyStatus === "manual" && (
        <p role="status">Copy the shareable link from the field above.</p>
      )}
    </div>
  );
}

export function CreateJobForm() {
  const [state, action, pending] = useActionState(publishPublicJob, {});
  return (
    <div>
      <form className="portal-form" action={action}>
        <label className="field">
          <span>Job title</span>
          <input name="title" required maxLength={150} />
        </label>
        <label className="field">
          <span>Job description</span>
          <textarea name="description" required maxLength={12000} rows={6} />
        </label>
        <label className="field">
          <span>Job requirements</span>
          <textarea name="requirements" required maxLength={8000} rows={5} />
        </label>
        <label className="field">
          <span>Job thumbnail</span>
          <input
            name="thumbnail"
            type="file"
            accept="image/jpeg,image/png,image/webp"
          />
          <small>
            JPG, PNG or WebP up to 2 MB. A branded thumbnail is used by default.
          </small>
        </label>
        <label>
          <input type="checkbox" name="show_to_employees" /> Show to employees
        </label>
        <button className="action" disabled={pending}>
          {pending ? "Publishing…" : "Publish job"}
        </button>
        {state.error && (
          <p role="alert" className="feedback error">
            {state.error}
          </p>
        )}
        {state.success && (
          <p role="status">
            {state.success} <a href="#recruiting-job-board">Check job board</a>
          </p>
        )}
      </form>
    </div>
  );
}

export function PublicApplicationForm({ jobId }: { jobId: string }) {
  const [state, action, pending] = useActionState(
    submitPublicApplication.bind(null, jobId),
    {},
  );
  if (state.success) return <p role="status">{state.success}</p>;
  return (
    <form className="portal-form" action={action}>
      <label className="field">
        <span>First name</span>
        <input
          name="first name"
          autoComplete="given-name"
          required
          maxLength={100}
        />
      </label>
      <label className="field">
        <span>Last name</span>
        <input
          name="last name"
          autoComplete="family-name"
          required
          maxLength={100}
        />
      </label>
      <label className="field">
        <span>Email</span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
        />
      </label>
      <label className="field">
        <span>Phone</span>
        <input
          name="phone"
          type="tel"
          autoComplete="tel"
          required
          maxLength={50}
        />
      </label>
      <label className="field public-resume-field">
        <span>Upload résumé</span>
        <input
          type="file"
          name="resume"
          accept="application/pdf,.pdf"
          required
        />
        <small>PDF, up to 5 MB</small>
      </label>
      <label className="field">
        <span>Message (optional)</span>
        <textarea name="message" maxLength={4000} rows={4} />
      </label>
      <div hidden>
        <input name="website" tabIndex={-1} autoComplete="off" />
      </div>
      {state.error && (
        <p role="alert" className="feedback error">
          {state.error}
        </p>
      )}
      <button className="action" disabled={pending}>
        {pending ? "Submitting…" : "Submit application"}
      </button>
    </form>
  );
}
