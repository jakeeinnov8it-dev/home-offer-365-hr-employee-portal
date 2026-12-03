begin;

alter table public.recruiting_interviews add column interview_date date;

update public.recruiting_interviews i
set interview_date = (i.starts_at at time zone coalesce(tz.name, 'UTC'))::date
from public.organizations o
left join pg_catalog.pg_timezone_names tz on tz.name = o.timezone
where o.id = i.organization_id;

alter table public.recruiting_interviews
  alter column interview_date set not null,
  alter column starts_at drop not null;

create index recruiting_interviews_scheduled_date_idx
on public.recruiting_interviews (organization_id, interview_date)
where status = 'scheduled';

create function public.recruiting_interviewer_choices(target_org uuid)
returns table (id uuid, first_name text, last_name text)
language sql stable security definer set search_path = ''
as $$
  select e.id, e.first_name, e.last_name
  from public.employees e
  where e.organization_id = target_org
    and public.has_organization_role(target_org, array['admin','hr','recruiter']::text[])
    and e.auth_user_id is not null
    and e.employment_status in ('active','leave')
    and exists (
      select 1 from public.employee_roles r
      where r.organization_id = e.organization_id and r.employee_id = e.id
        and r.role in ('admin','recruiter')
    )
$$;

revoke all on function public.recruiting_interviewer_choices(uuid) from public, anon;
grant execute on function public.recruiting_interviewer_choices(uuid) to authenticated;

create function public.check_recruiting_interviewer()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  -- Old assignments remain readable after role changes. The existing foreign
  -- key may clear the assignment when an employee record is deleted.
  if tg_op = 'UPDATE' then
    if new.organization_id = old.organization_id
       and (new.interviewer_id is null or new.interviewer_id is not distinct from old.interviewer_id) then
      return new;
    end if;
  end if;
  if not exists (
    select 1 from public.employees e
    join public.employee_roles r
      on r.organization_id = e.organization_id and r.employee_id = e.id
    where e.organization_id = new.organization_id and e.id = new.interviewer_id
      and e.auth_user_id is not null and e.employment_status in ('active','leave')
      and r.role in ('admin','recruiter')
  ) then
    raise exception 'Choose an active admin or recruiter as interviewer.' using errcode = '23514';
  end if;
  return new;
end
$$;

revoke all on function public.check_recruiting_interviewer() from public, anon, authenticated;
create trigger recruiting_interviewer_eligibility
before insert or update of interviewer_id, organization_id on public.recruiting_interviews
for each row execute function public.check_recruiting_interviewer();

commit;
