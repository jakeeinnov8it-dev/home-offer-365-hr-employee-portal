"use client";
import { useActionState, useState } from "react";
import { requestPasswordReset, updatePassword } from "./password-actions";

import { PasswordInput } from "./password-input";
import {
  passwordProblem,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
} from "./password-policy";

export function RecoveryForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, {
    message: "",
  });
  return (
    <form action={action} className="auth-fields">
      <label className="field">
        <span>Work email</span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          required
          disabled={pending}
        />
      </label>
      {state.message && (
        <p className="feedback" role="status">
          {state.message}
        </p>
      )}
      <button type="submit" className="action" disabled={pending}>
        {pending ? "Requesting…" : "Send reset instructions"}
      </button>
    </form>
  );
}
export function NewPasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, {
    message: "",
  });
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const problem = passwordProblem(password);
  return (
    <form action={action} className="auth-fields">
      <PasswordInput
        label="New password"
        name="password"
        autoComplete="new-password"
        required
        minLength={PASSWORD_MIN_LENGTH}
        maxLength={PASSWORD_MAX_LENGTH}
        disabled={pending}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        hint="Use 15-128 characters. Choose a long, unique passphrase or use a password manager. Spaces and paste are allowed."
      />
      <PasswordInput
        label="Confirm new password"
        name="confirm"
        autoComplete="new-password"
        required
        minLength={PASSWORD_MIN_LENGTH}
        maxLength={PASSWORD_MAX_LENGTH}
        disabled={pending}
        value={confirm}
        onChange={(event) => setConfirm(event.target.value)}
      />
      <div className="password-guidance" aria-live="polite">
        <p>{Array.from(password).length} characters entered (minimum 15).</p>
        {password && problem && <p>{problem}</p>}
        {confirm && (
          <p>
            {password === confirm
              ? "Passwords match."
              : "Passwords do not match yet."}
          </p>
        )}
      </div>
      {state.message && (
        <p className="feedback error" role="alert">
          {state.message}
        </p>
      )}
      <button
        className="action"
        type="submit"
        disabled={pending || Boolean(problem) || password !== confirm}
      >
        {pending ? "Saving…" : "Save password and continue"}
      </button>
    </form>
  );
}
