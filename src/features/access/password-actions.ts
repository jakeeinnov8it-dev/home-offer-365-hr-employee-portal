"use server";
import { passwordProblem } from "./password-policy";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function requestPasswordReset(
  _previous: { message: string },
  form: FormData,
) {
  const email = String(form.get("email") ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    return { message: "Enter a valid work email." };
  try {
    const site = process.env.APP_URL;
    if (!site)
      return {
        message:
          "Password recovery is awaiting system configuration. Contact HR.",
      };
    const db = await createClient();
    await db.auth.resetPasswordForEmail(email, {
      redirectTo: `${site}/account/password`,
    });
  } catch {
    /* Never disclose whether an email has an account. */
  }
  return {
    message:
      "If this email has an account, you will receive password reset instructions. Contact HR if you need help.",
  };
}
export async function updatePassword(
  _previous: { message: string },
  form: FormData,
) {
  const password = String(form.get("password") ?? "");
  const problem = passwordProblem(password);
  if (problem) return { message: problem };
  if (password !== form.get("confirm"))
    return { message: "The passwords do not match." };
  const db = await createClient();
  const {
    data: { user },
    error,
  } = await db.auth.getUser();
  if (error || !user)
    return {
      message:
        "Your session expired. Request another invitation or password reset link.",
    };
  const updated = await db.auth.updateUser({ password });
  if (updated.error)
    return {
      message:
        "Password could not be updated. Use a different password or request a fresh link.",
    };
  const activated = await db.rpc("activate_my_employee_account");
  if (activated.error)
    return {
      message:
        "Your password was saved, but employee activation could not finish. Contact HR or confirm the latest database migration is applied.",
    };
  redirect("/portal");
}
