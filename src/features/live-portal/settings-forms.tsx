"use client";

import { useActionState } from "react";
import { mutate } from "./actions";

function Feedback({ state }: { state: { ok: boolean; message: string } }) {
  return state.message ? (
    <p
      role={state.ok ? "status" : "alert"}
      className={`feedback ${state.ok ? "" : "error"}`}
    >
      {state.message}
    </p>
  ) : null;
}

export function ProfileSettingsForm({
  preferredName,
  phone,
}: {
  preferredName: string;
  phone: string;
}) {
  const [state, action, pending] = useActionState(mutate, {
    ok: false,
    message: "",
  });
  return (
    <form action={action} className="auth-fields settings-profile-form">
      <input type="hidden" name="_action" value="profile.save" />
      <label className="field">
        <span>
          Preferred name <small>(optional)</small>
        </span>
        <input
          name="preferred_name"
          autoComplete="given-name"
          maxLength={80}
          defaultValue={preferredName}
          disabled={pending}
          aria-describedby="preferred-name-help"
        />
        <small id="preferred-name-help">
          The name you prefer to use in your workspace.
        </small>
      </label>
      <label className="field">
        <span>
          Phone number <small>(optional)</small>
        </span>
        <input
          name="phone"
          type="tel"
          autoComplete="tel"
          defaultValue={phone}
          disabled={pending}
        />
        <small>Keep your contact number up to date.</small>
      </label>
      <Feedback state={state} />
      <div className="settings-form-footer">
        <span>Employment details are managed by your organization.</span>
        <button type="submit" className="action" disabled={pending}>
          {pending ? "Saving…" : "Save profile"}
        </button>
      </div>
    </form>
  );
}

export function NotificationSettingsForm({
  emailUpdates,
}: {
  emailUpdates: boolean | null;
}) {
  const [state, action, pending] = useActionState(mutate, {
    ok: false,
    message: "",
  });
  const unavailable = emailUpdates === null;
  return (
    <form action={action} className="auth-fields">
      <input type="hidden" name="_action" value="preferences.save" />
      <label className="field">
        <span>Optional email updates</span>
        <select
          name="email_updates"
          defaultValue={unavailable ? "" : String(emailUpdates)}
          required
          disabled={pending || unavailable}
          aria-describedby="email-updates-help"
        >
          {unavailable && <option value="">Preference unavailable</option>}
          <option value="true">Enabled</option>
          <option value="false">Disabled</option>
        </select>
        <small id="email-updates-help">
          Optional email updates are not being sent yet. This setting will be
          used when email updates become available. Account invitations and
          password recovery emails are separate.
        </small>
      </label>
      <Feedback state={state} />
      <button
        type="submit"
        className="action secondary"
        disabled={pending || unavailable}
      >
        {pending ? "Saving…" : "Save preference"}
      </button>
    </form>
  );
}
