"use client";

import { useActionState } from "react";
import { PasswordInput } from "./password-input";
import { signInWithPassword } from "./auth-actions";

export function PasswordSignInForm() {
  const [state, action, pending] = useActionState(signInWithPassword, {
    error: "",
  });
  return (
    <form
      action={action}
      aria-label="Company account sign in"
      className="auth-fields"
      aria-busy={pending}
    >
      <label className="field">
        <span>Work email</span>
        <input
          name="email"
          type="email"
          autoComplete="username"
          required
          maxLength={254}
          disabled={pending}
        />
      </label>
      <PasswordInput
        label="Password"
        name="password"
        autoComplete="current-password"
        required
        maxLength={1024}
        disabled={pending}
      />
      {state.error && (
        <p className="feedback error" role="alert">
          {state.error}
        </p>
      )}
      <button className="action wide" type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
      {pending && (
        <p className="muted" role="status">
          Verifying your account and opening your workspace…
        </p>
      )}
    </form>
  );
}
