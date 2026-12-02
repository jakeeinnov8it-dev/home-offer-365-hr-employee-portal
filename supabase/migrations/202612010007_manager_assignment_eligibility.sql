-- Enforce the same reporting-manager eligibility in every employee write path.
-- Existing assignments are preserved; changing one requires an eligible manager.
begin;
create function public.validate_employee_manager_assignment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.manager_id is not distinct from old.manager_id
       and new.organization_id is not distinct from old.organization_id then
      return new;
    end if;
  end if;
  if new.manager_id is null then return new; end if;
  if new.manager_id = new.id or not exists (
    select 1 from public.employees e
    join public.employee_roles r on r.employee_id=e.id and r.organization_id=e.organization_id
    where e.id=new.manager_id and e.organization_id=new.organization_id
      and e.employment_status in ('active','leave')
      and e.auth_user_id is not null and r.role='manager'
  ) then
    raise exception 'Select an active or on-leave employee with a linked account and Manager role, or leave the manager unassigned';
  end if;
  return new;
end $$;
revoke all on function public.validate_employee_manager_assignment() from public,anon,authenticated;
create trigger employees_validate_manager_assignment
before insert or update of manager_id,organization_id on public.employees
for each row execute function public.validate_employee_manager_assignment();
commit;
