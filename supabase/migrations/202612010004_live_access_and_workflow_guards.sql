-- Live employee provisioning and transaction-safe workflow guards.
begin;

create table public.employee_preferences (
  employee_id uuid primary key references public.employees on delete cascade,
  email_updates boolean not null default true
);
alter table public.employee_preferences enable row level security;
create policy preferences_self on public.employee_preferences for all to authenticated
using(employee_id=public.current_employee_id()) with check(employee_id=public.current_employee_id());
revoke all on public.employee_preferences from public,anon,authenticated;
grant select,insert,update on public.employee_preferences to authenticated;

alter table public.onboarding_template_tasks drop constraint onboarding_template_tasks_learning_lesson_id_fkey;
alter table public.onboarding_template_tasks add foreign key(organization_id,learning_lesson_id)
references public.learning_lessons(organization_id,id) on delete set null(learning_lesson_id);
alter table public.employee_onboarding_tasks drop constraint employee_onboarding_tasks_learning_lesson_id_fkey;
alter table public.employee_onboarding_tasks add foreign key(organization_id,learning_lesson_id)
references public.learning_lessons(organization_id,id) on delete set null(learning_lesson_id);

drop policy benefit_enrollment_read_scope on public.employee_benefit_enrollments;
create policy benefit_enrollment_read_scope on public.employee_benefit_enrollments for select to authenticated
using(employee_id=public.current_employee_id() or public.has_organization_role(organization_id,array['hr','admin']));

alter table public.attendance_correction_requests add constraint correction_break_within_shift
check(break_minutes < extract(epoch from(proposed_clock_out-proposed_clock_in))/60);

create function public.notify_employee_status_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.status is distinct from new.status then
 insert into public.employee_notifications(organization_id,employee_id,title,message,category,resource_type,resource_id)
 values(new.organization_id,new.employee_id,'Request update','Your '||tg_argv[0]||' status is now '||new.status,tg_argv[0],tg_table_name,new.id);
 end if;
 return new;
end $$;
create trigger benefit_status_notification after update of status on public.benefit_change_requests for each row execute function public.notify_employee_status_change('benefits');
create trigger correction_status_notification after update of status on public.attendance_correction_requests for each row execute function public.notify_employee_status_change('attendance');
create trigger internal_application_status_notification after update of status on public.internal_job_applications for each row execute function public.notify_employee_status_change('internal-jobs');
revoke all on function public.notify_employee_status_change() from public,anon,authenticated;

create function public.notify_accepted_offer() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='accepted' and old.status is distinct from new.status then
 insert into public.employee_notifications(organization_id,employee_id,title,message,category,resource_type,resource_id)
 select new.organization_id,e.id,'Accepted offer','An offer was accepted. Review the candidate and create their employee account when approved.','recruiting','recruiting_offers',new.id
 from public.employees e where e.organization_id=new.organization_id and e.employment_status in ('active','leave')
 and exists(select 1 from public.employee_roles r where r.employee_id=e.id and r.role in ('hr','admin'));
 end if;
 return new;
end $$;
create trigger accepted_offer_notification after update of status on public.recruiting_offers for each row execute function public.notify_accepted_offer();
revoke all on function public.notify_accepted_offer() from public,anon,authenticated;

-- All employee identity linking and role replacement go through guarded functions.
revoke insert,update,delete,truncate,references,trigger on public.employees from authenticated;
revoke insert,update,delete,truncate,references,trigger on public.employee_roles from authenticated;
revoke update,delete on public.recruiting_applications from authenticated;
revoke insert,update,delete on public.recruiting_stage_events from authenticated;

-- Supabase projects can auto-grant API privileges on newly created tables.
-- TRUNCATE bypasses RLS and must never be exposed to the application role.
do $$ declare relation record; begin
 for relation in select c.relname from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relrowsecurity loop
 execute pg_catalog.format('revoke truncate, references, trigger on public.%I from authenticated',relation.relname);
 end loop;
end $$;
create function public.provision_employee(
  given_name text, family_name text, email_address text, number_value text,
  title_value text, assigned_roles text[], manager_value uuid default null,
  department_value uuid default null, location_value uuid default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare org uuid:=public.current_organization_id(); result uuid;
begin
  if not public.has_organization_role(org,array['hr','admin']) then raise exception 'HR access is required'; end if;
  if assigned_roles is null or cardinality(assigned_roles)=0 or not assigned_roles <@ array['employee','manager','hr','recruiter']::text[] then
    raise exception 'Choose valid employee roles; system administrator is reserved for operator setup';
  end if;
  insert into public.employees(organization_id,first_name,last_name,work_email,employee_number,job_title,manager_id,department_id,location_id)
  values(org,given_name,family_name,lower(email_address),number_value,title_value,manager_value,department_value,location_value) returning id into result;
  insert into public.employee_roles(organization_id,employee_id,role)
  select org,result,unnest(array(select distinct unnest(assigned_roles || array['employee'])));
  return result;
end $$;

create function public.manage_employee(target_id uuid, title_value text, manager_value uuid,
  department_value uuid, location_value uuid, status_value text, assigned_roles text[])
returns void language plpgsql security definer set search_path='' as $$
declare org uuid:=public.current_organization_id();
begin
  if not public.has_organization_role(org,array['hr','admin']) then raise exception 'HR access is required'; end if;
  if target_id=public.current_employee_id() then raise exception 'Ask another HR administrator to change your access'; end if;
  if exists(select 1 from public.employee_roles where employee_id=target_id and role='admin') then raise exception 'System administrator changes require operator setup'; end if;
  if assigned_roles is null or cardinality(assigned_roles)=0 or not assigned_roles <@ array['employee','manager','hr','recruiter']::text[] then raise exception 'Choose valid roles'; end if;
  if status_value not in ('active','leave','terminated','invited') then raise exception 'Invalid employment status'; end if;
  update public.employees set job_title=title_value,manager_id=manager_value,department_id=department_value,
    location_id=location_value,employment_status=status_value,
    end_date=case when status_value='terminated' then current_date else null end
    where id=target_id and organization_id=org;
  if not found then raise exception 'Employee not found'; end if;
  delete from public.employee_roles where employee_id=target_id and role<>'admin';
  insert into public.employee_roles(organization_id,employee_id,role)
    select org,target_id,unnest(array(select distinct unnest(assigned_roles || array['employee'])));
end $$;

-- Called with the verified Auth user's session after choosing their password.
create function public.activate_my_employee_account() returns void language plpgsql security definer set search_path='' as $$
begin
  update public.employees set employment_status='active'
    where auth_user_id=(select auth.uid()) and employment_status='invited';
end $$;

create or replace function public.can_manage_employee(target_employee_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.employees target
 where target.id=target_employee_id and target.id<>public.current_employee_id()
 and target.organization_id=public.current_organization_id()
 and ((target.manager_id=public.current_employee_id() and public.has_organization_role(target.organization_id,array['manager']))
 or public.has_organization_role(target.organization_id,array['hr','admin'])))
$$;

create function public.submit_time_off(type_id uuid, first_day date, last_day date, note_value text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.current_employee_id(); org uuid:=public.current_organization_id(); days numeric; result uuid;
begin
  if actor is null then raise exception 'Active employee access required'; end if;
  if first_day is null or last_day is null or first_day<current_date or last_day<first_day or last_day-first_day>365 then raise exception 'Choose a valid future date range up to one year'; end if;
  if not exists(select 1 from public.leave_types where id=type_id and organization_id=org and is_active) then raise exception 'Choose an active leave type'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,1));
  select count(*) into days from pg_catalog.generate_series(first_day::timestamp,last_day::timestamp,'1 day') d where extract(isodow from d)<6;
  if days=0 then raise exception 'Choose at least one working weekday'; end if;
  if exists(select 1 from public.time_off_requests where employee_id=actor and status in ('pending','approved') and starts_on<=last_day and ends_on>=first_day) then raise exception 'These dates overlap another request'; end if;
  if days>coalesce((select sum(amount_days) from public.time_off_balance_entries where employee_id=actor and leave_type_id=type_id),0) then raise exception 'Insufficient available leave'; end if;
  insert into public.time_off_requests(organization_id,employee_id,leave_type_id,starts_on,ends_on,requested_days,employee_note)
  values(org,actor,type_id,first_day,last_day,days,left(note_value,2000)) returning id into result;
  return result;
end $$;
revoke insert on public.time_off_requests from authenticated;

create or replace function public.decide_time_off_request(target_id uuid, decision text, reason text default null)
returns void language plpgsql security definer set search_path='' as $$
declare r public.time_off_requests%rowtype; actor uuid:=public.current_employee_id();
begin
 if actor is null or decision is null or decision not in ('approved','declined') then raise exception 'Valid reviewer and decision required'; end if;
 if decision='declined' and length(pg_catalog.btrim(coalesce(reason,'')))=0 then raise exception 'A decline reason is required'; end if;
 select * into r from public.time_off_requests where id=target_id for update;
 if not found or not public.can_manage_employee(r.employee_id) then raise exception 'You cannot review this request'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(r.employee_id::text,1));
 if r.status<>'pending' then raise exception 'This request has already been reviewed'; end if;
 if decision='approved' and r.requested_days>coalesce((select sum(amount_days) from public.time_off_balance_entries where employee_id=r.employee_id and leave_type_id=r.leave_type_id),0) then raise exception 'Insufficient remaining leave'; end if;
 update public.time_off_requests set status=decision where id=target_id;
 insert into public.time_off_reviews(organization_id,request_id,reviewer_id,decision,reason) values(r.organization_id,r.id,actor,decision,nullif(pg_catalog.btrim(reason),''));
 if decision='approved' then
 insert into public.time_off_balance_entries(organization_id,employee_id,leave_type_id,request_id,entry_type,amount_days,created_by)
 values(r.organization_id,r.employee_id,r.leave_type_id,r.id,'approved_request',-r.requested_days,actor);
 end if;
 insert into public.employee_notifications(organization_id,employee_id,title,message,category,resource_type,resource_id)
 values(r.organization_id,r.employee_id,'Time-off decision','Your request was '||decision,'time-off','time_off_requests',r.id);
end $$;

-- A brand-new employee must be able to clock in without a previous punch.
create or replace function public.record_attendance_event(event_name text)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.current_employee_id(); org uuid:=public.current_organization_id(); last_event text; result uuid;
begin
 if actor is null then raise exception 'Active employee access required'; end if;
 if event_name is null or event_name not in ('clock_in','break_start','break_end','clock_out') then raise exception 'Invalid attendance action'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,0));
 select event_type into last_event from public.attendance_events where employee_id=actor order by occurred_at desc,recorded_at desc limit 1;
 if event_name='clock_in' and last_event is not null and last_event<>'clock_out' then raise exception 'Clock out before starting another shift'; end if;
 if event_name='break_start' and (last_event is null or last_event not in ('clock_in','break_end')) then raise exception 'An active shift is required'; end if;
 if event_name='break_end' and last_event is distinct from 'break_start' then raise exception 'No active break'; end if;
 if event_name='clock_out' and (last_event is null or last_event not in ('clock_in','break_end')) then raise exception 'End your break before clocking out'; end if;
 insert into public.attendance_events(organization_id,employee_id,event_type) values(org,actor,event_name) returning id into result;
 return result;
end $$;

create function public.apply_internal_job(posting uuid, statement text) returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.current_employee_id(); org uuid:=public.current_organization_id();
begin
 if actor is null or not exists(select 1 from public.internal_job_postings where id=posting and organization_id=org and status='published' and (closes_at is null or closes_at>now())) then raise exception 'This job is not open for applications'; end if;
 insert into public.internal_job_applications(organization_id,posting_id,employee_id,cover_note) values(org,posting,actor,left(statement,4000));
end $$;
revoke insert on public.internal_job_applications from authenticated;
create function public.set_internal_application_status(target uuid, new_status text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.has_organization_role(public.current_organization_id(),array['hr','admin','recruiter']) then raise exception 'Recruiting access required'; end if;
 if new_status not in ('reviewing','interview','offered','declined') then raise exception 'Invalid status'; end if;
 update public.internal_job_applications set status=new_status where id=target and organization_id=public.current_organization_id();
 if not found then raise exception 'Application not found'; end if;
end $$;

create function public.enroll_in_course(course uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if public.current_employee_id() is null or not exists(select 1 from public.learning_courses where id=course and organization_id=public.current_organization_id() and is_published) then raise exception 'Course unavailable'; end if;
 insert into public.learning_enrollments(organization_id,course_id,employee_id) values(public.current_organization_id(),course,public.current_employee_id()) on conflict(course_id,employee_id) do nothing;
end $$;

-- Every new function is private until granted below.
revoke all on function public.provision_employee(text,text,text,text,text,text[],uuid,uuid,uuid),
public.manage_employee(uuid,text,uuid,uuid,uuid,text,text[]),public.activate_my_employee_account(),
public.submit_time_off(uuid,date,date,text),public.apply_internal_job(uuid,text),
public.set_internal_application_status(uuid,text),public.enroll_in_course(uuid) from public,anon;
grant execute on function public.provision_employee(text,text,text,text,text,text[],uuid,uuid,uuid),
public.manage_employee(uuid,text,uuid,uuid,uuid,text,text[]),public.activate_my_employee_account(),
public.submit_time_off(uuid,date,date,text),public.apply_internal_job(uuid,text),
public.set_internal_application_status(uuid,text),public.enroll_in_course(uuid) to authenticated;
create function public.adjust_leave_balance(target_employee uuid,type_id uuid,days_value numeric,reason_value text)
returns void language plpgsql security definer set search_path='' as $$
declare org uuid:=public.current_organization_id();
begin
 if not public.has_organization_role(org,array['hr','admin']) then raise exception 'HR access required'; end if;
 if days_value is null or days_value=0 or abs(days_value)>99999 or length(pg_catalog.btrim(coalesce(reason_value,'')))=0 then raise exception 'Provide nonzero days and an adjustment reason'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(target_employee::text,1));
 insert into public.time_off_balance_entries(organization_id,employee_id,leave_type_id,entry_type,amount_days,note,created_by)
 values(org,target_employee,type_id,'adjustment',days_value,reason_value,public.current_employee_id());
end $$;
revoke insert on public.time_off_balance_entries from authenticated;

create function public.assign_onboarding_template(template_value uuid,employee_value uuid,start_value date)
returns void language plpgsql security definer set search_path='' as $$
declare org uuid:=public.current_organization_id();
begin
 if not public.has_organization_role(org,array['hr','admin']) then raise exception 'HR access required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(employee_value::text,2));
 if not exists(select 1 from public.employees where id=employee_value and organization_id=org) or not exists(select 1 from public.onboarding_templates where id=template_value and organization_id=org and is_active) then raise exception 'Choose an employee and active template in your organization'; end if;
 insert into public.employee_onboarding_tasks(organization_id,employee_id,template_task_id,title,instructions,owner_role,due_on,assigned_by,learning_lesson_id)
 select org,employee_value,t.id,t.title,t.instructions,t.owner_role,start_value+t.days_from_start,public.current_employee_id(),t.learning_lesson_id
 from public.onboarding_template_tasks t where t.template_id=template_value
 and not exists(select 1 from public.employee_onboarding_tasks old where old.employee_id=employee_value and old.template_task_id=t.id);
end $$;

create function public.discard_failed_document(target uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 delete from public.employee_documents d where d.id=target and d.uploaded_by=public.current_employee_id()
 and not exists(select 1 from storage.objects o where o.bucket_id='employee-documents' and o.name=d.storage_key);
end $$;

create or replace function public.complete_onboarding_task(target_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare t public.employee_onboarding_tasks%rowtype; actor uuid:=public.current_employee_id();
begin
 if actor is null then raise exception 'Active employee access required'; end if;
 select * into t from public.employee_onboarding_tasks where id=target_id for update;
 if not found or t.status<>'pending' then raise exception 'Task is no longer pending'; end if;
 if not coalesce((t.owner_role='employee' and t.employee_id=actor)
 or (t.owner_role='manager' and public.can_manage_employee(t.employee_id))
 or (t.owner_role='hr' and public.has_organization_role(t.organization_id,array['hr','admin'])),false) then raise exception 'You cannot complete this task'; end if;
 if t.learning_lesson_id is not null then raise exception 'Complete the linked Academy lesson first'; end if;
 update public.employee_onboarding_tasks set status='completed',completed_at=now() where id=target_id;
end $$;

create or replace function public.complete_learning_lesson(target_enrollment_id uuid,target_lesson_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare e public.learning_enrollments%rowtype; lesson_course uuid;
begin
 if public.current_employee_id() is null then raise exception 'Active employee access required'; end if;
 select * into e from public.learning_enrollments where id=target_enrollment_id for update;
 if not found or e.employee_id is distinct from public.current_employee_id() then raise exception 'Course is not assigned to you'; end if;
 select course_id into lesson_course from public.learning_lessons where id=target_lesson_id;
 if lesson_course is distinct from e.course_id then raise exception 'Lesson is not part of this course'; end if;
 insert into public.learning_lesson_progress(enrollment_id,lesson_id) values(e.id,target_lesson_id) on conflict do nothing;
 if not exists(select 1 from public.learning_lessons l where l.course_id=e.course_id and not exists(select 1 from public.learning_lesson_progress p where p.enrollment_id=e.id and p.lesson_id=l.id)) then
 update public.learning_enrollments set completed_at=coalesce(completed_at,now()) where id=e.id;
 end if;
 update public.employee_onboarding_tasks set status='completed',completed_at=now() where employee_id=e.employee_id and learning_lesson_id=target_lesson_id and owner_role='employee' and status='pending';
end $$;

revoke all on function public.adjust_leave_balance(uuid,uuid,numeric,text),public.assign_onboarding_template(uuid,uuid,date),public.discard_failed_document(uuid) from public,anon;
grant execute on function public.adjust_leave_balance(uuid,uuid,numeric,text),public.assign_onboarding_template(uuid,uuid,date),public.discard_failed_document(uuid) to authenticated;

create view public.employee_timesheets with(security_invoker=true) as
with ordered as (
 select e.*,o.timezone,
 lead(e.occurred_at) over(partition by e.employee_id order by e.occurred_at,e.recorded_at,e.id) next_at
 from public.attendance_events e join public.organizations o on o.id=e.organization_id
), worked as (
 select organization_id,employee_id,(occurred_at at time zone timezone)::date work_date,
 min(occurred_at) filter(where event_type='clock_in') first_clock_in,
 max(occurred_at) filter(where event_type='clock_out') last_clock_out,
 round(sum(case when event_type in ('clock_in','break_end') then extract(epoch from (coalesce(next_at,now())-occurred_at))/60 else 0 end)::numeric,2) worked_minutes
 from ordered group by organization_id,employee_id,(occurred_at at time zone timezone)::date
), corrections as (
 select distinct on(employee_id,work_date) organization_id,employee_id,work_date,proposed_clock_in,proposed_clock_out,break_minutes
 from public.attendance_correction_requests where status='approved' order by employee_id,work_date,created_at desc
)
select coalesce(w.organization_id,c.organization_id) organization_id,coalesce(w.employee_id,c.employee_id) employee_id,
 coalesce(w.work_date,c.work_date) work_date,coalesce(c.proposed_clock_in,w.first_clock_in) first_clock_in,
 coalesce(c.proposed_clock_out,w.last_clock_out) last_clock_out,
 case when c.employee_id is not null then round((extract(epoch from(c.proposed_clock_out-c.proposed_clock_in))/60-c.break_minutes)::numeric,2) else w.worked_minutes end worked_minutes,
 (c.employee_id is not null) corrected
from worked w full join corrections c on c.organization_id=w.organization_id and c.employee_id=w.employee_id and c.work_date=w.work_date;
revoke all on public.employee_timesheets from public,anon;
grant select on public.employee_timesheets to authenticated;
commit;
