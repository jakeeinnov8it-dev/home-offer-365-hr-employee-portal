import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { JobArtwork } from "./job-artwork";
import { signJobThumbnails } from "./job-thumbnails";

export async function EmployeeJobs({
  organizationId,
}: {
  organizationId: string;
}) {
  const db = await createClient();
  const jobs = await db
    .from("public_job_postings")
    .select("id,title,description,thumbnail_key")
    .eq("organization_id", organizationId)
    .eq("show_to_employees", true)
    .is("closed_at", null)
    .order("created_at", { ascending: false });

  if (jobs.error)
    return <p role="alert">Jobs could not load. Please try again.</p>;
  if (!jobs.data.length) return <p>No jobs are currently listed.</p>;
  const thumbnails = await signJobThumbnails(
    jobs.data.flatMap((job) =>
      job.thumbnail_key ? [String(job.thumbnail_key)] : [],
    ),
  );

  return (
    <section className="public-job-board" aria-label="Open jobs">
      {jobs.data.map((job) => (
        <article className="public-job-card" key={job.id}>
          <JobArtwork src={thumbnails.get(job.thumbnail_key)} />
          <header className="public-job-card-header">
            <h2>{job.title}</h2>
          </header>
          <p className="public-job-card-description">{job.description}</p>
          <Link
            className="action secondary employee-job-apply"
            href={`/jobs/${job.id}`}
          >
            View job and apply <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </article>
      ))}
    </section>
  );
}
