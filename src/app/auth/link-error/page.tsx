import Link from "next/link";
export default function Page() {
  return (
    <main className="invitation-page">
      <section className="panel">
        <h1>This account link is unavailable</h1>
        <p>
          The link may have expired or already been used. Ask HR for a new
          invitation, or request another password reset.
        </p>
        <Link className="action" href="/account/forgot-password">
          Request password reset
        </Link>
        <Link className="text-button" href="/sign-in">
          Back to sign in
        </Link>
      </section>
    </main>
  );
}
