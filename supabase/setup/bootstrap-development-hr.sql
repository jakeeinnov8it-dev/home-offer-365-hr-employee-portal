-- Run ONCE in SQL Editor on the DEVELOPMENT project after all three migrations.
-- First create a confirmed user under Authentication > Users. Replace only the
-- placeholder email below with that fictional test user's email. No password,
-- service key or auth.users insert is needed in this script.
begin;
do $$
declare
  test_email text := 'jakee.innov8it@gmail.com';
  test_auth_id uuid;
  test_org_id uuid;
  test_employee_id uuid;
begin
  if test_email = 'REPLACE_WITH_CONFIRMED_TEST_USER_EMAIL' then
    raise exception 'Replace the test email placeholder before running this development setup';
  end if;
  if to_regclass('public.recruiting_offers') is null then
    raise exception 'Apply all three schema migrations before bootstrapping a test account';
  end if;
  select id into test_auth_id from auth.users
    where lower(email) = lower(test_email) and email_confirmed_at is not null;
  if test_auth_id is null then
    raise exception 'Create and confirm the test Auth user before running this script';
  end if;
  insert into public.organizations(name, slug)
    values ('Home Offer 365 Development', 'homeoffer365-development')
    on conflict (slug) do update set name = excluded.name
    returning id into test_org_id;
  select id into test_employee_id from public.employees where auth_user_id = test_auth_id;
  if test_employee_id is null then
    insert into public.employees(organization_id, auth_user_id, employee_number,
      work_email, first_name, last_name, job_title, employment_status)
    values (test_org_id, test_auth_id, 'DEV-HR-001', test_email, 'Test', 'HR', 'HR test account', 'active')
    returning id into test_employee_id;
  elsif not exists(select 1 from public.employees
      where id = test_employee_id and organization_id = test_org_id and employment_status = 'active') then
    raise exception 'This Auth user is already linked to another or inactive employee. Use a fresh development test user';
  end if;
  insert into public.employee_roles(organization_id, employee_id, role)
    values (test_org_id, test_employee_id, 'employee'), (test_org_id, test_employee_id, 'hr')
    on conflict (employee_id, role) do nothing;
end $$;
commit;
