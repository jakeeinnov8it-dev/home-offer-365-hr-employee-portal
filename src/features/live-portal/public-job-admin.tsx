import { Suspense } from "react";
import { JobArtwork } from "./job-artwork";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { CreateJobForm, JobLink } from "./public-job-forms";
import {
  closePublicJob,
  saveEmployeeJobVisibility,
} from "./public-job-actions";

async function PublishedJobs({ organizationId }: { organizationId: string }) {
  const db = await createClient();
  const { data, error } = await db
    .from("public_job_postings")
    .select("id,title,description,closed_at,show_to_employees,thumbnail_key")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false });
  if (error) return <p role="status">Public job postings could not load.</p>;
  if (!data.length) return null;
  const keys = data.flatMap((job) =>
    job.thumbnail_key ? [String(job.thumbnail_key)] : [],
  );
  const thumbnails = new Map<string, string>();
  if (keys.length && process.env.SUPABASE_SECRET_KEY) {
    const signed = await createAdminClient()
      .storage.from("recruiting-assets")
      .createSignedUrls(keys, 900);
    for (const entry of signed.data ?? [])
      if (entry.path && entry.signedUrl)
        thumbnails.set(entry.path, entry.signedUrl);
  }
  return (
    <section
      id="recruiting-job-board"
      className="public-job-board"
      aria-label="Job postings"
    >
      {data.map((job) => (
        <article className="public-job-card" key={job.id}>
          <JobArtwork src={thumbnails.get(job.thumbnail_key)} />
          <header className="public-job-card-header">
            <div>
              <span
                className={`public-job-status${job.closed_at ? " is-closed" : ""}`}
              >
                {job.closed_at ? "Closed" : "Published"}
              </span>
              <h3>{job.title}</h3>
            </div>
          </header>
          <p className="public-job-card-description">{job.description}</p>
          {process.env.APP_URL ? (
            <JobLink
              link={new URL(`/jobs/${job.id}`, process.env.APP_URL).href}
              preview={`/jobs/${job.id}`}
              compact
            />
          ) : (
            <a
              className="action secondary"
              href={`/jobs/${job.id}`}
              target="_blank"
              rel="noreferrer"
            >
              Preview
            </a>
          )}
          {!job.closed_at && (
            <footer className="public-job-card-footer">
              <form action={saveEmployeeJobVisibility.bind(null, job.id)}>
                <label>
                  <input
                    type="checkbox"
                    name="show_to_employees"
                    defaultChecked={job.show_to_employees}
                  />{" "}
                  Show to employees
                </label>{" "}
                <button className="text-button">Save</button>
              </form>
              <form action={closePublicJob.bind(null, job.id)}>
                <button className="text-button public-job-close">
                  Close posting
                </button>
              </form>
            </footer>
          )}
        </article>
      ))}
    </section>
  );
}

export function PublicJobAdmin({ organizationId }: { organizationId: string }) {
  return (
    <section className="public-job-admin" aria-label="Job publishing">
      <details className="public-job-create">
        <summary className="action">Create Job</summary>
        <div className="panel public-job-create-content">
          <CreateJobForm />
        </div>
      </details>
      <Suspense fallback={null}>
        <PublishedJobs organizationId={organizationId} />
      </Suspense>
    </section>
  );
}
