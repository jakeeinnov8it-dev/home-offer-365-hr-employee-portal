-- Normalized operational data for employee and HR workflows.

create table public.leave_types (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  name text not null, description text, is_active boolean not null default true,
  unique (organization_id, id), unique (organization_id, name)
);
create table public.time_off_requests (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  employee_id uuid not null, leave_type_id uuid not null, starts_on date not null, ends_on date not null,
  requested_days numeric(6,2) not null check (requested_days > 0), employee_note text,
  status text not null default 'pending' check (status in ('pending','approved','declined','withdrawn')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (ends_on >= starts_on), unique (organization_id, id),
  foreign key (organization_id, employee_id) references public.employees(organization_id,id) on delete cascade,
  foreign key (organization_id, leave_type_id) references public.leave_types(organization_id,id) on delete restrict
);
create index time_off_employee_history_idx on public.time_off_requests(employee_id, starts_on desc);
create index time_off_manager_queue_idx on public.time_off_requests(organization_id,created_at) where status='pending';
create trigger time_off_requests_set_updated_at before update on public.time_off_requests
for each row execute function public.set_updated_at();
create table public.time_off_reviews (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  request_id uuid not null, reviewer_id uuid not null references public.employees on delete restrict,
  decision text not null check (decision in ('approved','declined')), reason text, reviewed_at timestamptz not null default now(),
  check (decision <> 'declined' or length(trim(coalesce(reason,''))) > 0),
  foreign key (organization_id,request_id) references public.time_off_requests(organization_id,id) on delete cascade
);
create table public.time_off_balance_entries (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  employee_id uuid not null, leave_type_id uuid not null, request_id uuid,
  entry_type text not null check (entry_type in ('grant','adjustment','approved_request')),
  amount_days numeric(7,2) not null check (amount_days <> 0), note text,
  created_by uuid references public.employees on delete set null, created_at timestamptz not null default now(),
  unique(request_id),
  check ((entry_type='approved_request' and request_id is not null and amount_days<0)
      or (entry_type<>'approved_request' and request_id is null)),
  foreign key (organization_id,employee_id) references public.employees(organization_id,id) on delete cascade,
  foreign key (organization_id,leave_type_id) references public.leave_types(organization_id,id) on delete restrict,
  foreign key (organization_id,request_id) references public.time_off_requests(organization_id,id) on delete restrict
);
create index time_off_balance_employee_idx on public.time_off_balance_entries(employee_id,leave_type_id,created_at);

create table public.attendance_events (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  employee_id uuid not null, event_type text not null check (event_type in ('clock_in','break_start','break_end','clock_out')),
  occurred_at timestamptz not null default now(), recorded_at timestamptz not null default now(),
  source text not null default 'portal' check (source in ('portal','hr_entry','approved_correction')),
  foreign key (organization_id,employee_id) references public.employees(organization_id,id) on delete cascade
);
create index attendance_employee_history_idx on public.attendance_events(employee_id,occurred_at desc);
create table public.attendance_correction_requests (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  employee_id uuid not null, work_date date not null, proposed_clock_in timestamptz not null,
  proposed_clock_out timestamptz not null, break_minutes integer not null default 0 check (break_minutes>=0),
  employee_reason text not null check (length(trim(employee_reason)) between 1 and 1000),
  status text not null default 'pending' check (status in ('pending','approved','declined','withdrawn')),
  created_at timestamptz not null default now(), check (proposed_clock_out>proposed_clock_in), unique(organization_id,id),
  foreign key (organization_id,employee_id) references public.employees(organization_id,id) on delete cascade
);
create index attendance_correction_queue_idx on public.attendance_correction_requests(organization_id,work_date)
  where status='pending';
create table public.attendance_correction_reviews (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  request_id uuid not null, reviewer_id uuid not null references public.employees on delete restrict,
  decision text not null check (decision in ('approved','declined')), reason text, reviewed_at timestamptz not null default now(),
  check (decision <> 'declined' or length(trim(coalesce(reason,'')))>0),
  foreign key (organization_id,request_id) references public.attendance_correction_requests(organization_id,id) on delete cascade
);
create table public.work_schedules (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  name text not null, timezone text not null, weekday smallint not null check (weekday between 0 and 6),
  starts_at time not null, ends_at time not null, effective_from date not null, effective_to date,
  unique(organization_id,id), check (starts_at<>ends_at), check (effective_to is null or effective_to>=effective_from)
);
create table public.employee_schedule_assignments (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  employee_id uuid not null, schedule_id uuid not null, effective_from date not null, effective_to date,
  assigned_by uuid references public.employees on delete set null,
  check (effective_to is null or effective_to>=effective_from),
  foreign key (organization_id,employee_id) references public.employees(organization_id,id) on delete cascade,
  foreign key (organization_id,schedule_id) references public.work_schedules(organization_id,id) on delete cascade
);

create table public.benefit_plans (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  name text not null, category text not null, provider_name text, summary text, is_active boolean not null default true,
  unique(organization_id,id), unique(organization_id,name)
);
create table public.employee_benefit_enrollments (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  employee_id uuid not null, benefit_plan_id uuid not null, coverage_tier text not null,
  status text not null default 'active' check(status in ('active','pending','ended')),
  starts_on date not null, ends_on date, unique(organization_id,id), unique(organization_id,id,employee_id,benefit_plan_id),
  check(ends_on is null or ends_on>=starts_on),
  foreign key (organization_id,employee_id) references public.employees(organization_id,id) on delete cascade,
  foreign key (organization_id,benefit_plan_id) references public.benefit_plans(organization_id,id) on delete restrict
);
create table public.benefit_change_requests (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  employee_id uuid not null, benefit_plan_id uuid not null, enrollment_id uuid, requested_tier text not null,
  reason text not null check(length(trim(reason)) between 1 and 1000),
  status text not null default 'pending' check(status in ('pending','approved','declined','withdrawn')),
  created_at timestamptz not null default now(), unique(organization_id,id),
  foreign key (organization_id,employee_id) references public.employees(organization_id,id) on delete cascade,
  foreign key (organization_id,benefit_plan_id) references public.benefit_plans(organization_id,id) on delete restrict,
  foreign key (organization_id,enrollment_id,employee_id,benefit_plan_id)
    references public.employee_benefit_enrollments(organization_id,id,employee_id,benefit_plan_id)
    on delete set null (enrollment_id)
);
create table public.benefit_change_reviews (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  request_id uuid not null, reviewer_id uuid not null references public.employees on delete restrict,
  decision text not null check(decision in ('approved','declined')), reason text, reviewed_at timestamptz not null default now(),
  check(decision <> 'declined' or length(trim(coalesce(reason,'')))>0),
  foreign key (organization_id,request_id) references public.benefit_change_requests(organization_id,id) on delete cascade
);

create table public.onboarding_templates (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  name text not null, employment_type text, is_active boolean not null default true,
  created_by uuid references public.employees on delete set null, unique(organization_id,id)
);
create table public.onboarding_template_tasks (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  template_id uuid not null, title text not null, instructions text,
  owner_role text not null default 'employee' check(owner_role in ('employee','manager','hr')),
  days_from_start integer not null default 0 check(days_from_start>=0), sort_order integer not null default 0,
  unique(organization_id,id),
  foreign key (organization_id,template_id) references public.onboarding_templates(organization_id,id) on delete cascade
);
create table public.employee_onboarding_tasks (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  employee_id uuid not null, template_task_id uuid, title text not null, instructions text,
  owner_role text not null check(owner_role in ('employee','manager','hr')), due_on date,
  status text not null default 'pending' check(status in ('pending','completed','waived')),
  completed_at timestamptz, assigned_by uuid references public.employees on delete set null, unique(organization_id,id),
  foreign key (organization_id,employee_id) references public.employees(organization_id,id) on delete cascade,
  foreign key (organization_id,template_task_id) references public.onboarding_template_tasks(organization_id,id) on delete set null (template_task_id)
);
create index onboarding_tasks_employee_idx on public.employee_onboarding_tasks(employee_id,status,due_on);

create table public.employee_documents (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  employee_id uuid not null, document_type text not null, file_name text not null, storage_key text not null unique,
  content_type text not null, file_size_bytes bigint not null check(file_size_bytes between 1 and 10485760),
  visibility text not null default 'employee_and_hr' check(visibility in ('employee_and_hr','hr_only')),
  uploaded_by uuid not null references public.employees on delete restrict, created_at timestamptz not null default now(),
  foreign key (organization_id,employee_id) references public.employees(organization_id,id) on delete cascade
);
create table public.employee_notifications (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
  employee_id uuid not null, title text not null, message text not null, category text not null,
  resource_type text, resource_id uuid, read_at timestamptz, created_at timestamptz not null default now(),
  foreign key (organization_id,employee_id) references public.employees(organization_id,id) on delete cascade
);
create index employee_notifications_unread_idx on public.employee_notifications(employee_id,created_at desc) where read_at is null;

-- All workflow mutations that affect balances or reviews are atomic RPCs.
create or replace function public.decide_time_off_request(target_id uuid, decision text, reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.time_off_requests%rowtype; actor uuid := public.current_employee_id();
begin
  if actor is null or decision not in ('approved','declined') then raise exception 'An active reviewer and valid decision are required'; end if;
  if decision='declined' and length(pg_catalog.btrim(coalesce(reason,'')))=0 then raise exception 'A decline reason is required'; end if;
  select * into r from public.time_off_requests where id=target_id for update;
  if not found or not public.can_manage_employee(r.employee_id) then raise exception 'You cannot review this request'; end if;
  if r.status<>'pending' then raise exception 'This request has already been reviewed'; end if;
  update public.time_off_requests set status=decision where id=target_id;
  insert into public.time_off_reviews(organization_id,request_id,reviewer_id,decision,reason)
    values(r.organization_id,r.id,actor,decision,nullif(pg_catalog.btrim(reason),''));
  if decision='approved' then
    insert into public.time_off_balance_entries(organization_id,employee_id,leave_type_id,request_id,entry_type,amount_days,created_by)
      values(r.organization_id,r.employee_id,r.leave_type_id,r.id,'approved_request',-r.requested_days,actor);
  end if;
end $$;

create or replace function public.withdraw_time_off_request(target_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.time_off_requests set status='withdrawn'
  where id=target_id and employee_id=public.current_employee_id() and status='pending';
  if not found then raise exception 'Only your pending requests can be withdrawn'; end if;
end $$;

create or replace function public.record_attendance_event(event_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid:=public.current_employee_id(); org uuid:=public.current_organization_id(); last_name text; result_id uuid;
begin
  if actor is null then raise exception 'An active employee session is required'; end if;
  if event_name not in ('clock_in','break_start','break_end','clock_out') then raise exception 'Unknown attendance action'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,0));
  select event_type into last_name from public.attendance_events where employee_id=actor order by occurred_at desc,recorded_at desc limit 1;
  if event_name='clock_in' and last_name is distinct from 'clock_out' then raise exception 'Clock out before starting another shift'; end if;
  if event_name='break_start' and (last_name is null or last_name not in ('clock_in','break_end')) then raise exception 'A shift must be active to start a break'; end if;
  if event_name='break_end' and last_name is distinct from 'break_start' then raise exception 'There is no active break'; end if;
  if event_name='clock_out' and (last_name is null or last_name not in ('clock_in','break_end')) then raise exception 'A shift must be active to clock out'; end if;
  insert into public.attendance_events(organization_id,employee_id,event_type) values(org,actor,event_name) returning id into result_id;
  return result_id;
end $$;

create or replace function public.complete_onboarding_task(target_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare task_row public.employee_onboarding_tasks%rowtype;
begin
  select * into task_row from public.employee_onboarding_tasks where id=target_id for update;
  if not found or task_row.status<>'pending' then raise exception 'This task is no longer pending'; end if;
  if not (
    (task_row.owner_role='employee' and task_row.employee_id=public.current_employee_id())
    or (task_row.owner_role='manager' and public.can_manage_employee(task_row.employee_id))
    or (task_row.owner_role='hr' and public.has_organization_role(task_row.organization_id,array['hr','admin']::text[]))
  ) then raise exception 'This task cannot be completed by this account'; end if;
  update public.employee_onboarding_tasks set status='completed',completed_at=pg_catalog.now() where id=target_id;
end $$;

create or replace function public.review_benefit_change(target_id uuid, decision text, reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.benefit_change_requests%rowtype; actor uuid:=public.current_employee_id();
begin
  if actor is null or decision not in ('approved','declined') then raise exception 'An HR reviewer and valid decision are required'; end if;
  select * into r from public.benefit_change_requests where id=target_id for update;
  if not found or not public.has_organization_role(r.organization_id,array['hr','admin']::text[]) then raise exception 'You cannot review this benefit change'; end if;
  if r.status<>'pending' then raise exception 'This benefit change has already been reviewed'; end if;
  if decision='declined' and length(pg_catalog.btrim(coalesce(reason,'')))=0 then raise exception 'A decline reason is required'; end if;
  update public.benefit_change_requests set status=decision where id=target_id;
  insert into public.benefit_change_reviews(organization_id,request_id,reviewer_id,decision,reason)
    values(r.organization_id,r.id,actor,decision,nullif(pg_catalog.btrim(reason),''));
  if decision='approved' then
    if r.enrollment_id is null then
      insert into public.employee_benefit_enrollments(organization_id,employee_id,benefit_plan_id,coverage_tier,starts_on)
      values(r.organization_id,r.employee_id,r.benefit_plan_id,r.requested_tier,current_date);
    else
      update public.employee_benefit_enrollments set coverage_tier=r.requested_tier where id=r.enrollment_id;
    end if;
  end if;
end $$;

create or replace function public.review_attendance_correction(target_id uuid, decision text, reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.attendance_correction_requests%rowtype; actor uuid:=public.current_employee_id();
begin
  if actor is null or decision not in ('approved','declined') then raise exception 'A reviewer and valid decision are required'; end if;
  select * into r from public.attendance_correction_requests where id=target_id for update;
  if not found or not public.can_manage_employee(r.employee_id) then raise exception 'You cannot review this correction'; end if;
  if r.status<>'pending' then raise exception 'This correction has already been reviewed'; end if;
  if decision='declined' and length(pg_catalog.btrim(coalesce(reason,'')))=0 then raise exception 'A decline reason is required'; end if;
  update public.attendance_correction_requests set status=decision where id=target_id;
  insert into public.attendance_correction_reviews(organization_id,request_id,reviewer_id,decision,reason)
    values(r.organization_id,r.id,actor,decision,nullif(pg_catalog.btrim(reason),''));
end $$;

create or replace function public.mark_notification_read(target_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.employee_notifications set read_at=coalesce(read_at,pg_catalog.now())
  where id=target_id and employee_id=public.current_employee_id();
  if not found then raise exception 'Notification not found'; end if;
end $$;

revoke all on function public.decide_time_off_request(uuid,text,text), public.withdraw_time_off_request(uuid),
  public.record_attendance_event(text), public.complete_onboarding_task(uuid), public.mark_notification_read(uuid),
  public.review_benefit_change(uuid,text,text), public.review_attendance_correction(uuid,text,text) from public,anon;
grant execute on function public.decide_time_off_request(uuid,text,text), public.withdraw_time_off_request(uuid),
  public.record_attendance_event(text), public.complete_onboarding_task(uuid), public.mark_notification_read(uuid),
  public.review_benefit_change(uuid,text,text), public.review_attendance_correction(uuid,text,text) to authenticated;

alter table public.leave_types enable row level security;
alter table public.time_off_requests enable row level security;
alter table public.time_off_reviews enable row level security;
alter table public.time_off_balance_entries enable row level security;
alter table public.attendance_events enable row level security;
alter table public.attendance_correction_requests enable row level security;
alter table public.attendance_correction_reviews enable row level security;
alter table public.work_schedules enable row level security;
alter table public.employee_schedule_assignments enable row level security;
alter table public.benefit_plans enable row level security;
alter table public.employee_benefit_enrollments enable row level security;
alter table public.benefit_change_requests enable row level security;
alter table public.benefit_change_reviews enable row level security;
alter table public.onboarding_templates enable row level security;
alter table public.onboarding_template_tasks enable row level security;
alter table public.employee_onboarding_tasks enable row level security;
alter table public.employee_documents enable row level security;
alter table public.employee_notifications enable row level security;

create policy leave_types_member_read on public.leave_types for select to authenticated
using(public.is_organization_member(organization_id));
create policy leave_types_hr_write on public.leave_types for all to authenticated
using(public.has_organization_role(organization_id,array['hr','admin']::text[]))
with check(public.has_organization_role(organization_id,array['hr','admin']::text[]));
create policy time_off_request_read_scope on public.time_off_requests for select to authenticated
using(employee_id=public.current_employee_id() or public.can_manage_employee(employee_id));
create policy time_off_request_insert_self on public.time_off_requests for insert to authenticated
with check(employee_id=public.current_employee_id() and organization_id=public.current_organization_id() and status='pending');
create policy time_off_review_read_scope on public.time_off_reviews for select to authenticated
using(public.has_organization_role(organization_id,array['hr','admin']::text[]) or exists(
  select 1 from public.time_off_requests r where r.id=request_id and
  (r.employee_id=public.current_employee_id() or public.can_manage_employee(r.employee_id))));
create policy time_off_balance_read_scope on public.time_off_balance_entries for select to authenticated
using(employee_id=public.current_employee_id() or public.can_manage_employee(employee_id));
create policy time_off_balance_grant_hr on public.time_off_balance_entries for insert to authenticated
with check(public.has_organization_role(organization_id,array['hr','admin']::text[]) and entry_type in ('grant','adjustment') and request_id is null);

create policy attendance_read_scope on public.attendance_events for select to authenticated
using(employee_id=public.current_employee_id() or public.can_manage_employee(employee_id));
create policy correction_read_scope on public.attendance_correction_requests for select to authenticated
using(employee_id=public.current_employee_id() or public.can_manage_employee(employee_id));
create policy correction_insert_self on public.attendance_correction_requests for insert to authenticated
with check(employee_id=public.current_employee_id() and organization_id=public.current_organization_id() and status='pending');
create policy correction_reviews_read_scope on public.attendance_correction_reviews for select to authenticated
using(public.has_organization_role(organization_id,array['hr','admin']::text[]) or exists(
  select 1 from public.attendance_correction_requests r where r.id=request_id and
  (r.employee_id=public.current_employee_id() or public.can_manage_employee(r.employee_id))));
create policy schedules_read_member on public.work_schedules for select to authenticated
using(public.is_organization_member(organization_id));
create policy schedules_hr_write on public.work_schedules for all to authenticated
using(public.has_organization_role(organization_id,array['hr','admin']::text[]))
with check(public.has_organization_role(organization_id,array['hr','admin']::text[]));
create policy schedule_assignments_read_scope on public.employee_schedule_assignments for select to authenticated
using(employee_id=public.current_employee_id() or public.can_manage_employee(employee_id));
create policy schedule_assignments_hr_write on public.employee_schedule_assignments for all to authenticated
using(public.has_organization_role(organization_id,array['hr','admin']::text[]))
with check(public.has_organization_role(organization_id,array['hr','admin']::text[]));

create policy benefit_plans_member_read on public.benefit_plans for select to authenticated
using(public.is_organization_member(organization_id));
create policy benefit_plans_hr_write on public.benefit_plans for all to authenticated
using(public.has_organization_role(organization_id,array['hr','admin']::text[]))
with check(public.has_organization_role(organization_id,array['hr','admin']::text[]));
create policy benefit_enrollment_read_scope on public.employee_benefit_enrollments for select to authenticated
using(employee_id=public.current_employee_id() or public.can_manage_employee(employee_id));
create policy benefit_enrollment_hr_write on public.employee_benefit_enrollments for all to authenticated
using(public.has_organization_role(organization_id,array['hr','admin']::text[]))
with check(public.has_organization_role(organization_id,array['hr','admin']::text[]));
create policy benefit_request_read_scope on public.benefit_change_requests for select to authenticated
using(employee_id=public.current_employee_id() or public.has_organization_role(organization_id,array['hr','admin']::text[]));
create policy benefit_request_insert_self on public.benefit_change_requests for insert to authenticated
with check(employee_id=public.current_employee_id() and organization_id=public.current_organization_id() and status='pending');
create policy benefit_reviews_read_scope on public.benefit_change_reviews for select to authenticated
using(public.has_organization_role(organization_id,array['hr','admin']::text[]) or exists(
 select 1 from public.benefit_change_requests r where r.id=request_id and r.employee_id=public.current_employee_id()));

create policy onboarding_templates_member_read on public.onboarding_templates for select to authenticated
using(public.is_organization_member(organization_id));
create policy onboarding_templates_hr_write on public.onboarding_templates for all to authenticated
using(public.has_organization_role(organization_id,array['hr','admin']::text[]))
with check(public.has_organization_role(organization_id,array['hr','admin']::text[]));
create policy onboarding_template_tasks_member_read on public.onboarding_template_tasks for select to authenticated
using(public.is_organization_member(organization_id));
create policy onboarding_template_tasks_hr_write on public.onboarding_template_tasks for all to authenticated
using(public.has_organization_role(organization_id,array['hr','admin']::text[]))
with check(public.has_organization_role(organization_id,array['hr','admin']::text[]));
create policy onboarding_tasks_read_scope on public.employee_onboarding_tasks for select to authenticated
using(employee_id=public.current_employee_id() or public.can_manage_employee(employee_id));
create policy onboarding_tasks_hr_write on public.employee_onboarding_tasks for all to authenticated
using(public.has_organization_role(organization_id,array['hr','admin']::text[]))
with check(public.has_organization_role(organization_id,array['hr','admin']::text[]));

create policy documents_read_scope on public.employee_documents for select to authenticated
using((employee_id=public.current_employee_id() and visibility='employee_and_hr')
  or public.has_organization_role(organization_id,array['hr','admin']::text[]));
create policy documents_insert_scope on public.employee_documents for insert to authenticated
with check(uploaded_by=public.current_employee_id() and
  (employee_id=public.current_employee_id() or public.has_organization_role(organization_id,array['hr','admin']::text[])));
create policy documents_hr_update on public.employee_documents for update to authenticated
using(public.has_organization_role(organization_id,array['hr','admin']::text[]))
with check(public.has_organization_role(organization_id,array['hr','admin']::text[]));
create policy documents_hr_delete on public.employee_documents for delete to authenticated
using(public.has_organization_role(organization_id,array['hr','admin']::text[]));
create policy notifications_read_self on public.employee_notifications for select to authenticated
using(employee_id=public.current_employee_id());

create view public.employee_time_off_balances with (security_invoker=true) as
select organization_id,employee_id,leave_type_id,sum(amount_days)::numeric(8,2) as available_days
from public.time_off_balance_entries
group by organization_id,employee_id,leave_type_id;

grant select on public.leave_types,public.time_off_requests,public.time_off_reviews,public.time_off_balance_entries,
  public.attendance_events,public.attendance_correction_requests,public.attendance_correction_reviews,
  public.work_schedules,public.employee_schedule_assignments,public.benefit_plans,public.employee_benefit_enrollments,
  public.benefit_change_requests,public.benefit_change_reviews,public.onboarding_templates,
  public.onboarding_template_tasks,public.employee_onboarding_tasks,public.employee_documents,
  public.employee_notifications,public.employee_time_off_balances to authenticated;
grant insert on public.time_off_requests,public.attendance_correction_requests,public.benefit_change_requests,
  public.employee_documents to authenticated;
grant insert,update,delete on public.leave_types,public.work_schedules,public.employee_schedule_assignments,
  public.benefit_plans,public.employee_benefit_enrollments,public.onboarding_templates,
  public.onboarding_template_tasks,public.employee_onboarding_tasks,public.employee_documents to authenticated;
