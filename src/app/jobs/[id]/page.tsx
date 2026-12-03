import { Suspense } from "react";
import Image from "next/image";
import { ArrowDown, ClipboardList, ListChecks } from "lucide-react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { PublicApplicationForm } from "@/features/live-portal/public-job-forms";
import { JobArtwork } from "@/features/live-portal/job-artwork";

async function Job({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) notFound();
  const db = createAdminClient();
  const { data: job, error } = await db
    .from("public_job_postings")
    .select("title,description,requirements,thumbnail_key,closed_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Job posting could not be loaded.");
  if (!job) notFound();
  const thumbnail = job.thumbnail_key
    ? await db.storage
        .from("recruiting-assets")
        .createSignedUrl(job.thumbnail_key, 900)
    : null;
  return (
    <div className="public-careers">
      <header className="public-careers-header">
        <div className="public-careers-width">
          <Image
            src="/brand/home-offer-365-logo.png"
            alt="Home Offer 365"
            width={148}
            height={58}
          />
          <span>Careers</span>
        </div>
      </header>
      <main className="public-job-page public-careers-width">
        <section className="public-job-hero" aria-labelledby="job-title">
          <div>
            <h1 id="job-title">{job.title}</h1>
            {job.closed_at ? (
              <p>Applications closed</p>
            ) : (
              <a className="action" href="#apply">
                Apply now <ArrowDown size={17} aria-hidden="true" />
              </a>
            )}
          </div>
          <JobArtwork src={thumbnail?.data?.signedUrl} />
        </section>
        <div className="public-job-content">
          <article className="public-job-details">
            <section>
              <h2>
                <ClipboardList size={21} aria-hidden="true" /> About the role
              </h2>
              <p>{job.description}</p>
            </section>
            <section>
              <h2>
                <ListChecks size={21} aria-hidden="true" /> Requirements
              </h2>
              <p>{job.requirements}</p>
            </section>
          </article>
          <section
            id="apply"
            className="public-job-application"
            aria-labelledby="apply-title"
          >
            <h2 id="apply-title">Apply for this role</h2>
            {job.closed_at ? (
              <p>This job is no longer accepting applications.</p>
            ) : (
              <PublicApplicationForm jobId={id} />
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p role="status">Loading job…</p>}>
      <Job params={params} />
    </Suspense>
  );
}
