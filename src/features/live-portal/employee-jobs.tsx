import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export async function EmployeeJobs({
  organizationId,
}: {
  organizationId: string;
}) {
  const db = await createClient();
  const jobs = await db
    .from("public_job_postings")
    .select("id,title,description")
    .eq("organization_id", organizationId)
    .eq("show_to_employees", true)
    .is("closed_at", null)
    .order("created_at", { ascending: false });

  if (jobs.error)
    return <p role="alert">Jobs could not load. Please try again.</p>;
  if (!jobs.data.length) return <p>No jobs are currently listed.</p>;

  return (
    <div className="two-grid">
      {jobs.data.map((job) => (
        <article className="panel" key={job.id}>
          <h2>{job.title}</h2>
          <p>
            {job.description.length > 220
              ? `${job.description.slice(0, 220)}…`
              : job.description}
          </p>
          <Link className="action secondary" href={`/jobs/${job.id}`}>
            View job and apply
          </Link>
        </article>
      ))}
    </div>
  );
}
