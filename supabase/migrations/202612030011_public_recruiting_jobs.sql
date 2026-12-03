begin;

create table public.public_job_postings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  posted_by uuid not null references public.employees on delete restrict,
  title text not null check (length(btrim(title)) between 1 and 150),
  description text not null check (length(btrim(description)) between 1 and 12000),
  requirements text not null check (length(btrim(requirements)) between 1 and 8000),
  thumbnail_key text check (thumbnail_key is null or thumbnail_key = 'thumbnails/' || id::text || '.jpg'),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organization_id, id)
);

alter table public.public_job_postings enable row level security;
revoke all on public.public_job_postings from public, anon, authenticated;
grant select, insert, update on public.public_job_postings to authenticated;
grant select on public.public_job_postings to service_role;

create policy public_jobs_recruiting_read on public.public_job_postings
for select to authenticated
using (public.has_organization_role(organization_id, array['admin','hr','recruiter']::text[]));

create policy public_jobs_admin_publish on public.public_job_postings
for insert to authenticated
with check (
  posted_by = public.current_employee_id()
  and public.has_organization_role(organization_id, array['admin']::text[])
);

revoke update on public.public_job_postings from authenticated;
grant update (closed_at) on public.public_job_postings to authenticated;
create policy public_jobs_admin_close on public.public_job_postings
for update to authenticated
using (public.has_organization_role(organization_id, array['admin']::text[]))
with check (public.has_organization_role(organization_id, array['admin']::text[]));

alter table public.recruiting_applications
  alter column posting_id drop not null,
  add column public_posting_id uuid,
  add column applicant_message text,
  add column resume_key text,
  add constraint recruiting_one_posting check (num_nonnulls(posting_id, public_posting_id) = 1),
  add constraint recruiting_resume_key check (
    resume_key is null or (
      public_posting_id is not null
      and resume_key ~ ('^resumes/' || public_posting_id::text || '/[0-9a-f-]{36}\.pdf$')
    )
  ),
  add constraint recruiting_public_posting_fk foreign key (organization_id, public_posting_id)
    references public.public_job_postings (organization_id, id) on delete restrict;

create index recruiting_public_posting_idx
on public.recruiting_applications (public_posting_id)
where public_posting_id is not null;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recruiting-assets', 'recruiting-assets', false, 5242880, array['image/jpeg','application/pdf']);

create function public.submit_public_job_application(
  job_id uuid, given_name text, family_name text, applicant_email text,
  applicant_phone text, message text, uploaded_resume text
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  job public.public_job_postings%rowtype;
  candidate uuid;
begin
  if length(btrim(given_name)) not between 1 and 100
     or length(btrim(family_name)) not between 1 and 100
     or length(btrim(applicant_email)) not between 3 and 254
     or position('@' in applicant_email) < 2
     or length(btrim(applicant_phone)) not between 1 and 50
     or length(coalesce(message, '')) > 4000
     or uploaded_resume is null
     or uploaded_resume not like ('resumes/' || job_id::text || '/%.pdf') then
    return false;
  end if;

  select * into job from public.public_job_postings
  where id = job_id and closed_at is null for share;
  if not found then return false; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    job_id::text || ':' || lower(btrim(applicant_email)), 0));
  if exists (
    select 1 from public.recruiting_applications a
    join public.recruiting_candidates c
      on c.organization_id = a.organization_id and c.id = a.candidate_id
    where a.public_posting_id = job_id and lower(c.email) = lower(btrim(applicant_email))
  ) then return false; end if;

  insert into public.recruiting_candidates
    (organization_id, first_name, last_name, email, phone, source, created_by)
  values
    (job.organization_id, btrim(given_name), btrim(family_name),
     lower(btrim(applicant_email)), btrim(applicant_phone), 'Public jobs', job.posted_by)
  returning id into candidate;

  insert into public.recruiting_applications
    (organization_id, candidate_id, public_posting_id, applicant_message, resume_key)
  values (job.organization_id, candidate, job.id, nullif(btrim(message), ''), uploaded_resume);
  return true;
end;
$$;

revoke all on function public.submit_public_job_application(uuid,text,text,text,text,text,text)
from public, anon, authenticated;
grant execute on function public.submit_public_job_application(uuid,text,text,text,text,text,text)
to service_role;

commit;
