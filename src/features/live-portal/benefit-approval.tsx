"use client";

import { useActionState, useId, useRef } from "react";
import { ChevronDown } from "lucide-react";
import { mutate } from "./actions";
import { StatusBadge } from "./record-value";

export function BenefitApproval({
  requestId,
  employee,
}: {
  requestId: string;
  employee: string;
}) {
  const declineDialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [result, action, pending] = useActionState(
    async (
      previous: { ok: boolean; message: string; decision: string },
      form: FormData,
    ) => ({
      ...(await mutate(previous, form)),
      decision: String(form.get("decision")),
    }),
    { ok: false, message: "", decision: "" },
  );
  if (result.ok) return <StatusBadge value={result.decision} />;

  return (
    <div className="benefit-inline-approval" aria-busy={pending}>
      <form action={action}>
        <input type="hidden" name="_action" value="benefit.review" />
        <input type="hidden" name="target" value={requestId} />
        <input type="hidden" name="decision" value="approved" />
        <div className="benefit-decision-picker">
          <select
            value=""
            disabled={pending}
            aria-label={`Coverage decision for ${employee}`}
            onChange={(event) => {
              if (event.currentTarget.value === "approved") {
                event.currentTarget.form?.requestSubmit();
              } else {
                declineDialog.current?.showModal();
              }
            }}
          >
            <option value="" disabled>
              {pending ? "Saving…" : "Pending"}
            </option>
            <option value="approved">Approved</option>
            <option value="declined">Declined</option>
          </select>
          <ChevronDown size={14} aria-hidden="true" />
        </div>
      </form>
      {result.message && result.decision === "approved" && (
        <p role="alert" className="feedback error">
          {result.message}
        </p>
      )}
      <dialog
        className="benefit-decline-dialog"
        ref={declineDialog}
        aria-labelledby={headingId}
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
      >
        <h2 id={headingId}>Decline coverage request</h2>
        <form action={action} className="portal-form">
          <input type="hidden" name="_action" value="benefit.review" />
          <input type="hidden" name="target" value={requestId} />
          <input type="hidden" name="decision" value="declined" />
          <label className="field">
            <span>Reason for declining</span>
            <textarea name="reason" rows={4} maxLength={4000} required />
          </label>
          {result.message && result.decision === "declined" && (
            <p role="alert" className="feedback error">
              {result.message}
            </p>
          )}
          <div className="benefit-decline-actions">
            <button
              className="action secondary"
              type="button"
              disabled={pending}
              onClick={() => declineDialog.current?.close()}
            >
              Cancel
            </button>
            <button className="action" disabled={pending}>
              {pending ? "Saving…" : "Decline request"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
