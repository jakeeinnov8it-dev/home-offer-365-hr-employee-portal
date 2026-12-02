import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { NewPasswordForm } from "@/features/access/password-forms";
import { readVerifiedSession } from "@/features/access/verified-session";
import { SessionRetry } from "@/features/access/session-retry";
export const instant = false;
async function Content() {
  const db = await createClient();
  const session = await readVerifiedSession(db);
  if (session.status === "signed-out") redirect("/sign-in");
  if (session.status === "unavailable")
    return (
      <main className="invitation-page">
        <section className="panel">
          <h1>We could not verify your session</h1>
          <p>Please try again when your connection is available.</p>
          <SessionRetry />
        </section>
      </main>
    );
  return (
    <main className="invitation-page">
      <section className="panel">
        <h1>Choose your password</h1>
        <p>
          Use at least 15 characters. Your password gives you access to your
          employee account.
        </p>
        <NewPasswordForm />
      </section>
    </main>
  );
}
export default function Page() {
  return (
    <Suspense
      fallback={<main className="loading-screen">Checking your account…</main>}
    >
      <Content />
    </Suspense>
  );
}
