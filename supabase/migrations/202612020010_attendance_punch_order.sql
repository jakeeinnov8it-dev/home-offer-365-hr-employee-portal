-- Keep punch validation and event ordering consistent, including concurrent
-- requests and multiple actions within one database transaction.
begin;

create or replace function public.record_attendance_event(event_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.current_employee_id();
  org uuid := public.current_organization_id();
  last_event text;
  last_occurred_at timestamptz;
  punch_time timestamptz;
  result uuid;
begin
  if actor is null or org is null then
    raise exception 'Active employee access required';
  end if;
  if event_name is null or event_name not in ('clock_in','break_start','break_end','clock_out') then
    raise exception 'Invalid attendance action';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,0));
  select event_type, occurred_at into last_event, last_occurred_at
  from public.attendance_events
  where employee_id=actor and organization_id=org
  order by occurred_at desc, recorded_at desc, id desc limit 1;

  if event_name='clock_in' and last_event is not null and last_event<>'clock_out' then
    raise exception 'Clock out before starting another shift';
  end if;
  if event_name='break_start' and (last_event is null or last_event not in ('clock_in','break_end')) then
    raise exception 'Clock in before starting a break, and end any current break first';
  end if;
  if event_name='break_end' and last_event is distinct from 'break_start' then
    raise exception 'There is no active break to end';
  end if;
  if event_name='clock_out' and (last_event is null or last_event not in ('clock_in','break_end')) then
    raise exception 'Clock in first, and end any active break before clocking out';
  end if;

  punch_time := pg_catalog.clock_timestamp();
  if last_occurred_at is not null and punch_time <= last_occurred_at then
    punch_time := last_occurred_at + interval '1 microsecond';
  end if;
  insert into public.attendance_events(organization_id,employee_id,event_type,occurred_at,recorded_at)
  values(org,actor,event_name,punch_time,punch_time) returning id into result;
  return result;
end $$;

notify pgrst, 'reload schema';
commit;
