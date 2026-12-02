-- Close reviewed workflow gaps and make lifecycle reporting actionable.
begin;

-- Reviewers must never decide their own benefit request, even through RPC.
create or replace function public.review_benefit_change(target_id uuid, decision text, reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.benefit_change_requests%rowtype; actor uuid:=public.current_employee_id();
begin
  if actor is null or decision not in ('approved','declined') then raise exception 'An HR reviewer and valid decision are required'; end if;
  select * into r from public.benefit_change_requests where id=target_id for update;
  if not found or not public.has_organization_role(r.organization_id,array['hr','admin']::text[]) then raise exception 'You cannot review this benefit change'; end if;
  if r.employee_id=actor then raise exception 'You cannot review your own benefit change'; end if;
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

-- Academy completion belongs to the employee taking the lesson. Detach any
-- legacy manager/HR links so those tasks become manually completable.
update public.onboarding_template_tasks set learning_lesson_id=null
where learning_lesson_id is not null and owner_role<>'employee';
update public.employee_onboarding_tasks set learning_lesson_id=null
where learning_lesson_id is not null and owner_role<>'employee';
alter table public.onboarding_template_tasks add constraint onboarding_template_lesson_employee_owner
  check(learning_lesson_id is null or owner_role='employee');
alter table public.employee_onboarding_tasks add constraint onboarding_task_lesson_employee_owner
  check(learning_lesson_id is null or owner_role='employee');

-- Start date is required by employee lifecycle metrics and turnover reporting.
drop function public.manage_employee_if_current(uuid,timestamptz,text[],text,uuid,uuid,uuid,text,text[]);
drop function public.manage_employee(uuid,text,uuid,uuid,uuid,text,text[]);
drop function public.provision_employee(text,text,text,text,text,text[],uuid,uuid,uuid);

create function public.provision_employee(
  given_name text, family_name text, email_address text, number_value text,
  title_value text, start_value date, assigned_roles text[], manager_value uuid default null,
  department_value uuid default null, location_value uuid default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare org uuid:=public.current_organization_id(); result uuid;
begin
  if not public.has_organization_role(org,array['hr','admin']) then raise exception 'HR access is required'; end if;
  if start_value is null or start_value<'1900-01-01'::date or start_value>current_date+interval '10 years' then raise exception 'Choose a valid employment start date'; end if;
  if assigned_roles is null or cardinality(assigned_roles)=0 or not assigned_roles <@ array['employee','manager','hr','recruiter']::text[] then
    raise exception 'Choose valid employee roles; system administrator is reserved for operator setup';
  end if;
  insert into public.employees(organization_id,first_name,last_name,work_email,employee_number,job_title,start_date,manager_id,department_id,location_id)
  values(org,given_name,family_name,lower(email_address),number_value,title_value,start_value,manager_value,department_value,location_value) returning id into result;
  insert into public.employee_roles(organization_id,employee_id,role)
  select org,result,unnest(array(select distinct unnest(assigned_roles || array['employee'])));
  return result;
end $$;

create function public.manage_employee(target_id uuid, title_value text, start_value date, manager_value uuid,
  department_value uuid, location_value uuid, status_value text, assigned_roles text[])
returns void language plpgsql security definer set search_path='' as $$
declare org uuid:=public.current_organization_id();
begin
  if not public.has_organization_role(org,array['hr','admin']) then raise exception 'HR access is required'; end if;
  if target_id=public.current_employee_id() then raise exception 'Ask another HR administrator to change your access'; end if;
  if exists(select 1 from public.employee_roles where employee_id=target_id and role='admin') then raise exception 'System administrator changes require operator setup'; end if;
  if start_value is null or start_value<'1900-01-01'::date or start_value>current_date+interval '10 years' then raise exception 'Choose a valid employment start date'; end if;
  if assigned_roles is null or cardinality(assigned_roles)=0 or not assigned_roles <@ array['employee','manager','hr','recruiter']::text[] then raise exception 'Choose valid roles'; end if;
  if status_value not in ('active','leave','terminated','invited') then raise exception 'Invalid employment status'; end if;
  update public.employees set job_title=title_value,start_date=start_value,manager_id=manager_value,department_id=department_value,
    location_id=location_value,employment_status=status_value,
    end_date=case when status_value='terminated' then current_date else null end
    where id=target_id and organization_id=org;
  if not found then raise exception 'Employee not found'; end if;
  delete from public.employee_roles where employee_id=target_id and role<>'admin';
  insert into public.employee_roles(organization_id,employee_id,role)
    select org,target_id,unnest(array(select distinct unnest(assigned_roles || array['employee'])));
end $$;

create function public.manage_employee_if_current(
  target_id uuid, expected_updated_at timestamptz, expected_roles text[],
  title_value text, start_value date, manager_value uuid, department_value uuid,
  location_value uuid, status_value text, assigned_roles text[]
) returns void language plpgsql security definer set search_path='' as $$
declare current_row public.employees%rowtype; current_roles text[];
begin
  if not public.has_organization_role(public.current_organization_id(),array['hr','admin']) then raise exception 'HR access is required'; end if;
  select * into current_row from public.employees where id=target_id and organization_id=public.current_organization_id() for update;
  if not found then raise exception 'Employee not found'; end if;
  perform 1 from public.employee_roles where employee_id=target_id for update;
  select coalesce(array_agg(role order by role),array[]::text[]) into current_roles from public.employee_roles where employee_id=target_id;
  if expected_updated_at is null or current_row.updated_at is distinct from expected_updated_at
    or expected_roles is null or current_roles is distinct from array(select distinct unnest(expected_roles) order by 1) then
    raise exception 'This employee changed after you opened the editor. Reload and review the latest values before saving';
  end if;
  perform public.manage_employee(target_id,title_value,start_value,manager_value,department_value,location_value,status_value,assigned_roles);
end $$;

revoke all on function public.provision_employee(text,text,text,text,text,date,text[],uuid,uuid,uuid),
  public.manage_employee(uuid,text,date,uuid,uuid,uuid,text,text[]),
  public.manage_employee_if_current(uuid,timestamptz,text[],text,date,uuid,uuid,uuid,text,text[]) from public,anon;
grant execute on function public.provision_employee(text,text,text,text,text,date,text[],uuid,uuid,uuid),
  public.manage_employee(uuid,text,date,uuid,uuid,uuid,text,text[]),
  public.manage_employee_if_current(uuid,timestamptz,text[],text,date,uuid,uuid,uuid,text,text[]) to authenticated;

-- Reject a new manager whose supervisor chain already reaches this employee.
create or replace function public.validate_employee_manager_assignment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare creates_cycle boolean;
begin
  if tg_op='UPDATE' and new.manager_id is not distinct from old.manager_id
    and new.organization_id is not distinct from old.organization_id then return new; end if;
  if new.manager_id is null then return new; end if;
  if new.manager_id=new.id or not exists(
    select 1 from public.employees e join public.employee_roles r on r.employee_id=e.id and r.organization_id=e.organization_id
    where e.id=new.manager_id and e.organization_id=new.organization_id
      and e.employment_status in ('active','leave') and e.auth_user_id is not null and r.role='manager'
  ) then raise exception 'Select an active or on-leave employee with a linked account and Manager role, or leave the manager unassigned'; end if;
  with recursive supervisors(id,manager_id,path) as (
    select e.id,e.manager_id,array[e.id] from public.employees e
      where e.id=new.manager_id and e.organization_id=new.organization_id
    union all
    select e.id,e.manager_id,s.path||e.id from public.employees e
      join supervisors s on e.id=s.manager_id
      where e.organization_id=new.organization_id and not e.id=any(s.path)
  ) select exists(select 1 from supervisors where id=new.id) into creates_cycle;
  if creates_cycle then raise exception 'This manager assignment would create a circular reporting chain'; end if;
  return new;
end $$;
revoke all on function public.validate_employee_manager_assignment() from public,anon,authenticated;

-- Standard monthly turnover: departures divided by average beginning/end
-- headcount. Missing start dates are surfaced because they weaken the rate.
create or replace view public.employee_turnover_monthly with(security_invoker=true) as
with visible_organizations as (
  select distinct e.organization_id from public.employees e
  where public.has_organization_role(e.organization_id,array['hr','admin']::text[])
), months as (
  select o.organization_id,g.month::date
  from visible_organizations o
  cross join lateral pg_catalog.generate_series(
    coalesce((select date_trunc('month',min(coalesce(e.start_date,e.end_date))::timestamp) from public.employees e where e.organization_id=o.organization_id),date_trunc('month',current_date::timestamp)),
    date_trunc('month',current_date::timestamp),interval '1 month'
  ) g(month)
), monthly as (
  select m.organization_id,m.month,
    count(*) filter(where e.end_date>=m.month and e.end_date<(m.month+interval '1 month')::date)::integer departures,
    count(*) filter(where e.start_date<=m.month and (e.end_date is null or e.end_date>=m.month))::integer starting_headcount,
    count(*) filter(where e.start_date<=(m.month+interval '1 month'-interval '1 day')::date and (e.end_date is null or e.end_date>=(m.month+interval '1 month'-interval '1 day')::date))::integer ending_headcount,
    count(*) filter(where e.start_date is null)::integer missing_start_dates
  from months m join public.employees e on e.organization_id=m.organization_id
  group by m.organization_id,m.month
)
select organization_id,month,departures,starting_headcount,ending_headcount,
  round((starting_headcount+ending_headcount)/2.0,2) average_headcount,
  round(departures*100.0/nullif((starting_headcount+ending_headcount)/2.0,0),2) turnover_rate,
  missing_start_dates
from monthly;

commit;
