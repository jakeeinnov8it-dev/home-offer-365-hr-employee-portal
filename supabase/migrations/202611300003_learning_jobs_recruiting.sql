-- Academy, internal mobility, recruiting and HR reporting.

create table public.learning_courses (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  title text not null, description text, is_published boolean not null default false,
  created_by uuid references public.employees on delete set null, created_at timestamptz not null default now(),
  unique(organization_id,id)
);
create table public.learning_lessons (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  course_id uuid not null, title text not null, content_markdown text, media_url text,
  sort_order integer not null default 0, estimated_minutes integer check(estimated_minutes is null or estimated_minutes>0),
  unique(organization_id,id),
  foreign key(organization_id,course_id) references public.learning_courses(organization_id,id) on delete cascade
);
create table public.learning_enrollments (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  course_id uuid not null, employee_id uuid not null, assigned_by uuid references public.employees on delete set null,
  assigned_at timestamptz not null default now(), completed_at timestamptz,
  unique(organization_id,id), unique(course_id,employee_id),
  foreign key(organization_id,course_id) references public.learning_courses(organization_id,id) on delete cascade,
  foreign key(organization_id,employee_id) references public.employees(organization_id,id) on delete cascade
);
create table public.learning_lesson_progress (
  enrollment_id uuid not null references public.learning_enrollments(id) on delete cascade,
  lesson_id uuid not null references public.learning_lessons(id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key(enrollment_id,lesson_id)
);
alter table public.onboarding_template_tasks
  add column learning_lesson_id uuid references public.learning_lessons(id) on delete set null;
alter table public.employee_onboarding_tasks
  add column learning_lesson_id uuid references public.learning_lessons(id) on delete set null;

create table public.internal_job_postings (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  title text not null, department_id uuid, location_id uuid, employment_type text not null,
  description text not null, status text not null default 'draft' check(status in ('draft','published','closed')),
  posted_by uuid not null references public.employees on delete restrict,
  published_at timestamptz, closes_at timestamptz, created_at timestamptz not null default now(),
  unique(organization_id,id),
  foreign key(organization_id,department_id) references public.departments(organization_id,id) on delete set null (department_id),
  foreign key(organization_id,location_id) references public.work_locations(organization_id,id) on delete set null (location_id)
);
create index internal_jobs_published_idx on public.internal_job_postings(organization_id,published_at desc)
  where status='published';
create table public.internal_job_applications (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  posting_id uuid not null, employee_id uuid not null,
  status text not null default 'submitted' check(status in ('submitted','reviewing','interview','offered','declined','withdrawn')),
  cover_note text, applied_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(organization_id,id), unique(posting_id,employee_id),
  foreign key(organization_id,posting_id) references public.internal_job_postings(organization_id,id) on delete cascade,
  foreign key(organization_id,employee_id) references public.employees(organization_id,id) on delete cascade
);
create index internal_job_applications_review_idx on public.internal_job_applications(organization_id,status,applied_at desc);
create trigger internal_job_applications_set_updated_at before update on public.internal_job_applications
for each row execute function public.set_updated_at();

create table public.recruiting_candidates (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  first_name text not null, last_name text not null, email text not null check(position('@' in email)>1),
  phone text, source text, created_by uuid not null references public.employees on delete restrict,
  created_at timestamptz not null default now(), unique(organization_id,id)
);
create index recruiting_candidates_email_idx on public.recruiting_candidates(organization_id,lower(email));
create table public.recruiting_applications (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  candidate_id uuid not null, posting_id uuid not null, stage text not null default 'applied'
    check(stage in ('applied','screening','interview','offer','hired','rejected','withdrawn')),
  applied_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(organization_id,id), unique(candidate_id,posting_id),
  foreign key(organization_id,candidate_id) references public.recruiting_candidates(organization_id,id) on delete cascade,
  foreign key(organization_id,posting_id) references public.internal_job_postings(organization_id,id) on delete restrict
);
create index recruiting_pipeline_idx on public.recruiting_applications(organization_id,stage,applied_at desc);
create trigger recruiting_applications_set_updated_at before update on public.recruiting_applications
for each row execute function public.set_updated_at();
create table public.recruiting_stage_events (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  application_id uuid not null, changed_by uuid not null references public.employees on delete restrict,
  from_stage text, to_stage text not null, note text, created_at timestamptz not null default now(),
  foreign key(organization_id,application_id) references public.recruiting_applications(organization_id,id) on delete cascade
);
create table public.recruiting_interviews (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  application_id uuid not null, starts_at timestamptz not null, ends_at timestamptz,
  format text, interviewer_id uuid references public.employees on delete set null, private_notes text,
  status text not null default 'scheduled' check(status in ('scheduled','completed','cancelled')),
  check(ends_at is null or ends_at>starts_at),
  foreign key(organization_id,application_id) references public.recruiting_applications(organization_id,id) on delete cascade
);
create table public.recruiting_offers (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  application_id uuid not null unique, status text not null default 'draft' check(status in ('draft','sent','accepted','declined','withdrawn')),
  proposed_start_date date, accepted_at timestamptz, created_by uuid not null references public.employees on delete restrict,
  created_at timestamptz not null default now(),
  foreign key(organization_id,application_id) references public.recruiting_applications(organization_id,id) on delete cascade
);

create or replace function public.update_recruiting_stage(target_id uuid,new_stage text,stage_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare app_row public.recruiting_applications%rowtype; actor uuid:=public.current_employee_id();
begin
  if actor is null or new_stage not in ('applied','screening','interview','offer','hired','rejected','withdrawn') then
    raise exception 'A recruiter and valid stage are required';
  end if;
  select * into app_row from public.recruiting_applications where id=target_id for update;
  if not found or not public.has_organization_role(app_row.organization_id,array['hr','admin','recruiter']::text[]) then
    raise exception 'You cannot update this recruiting application';
  end if;
  insert into public.recruiting_stage_events(organization_id,application_id,changed_by,from_stage,to_stage,note)
    values(app_row.organization_id,app_row.id,actor,app_row.stage,new_stage,nullif(pg_catalog.btrim(stage_note),''));
  update public.recruiting_applications set stage=new_stage,updated_at=pg_catalog.now() where id=target_id;
end $$;
revoke all on function public.update_recruiting_stage(uuid,text,text) from public,anon;
grant execute on function public.update_recruiting_stage(uuid,text,text) to authenticated;

create or replace function public.complete_learning_lesson(target_enrollment_id uuid,target_lesson_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare e public.learning_enrollments%rowtype; lesson_course uuid;
begin
  select * into e from public.learning_enrollments where id=target_enrollment_id for update;
  if not found or e.employee_id<>public.current_employee_id() then raise exception 'This course is not assigned to this account'; end if;
  select course_id into lesson_course from public.learning_lessons where id=target_lesson_id;
  if lesson_course is distinct from e.course_id then raise exception 'Lesson is not part of this course'; end if;
  insert into public.learning_lesson_progress(enrollment_id,lesson_id)
  values(target_enrollment_id,target_lesson_id) on conflict do nothing;
  if not exists(select 1 from public.learning_lessons l where l.course_id=e.course_id
    and not exists(select 1 from public.learning_lesson_progress p where p.enrollment_id=e.id and p.lesson_id=l.id)) then
    update public.learning_enrollments set completed_at=coalesce(completed_at,pg_catalog.now()) where id=e.id;
  end if;
  update public.employee_onboarding_tasks
    set status='completed',completed_at=coalesce(completed_at,pg_catalog.now())
    where employee_id=e.employee_id and learning_lesson_id=target_lesson_id
      and owner_role='employee' and status='pending';
end $$;
revoke all on function public.complete_learning_lesson(uuid,uuid) from public,anon;
grant execute on function public.complete_learning_lesson(uuid,uuid) to authenticated;

alter table public.learning_courses enable row level security;
alter table public.learning_lessons enable row level security;
alter table public.learning_enrollments enable row level security;
alter table public.learning_lesson_progress enable row level security;
alter table public.internal_job_postings enable row level security;
alter table public.internal_job_applications enable row level security;
alter table public.recruiting_candidates enable row level security;
alter table public.recruiting_applications enable row level security;
alter table public.recruiting_stage_events enable row level security;
alter table public.recruiting_interviews enable row level security;
alter table public.recruiting_offers enable row level security;

create policy courses_read_published_or_hr on public.learning_courses for select to authenticated
using((is_published and public.is_organization_member(organization_id)) or public.has_organization_role(organization_id,array['hr','admin']::text[]));
create policy courses_hr_write on public.learning_courses for all to authenticated
using(public.has_organization_role(organization_id,array['hr','admin']::text[]))
with check(public.has_organization_role(organization_id,array['hr','admin']::text[]));
create policy lessons_read_course_members on public.learning_lessons for select to authenticated
using(exists(select 1 from public.learning_courses c where c.id=course_id and
  ((c.is_published and public.is_organization_member(c.organization_id)) or public.has_organization_role(c.organization_id,array['hr','admin']::text[]))));
create policy lessons_hr_write on public.learning_lessons for all to authenticated
using(public.has_organization_role(organization_id,array['hr','admin']::text[]))
with check(public.has_organization_role(organization_id,array['hr','admin']::text[]));
create policy learning_enrollments_read_scope on public.learning_enrollments for select to authenticated
using(employee_id=public.current_employee_id() or public.can_manage_employee(employee_id)
  or public.has_organization_role(organization_id,array['hr','admin']::text[]));
create policy learning_enrollments_hr_write on public.learning_enrollments for all to authenticated
using(public.has_organization_role(organization_id,array['hr','admin']::text[]))
with check(public.has_organization_role(organization_id,array['hr','admin']::text[]));
create policy lesson_progress_read_scope on public.learning_lesson_progress for select to authenticated
using(exists(select 1 from public.learning_enrollments e where e.id=enrollment_id and
  (e.employee_id=public.current_employee_id() or public.can_manage_employee(e.employee_id)
   or public.has_organization_role(e.organization_id,array['hr','admin']::text[]))));

create policy internal_jobs_read on public.internal_job_postings for select to authenticated
using((status='published' and public.is_organization_member(organization_id))
  or public.has_organization_role(organization_id,array['hr','admin','recruiter']::text[]));
create policy internal_jobs_manage on public.internal_job_postings for all to authenticated
using(public.has_organization_role(organization_id,array['hr','admin','recruiter']::text[]))
with check(public.has_organization_role(organization_id,array['hr','admin','recruiter']::text[]));
create policy internal_applications_read_scope on public.internal_job_applications for select to authenticated
using(employee_id=public.current_employee_id() or public.has_organization_role(organization_id,array['hr','admin','recruiter']::text[]));
create policy internal_applications_insert_self on public.internal_job_applications for insert to authenticated
with check(employee_id=public.current_employee_id() and status='submitted' and exists(
 select 1 from public.internal_job_postings p where p.id=posting_id and p.status='published'
 and p.organization_id=internal_job_applications.organization_id));

create policy candidates_recruiter_read on public.recruiting_candidates for select to authenticated
using(public.has_organization_role(organization_id,array['hr','admin','recruiter']::text[]));
create policy candidates_recruiter_write on public.recruiting_candidates for all to authenticated
using(public.has_organization_role(organization_id,array['hr','admin','recruiter']::text[]))
with check(public.has_organization_role(organization_id,array['hr','admin','recruiter']::text[]));
create policy recruiting_apps_recruiter_read on public.recruiting_applications for select to authenticated
using(public.has_organization_role(organization_id,array['hr','admin','recruiter']::text[]));
create policy recruiting_apps_recruiter_write on public.recruiting_applications for all to authenticated
using(public.has_organization_role(organization_id,array['hr','admin','recruiter']::text[]))
with check(public.has_organization_role(organization_id,array['hr','admin','recruiter']::text[]));
create policy recruiting_stage_events_recruiter_read on public.recruiting_stage_events for select to authenticated
using(public.has_organization_role(organization_id,array['hr','admin','recruiter']::text[]));
create policy recruiting_stage_events_recruiter_write on public.recruiting_stage_events for insert to authenticated
with check(changed_by=public.current_employee_id() and public.has_organization_role(organization_id,array['hr','admin','recruiter']::text[]));
create policy interviews_recruiter_read on public.recruiting_interviews for select to authenticated
using(public.has_organization_role(organization_id,array['hr','admin','recruiter']::text[]));
create policy interviews_recruiter_write on public.recruiting_interviews for all to authenticated
using(public.has_organization_role(organization_id,array['hr','admin','recruiter']::text[]))
with check(public.has_organization_role(organization_id,array['hr','admin','recruiter']::text[]));
create policy offers_recruiter_read on public.recruiting_offers for select to authenticated
using(public.has_organization_role(organization_id,array['hr','admin','recruiter']::text[]));
create policy offers_recruiter_write on public.recruiting_offers for all to authenticated
using(public.has_organization_role(organization_id,array['hr','admin','recruiter']::text[]))
with check(public.has_organization_role(organization_id,array['hr','admin','recruiter']::text[]));

create view public.employee_turnover_monthly with (security_invoker=true) as
select e.organization_id,
  date_trunc('month',e.end_date::timestamp)::date as month,
  count(*)::integer as departures
from public.employees e
where e.employment_status='terminated' and e.end_date is not null
  and public.has_organization_role(e.organization_id,array['hr','admin']::text[])
group by e.organization_id,date_trunc('month',e.end_date::timestamp)::date;

-- Private documents live in Storage; the database keeps only file metadata.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('employee-documents','employee-documents',false,10485760,
  array['application/pdf','image/jpeg','image/png','application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

create policy employee_document_objects_read on storage.objects for select to authenticated
using(bucket_id='employee-documents' and exists(
  select 1 from public.employee_documents d where d.storage_key=name and
  ((d.employee_id=public.current_employee_id() and d.visibility='employee_and_hr')
    or public.has_organization_role(d.organization_id,array['hr','admin']::text[]))));
create policy employee_document_objects_insert on storage.objects for insert to authenticated
with check(bucket_id='employee-documents' and exists(
  select 1 from public.employee_documents d where d.storage_key=name
    and d.uploaded_by=public.current_employee_id()
    and (d.employee_id=public.current_employee_id()
      or public.has_organization_role(d.organization_id,array['hr','admin']::text[]))));
create policy employee_document_objects_update on storage.objects for update to authenticated
using(bucket_id='employee-documents' and exists(
  select 1 from public.employee_documents d where d.storage_key=name
    and public.has_organization_role(d.organization_id,array['hr','admin']::text[])))
with check(bucket_id='employee-documents' and exists(
  select 1 from public.employee_documents d where d.storage_key=name
    and public.has_organization_role(d.organization_id,array['hr','admin']::text[])));
create policy employee_document_objects_delete on storage.objects for delete to authenticated
using(bucket_id='employee-documents' and exists(
  select 1 from public.employee_documents d where d.storage_key=name
    and public.has_organization_role(d.organization_id,array['hr','admin']::text[])));

revoke all on table public.organizations,public.departments,public.work_locations,public.employees,
  public.employee_roles,public.employee_invitations,public.leave_types,public.time_off_requests,
  public.time_off_reviews,public.time_off_balance_entries,public.employee_time_off_balances,
  public.attendance_events,public.attendance_correction_requests,public.attendance_correction_reviews,
  public.work_schedules,public.employee_schedule_assignments,public.benefit_plans,
  public.employee_benefit_enrollments,public.benefit_change_requests,public.benefit_change_reviews,
  public.onboarding_templates,public.onboarding_template_tasks,public.employee_onboarding_tasks,
  public.employee_documents,public.employee_notifications,public.learning_courses,public.learning_lessons,
  public.learning_enrollments,public.learning_lesson_progress,public.internal_job_postings,
  public.internal_job_applications,public.recruiting_candidates,public.recruiting_applications,
  public.recruiting_stage_events,public.recruiting_interviews,public.recruiting_offers,
  public.employee_turnover_monthly from anon,public;

grant select on public.learning_courses,public.learning_lessons,public.learning_enrollments,
  public.learning_lesson_progress,public.internal_job_postings,public.internal_job_applications,
  public.recruiting_candidates,public.recruiting_applications,public.recruiting_stage_events,
  public.recruiting_interviews,public.recruiting_offers,public.employee_turnover_monthly to authenticated;
grant insert on public.internal_job_applications to authenticated;
grant insert,update,delete on public.learning_courses,public.learning_lessons,public.learning_enrollments,
  public.internal_job_postings,public.recruiting_candidates,
  public.recruiting_interviews,public.recruiting_offers to authenticated;
grant insert on public.recruiting_applications to authenticated;
