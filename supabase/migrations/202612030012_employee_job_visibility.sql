begin;

alter table public.public_job_postings
  add column show_to_employees boolean not null default false;

grant update (show_to_employees) on public.public_job_postings to authenticated;

create policy public_jobs_employee_read on public.public_job_postings
for select to authenticated
using (
  show_to_employees and closed_at is null
  and public.is_organization_member(organization_id)
);

revoke insert on public.internal_job_postings from authenticated;

commit;
