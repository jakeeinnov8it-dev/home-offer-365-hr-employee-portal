-- Core tenant, employee, organizational and access records.
-- Role assignments are HR-managed; public profile edits use update_my_profile().

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 160),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  timezone text not null default 'America/New_York',
  created_at timestamptz not null default now(),
  unique (id)
);

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  description text,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, name)
);

create table public.work_locations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  timezone text not null,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, name)
);

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  auth_user_id uuid unique references auth.users(id) on delete set null,
  employee_number text not null check (length(trim(employee_number)) between 1 and 40),
  work_email text not null check (position('@' in work_email) > 1),
  first_name text not null check (length(trim(first_name)) between 1 and 80),
  last_name text not null check (length(trim(last_name)) between 1 and 80),
  preferred_name text check (preferred_name is null or length(trim(preferred_name)) <= 80),
  phone text,
  job_title text not null check (length(trim(job_title)) between 1 and 120),
  department_id uuid,
  location_id uuid,
  manager_id uuid,
  employment_type text not null default 'full_time'
    check (employment_type in ('full_time', 'part_time', 'contractor', 'temporary', 'intern')),
  employment_status text not null default 'invited'
    check (employment_status in ('invited', 'active', 'leave', 'terminated')),
  start_date date,
  end_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, employee_number),
  unique (organization_id, work_email),
  check (manager_id is null or manager_id <> id),
  check (end_date is null or start_date is null or end_date >= start_date),
  foreign key (organization_id, department_id)
    references public.departments(organization_id, id) on delete set null (department_id),
  foreign key (organization_id, location_id)
    references public.work_locations(organization_id, id) on delete set null (location_id),
  foreign key (organization_id, manager_id)
    references public.employees(organization_id, id) on delete set null (manager_id)
);

create index employees_org_name_idx on public.employees(organization_id, last_name, first_name);
create index employees_manager_idx on public.employees(organization_id, manager_id);
create index employees_department_idx on public.employees(organization_id, department_id);
create unique index employees_org_email_lower_idx on public.employees(organization_id, lower(work_email));

create table public.employee_roles (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_id uuid not null,
  role text not null check (role in ('employee', 'manager', 'hr', 'recruiter', 'admin')),
  assigned_by uuid references public.employees(id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (employee_id, role),
  foreign key (organization_id, employee_id)
    references public.employees(organization_id, id) on delete cascade
);
create index employee_roles_org_role_idx on public.employee_roles(organization_id, role, employee_id);

create table public.employee_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null check (position('@' in email) > 1),
  token_hash text not null unique,
  department_id uuid,
  job_title text not null,
  invited_by uuid not null references public.employees(id) on delete restrict,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (organization_id, department_id)
    references public.departments(organization_id, id) on delete set null (department_id)
);
create unique index employee_invitations_pending_email_idx
  on public.employee_invitations(organization_id, lower(email))
  where accepted_at is null and revoked_at is null;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create trigger employees_set_updated_at
before update on public.employees
for each row execute function public.set_updated_at();

create or replace function public.current_employee_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.id
  from public.employees as e
  where e.auth_user_id = (select auth.uid())
    and e.employment_status in ('active', 'leave')
  limit 1
$$;

create or replace function public.current_organization_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.organization_id
  from public.employees as e
  where e.auth_user_id = (select auth.uid())
    and e.employment_status in ('active', 'leave')
  limit 1
$$;

create or replace function public.is_organization_member(target_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.employees as e
    where e.auth_user_id = (select auth.uid())
      and e.organization_id = target_organization_id
      and e.employment_status in ('active', 'leave')
  )
$$;

create or replace function public.has_organization_role(
  target_organization_id uuid,
  allowed_roles text[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.employee_roles as r
    join public.employees as e
      on e.id = r.employee_id and e.organization_id = r.organization_id
    where e.auth_user_id = (select auth.uid())
      and e.organization_id = target_organization_id
      and e.employment_status in ('active', 'leave')
      and r.role = any(allowed_roles)
  )
$$;

create or replace function public.can_manage_employee(target_employee_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.employees as target
    where target.id = target_employee_id
      and target.organization_id = public.current_organization_id()
      and (
        target.manager_id = public.current_employee_id()
        or public.has_organization_role(target.organization_id, array['hr', 'admin']::text[])
      )
  )
$$;

create or replace function public.update_my_profile(
  new_preferred_name text,
  new_phone text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.employees
  set preferred_name = nullif(pg_catalog.btrim(new_preferred_name), ''),
      phone = nullif(pg_catalog.btrim(new_phone), '')
  where auth_user_id = (select auth.uid())
    and employment_status in ('active', 'leave');
  if not found then
    raise exception 'No active employee profile is linked to this account';
  end if;
end;
$$;

revoke all on function public.current_employee_id() from public, anon;
revoke all on function public.current_organization_id() from public, anon;
revoke all on function public.is_organization_member(uuid) from public, anon;
revoke all on function public.has_organization_role(uuid, text[]) from public, anon;
revoke all on function public.can_manage_employee(uuid) from public, anon;
revoke all on function public.update_my_profile(text, text) from public, anon;
grant execute on function public.current_employee_id() to authenticated;
grant execute on function public.current_organization_id() to authenticated;
grant execute on function public.is_organization_member(uuid) to authenticated;
grant execute on function public.has_organization_role(uuid, text[]) to authenticated;
grant execute on function public.can_manage_employee(uuid) to authenticated;
grant execute on function public.update_my_profile(text, text) to authenticated;

alter table public.organizations enable row level security;
alter table public.departments enable row level security;
alter table public.work_locations enable row level security;
alter table public.employees enable row level security;
alter table public.employee_roles enable row level security;
alter table public.employee_invitations enable row level security;

create policy organizations_read_member on public.organizations
for select to authenticated using (public.is_organization_member(id));
create policy departments_read_member on public.departments
for select to authenticated using (public.is_organization_member(organization_id));
create policy departments_manage_hr on public.departments
for all to authenticated using (public.has_organization_role(organization_id, array['hr', 'admin']::text[]))
with check (public.has_organization_role(organization_id, array['hr', 'admin']::text[]));
create policy locations_read_member on public.work_locations
for select to authenticated using (public.is_organization_member(organization_id));
create policy locations_manage_hr on public.work_locations
for all to authenticated using (public.has_organization_role(organization_id, array['hr', 'admin']::text[]))
with check (public.has_organization_role(organization_id, array['hr', 'admin']::text[]));
create policy employees_read_org on public.employees
for select to authenticated using (
  (public.is_organization_member(organization_id) and employment_status <> 'terminated')
  or public.has_organization_role(organization_id, array['hr', 'admin']::text[])
);
create policy employees_manage_hr on public.employees
for all to authenticated using (public.has_organization_role(organization_id, array['hr', 'admin']::text[]))
with check (public.has_organization_role(organization_id, array['hr', 'admin']::text[]));
create policy employee_roles_read_self_or_hr on public.employee_roles
for select to authenticated using (
  employee_id = public.current_employee_id()
  or public.has_organization_role(organization_id, array['hr', 'admin']::text[])
);
create policy employee_roles_assign_hr on public.employee_roles
for insert to authenticated with check (
  role <> 'admin' and public.has_organization_role(organization_id, array['hr', 'admin']::text[])
);
create policy employee_roles_remove_hr on public.employee_roles
for delete to authenticated using (
  role <> 'admin' and public.has_organization_role(organization_id, array['hr', 'admin']::text[])
);
create policy invitations_manage_hr on public.employee_invitations
for all to authenticated using (public.has_organization_role(organization_id, array['hr', 'admin']::text[]))
with check (public.has_organization_role(organization_id, array['hr', 'admin']::text[]));

grant select on public.organizations, public.departments, public.work_locations,
  public.employees, public.employee_roles to authenticated;
grant insert, update, delete on public.departments, public.work_locations,
  public.employees, public.employee_invitations to authenticated;
grant insert, delete on public.employee_roles to authenticated;
grant select on public.employee_invitations to authenticated;
