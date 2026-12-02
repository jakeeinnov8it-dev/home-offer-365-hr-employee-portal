-- Preserve another HR user's changes when an employee editor is stale.
begin;
create function public.manage_employee_if_current(
  target_id uuid, expected_updated_at timestamptz, expected_roles text[],
  title_value text, manager_value uuid, department_value uuid,
  location_value uuid, status_value text, assigned_roles text[]
) returns void language plpgsql security definer set search_path='' as $$
declare current_row public.employees%rowtype; current_roles text[];
begin
  if not public.has_organization_role(public.current_organization_id(),array['hr','admin']) then
    raise exception 'HR access is required';
  end if;
  select * into current_row from public.employees
    where id=target_id and organization_id=public.current_organization_id() for update;
  if not found then raise exception 'Employee not found'; end if;
  perform 1 from public.employee_roles where employee_id=target_id for update;
  select coalesce(array_agg(role order by role),array[]::text[]) into current_roles
    from public.employee_roles where employee_id=target_id;
  if expected_updated_at is null or current_row.updated_at is distinct from expected_updated_at
    or expected_roles is null or current_roles is distinct from
      array(select distinct unnest(expected_roles) order by 1) then
    raise exception 'This employee changed after you opened the editor. Reload and review the latest values before saving';
  end if;
  perform public.manage_employee(target_id,title_value,manager_value,department_value,location_value,status_value,assigned_roles);
end $$;
revoke all on function public.manage_employee_if_current(uuid,timestamptz,text[],text,uuid,uuid,uuid,text,text[]) from public,anon;
grant execute on function public.manage_employee_if_current(uuid,timestamptz,text[],text,uuid,uuid,uuid,text,text[]) to authenticated;
commit;
