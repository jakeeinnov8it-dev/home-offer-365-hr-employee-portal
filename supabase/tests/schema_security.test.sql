begin;
select plan(6);

select ok(
  not exists (
    select 1
    from unnest(array[
      'organizations','departments','work_locations','employees','employee_roles','employee_invitations',
      'leave_types','time_off_requests','time_off_reviews','time_off_balance_entries','attendance_events',
      'attendance_correction_requests','attendance_correction_reviews','work_schedules','employee_schedule_assignments',
      'benefit_plans','employee_benefit_enrollments','benefit_change_requests','benefit_change_reviews',
      'onboarding_templates','onboarding_template_tasks','employee_onboarding_tasks','employee_documents',
      'employee_notifications','learning_courses','learning_lessons','learning_enrollments','learning_lesson_progress',
      'internal_job_postings','internal_job_applications','recruiting_candidates','recruiting_applications',
      'recruiting_stage_events','recruiting_interviews','recruiting_offers','employee_preferences'
    ]) as expected(table_name)
    left join pg_catalog.pg_class c on c.oid=pg_catalog.to_regclass('public.' || expected.table_name)
    where c.oid is null or not c.relrowsecurity
  ),
  'every application table in public enables row-level security'
);

select ok(
  not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname='public' and 'public'=any(roles)
  ),
  'application policies are never granted to the public database role'
);

select ok(
  not has_table_privilege('anon','public.employees','select'),
  'anonymous users cannot read employee records'
);

select ok(
  not has_table_privilege('authenticated','public.employee_roles','update'),
  'signed-in users cannot update their role assignments directly'
);

select ok(
  exists (
    select 1 from pg_catalog.pg_policies
    where schemaname='public' and tablename='employee_roles'
      and policyname='employee_roles_assign_hr'
      and with_check like '%role <> ''admin''%'
  ),
  'HR role assignment cannot grant the reserved admin role'
);

select ok(
  not exists (
    select 1 from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.prosecdef
      and not coalesce(array_to_string(p.proconfig,','),'') like '%search_path=%'
  ),
  'every security-definer helper pins its search path'
);

select * from finish();
rollback;
