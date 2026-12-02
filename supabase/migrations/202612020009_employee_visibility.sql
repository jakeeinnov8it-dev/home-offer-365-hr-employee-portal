-- Separate the shared work directory from private employee records and HR setup.
-- Apply after migration 008, before deploying the matching application code.
begin;

drop policy employees_read_org on public.employees;
create policy employees_read_scope on public.employees for select to authenticated
using (
  id = public.current_employee_id()
  or public.can_manage_employee(id)
  or public.has_organization_role(organization_id,array['hr','admin']::text[])
);

-- This narrowly projected, tenant-filtered function deliberately reads outside
-- the private-row policy. No caller-supplied organization or employee identifier
-- is trusted. The view itself uses invoker permissions; only authenticated users
-- may invoke the function. Never add private profile columns to this contract.
create function public.read_employee_directory()
returns table (
  id uuid, organization_id uuid, first_name text, last_name text,
  preferred_name text, work_email text, job_title text, department_id uuid,
  location_id uuid, manager_id uuid, profile_photo_key text
)
language sql stable security definer set search_path = '' as $$
  select e.id,e.organization_id,e.first_name,e.last_name,e.preferred_name,
    e.work_email,e.job_title,e.department_id,e.location_id,e.manager_id,e.profile_photo_key
  from public.employees e
  where e.organization_id = public.current_organization_id()
    and (e.employment_status in ('active','leave')
      or public.has_organization_role(e.organization_id,array['hr','admin']::text[]))
$$;
revoke all on function public.read_employee_directory() from public,anon,authenticated;
grant execute on function public.read_employee_directory() to authenticated;
create view public.employee_directory with (security_invoker=true,security_barrier=true) as
select * from public.read_employee_directory();
revoke all on public.employee_directory from public,anon,authenticated;
grant select on public.employee_directory to authenticated;

drop policy onboarding_templates_member_read on public.onboarding_templates;
drop policy onboarding_template_tasks_member_read on public.onboarding_template_tasks;
-- Existing HR ALL policies supply authorized template reads and writes.

drop policy onboarding_tasks_read_scope on public.employee_onboarding_tasks;
create policy onboarding_tasks_read_scope on public.employee_onboarding_tasks for select to authenticated
using (
  (employee_id=public.current_employee_id() and owner_role='employee')
  or (owner_role in ('employee','manager') and public.can_manage_employee(employee_id))
  or public.has_organization_role(organization_id,array['hr','admin']::text[])
);

drop policy schedules_read_member on public.work_schedules;
create policy schedules_read_assigned on public.work_schedules for select to authenticated
using (
  public.has_organization_role(organization_id,array['hr','admin']::text[])
  or exists (
    select 1 from public.employee_schedule_assignments a
    where a.organization_id=work_schedules.organization_id and a.schedule_id=work_schedules.id
      and (a.employee_id=public.current_employee_id() or public.can_manage_employee(a.employee_id))
  )
);

-- Keep organization-visible directory photos working after private rows narrow.
-- Authorized editors can also read an upload before attaching its pointer.
drop policy employee_photos_read on storage.objects;
create policy employee_photos_read on storage.objects for select to authenticated
using (bucket_id='employee-photos' and (
  exists (select 1 from public.employee_directory e where e.profile_photo_key=name)
  or exists (
    select 1 from public.employees e where public.can_edit_employee_photo(e.id)
      and name ~ ('^' || e.organization_id::text || '/' || e.id::text || '/[0-9a-f-]{36}\.jpg$')
  )
));

notify pgrst, 'reload schema';
commit;
