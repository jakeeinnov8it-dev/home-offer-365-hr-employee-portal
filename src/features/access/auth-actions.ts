"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function signInWithPassword(
  _previous: { error: string },
  formData: FormData,
): Promise<{ error: string }> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    !password ||
    password.length > 1024
  ) {
    return { error: "Enter a valid work email and password." };
  }
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) {
      return {
        error:
          error.status === 429
            ? "Too many sign-in attempts. Please wait before trying again."
            : "Unable to sign in. Check your email and password, or contact HR for account access.",
      };
    }
  } catch {
    return {
      error: "Sign-in is temporarily unavailable. Please try again shortly.",
    };
  }
  // Always enter the server-verified area. Never trust a browser-selected role.
  redirect("/portal?auth=signed-in");
}

export async function signOut() {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) redirect("/portal?signOutError=1");
  redirect("/sign-in?auth=signed-out");
}
