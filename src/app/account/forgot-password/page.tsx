import Link from "next/link";
import { RecoveryForm } from "@/features/access/password-forms";
export default function Page() {
  return (
    <main className="invitation-page">
      <section className="panel">
        <h1>Reset your password</h1>
        <p>Enter your work email to request password reset instructions.</p>
        <RecoveryForm />
        <Link className="text-button" href="/sign-in">
          Back to sign in
        </Link>
      </section>
    </main>
  );
}
