-- One current photo per employee; bytes remain in private Storage.
begin;
alter table public.employees add column profile_photo_key text;
alter table public.employees add constraint employee_photo_path check (
 profile_photo_key is null or profile_photo_key ~
 ('^' || organization_id::text || '/' || id::text || '/[0-9a-f-]{36}\.jpg$')
);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('employee-photos','employee-photos',false,2097152,array['image/jpeg'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create function public.can_edit_employee_photo(target uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.employees e
 where e.id=target and e.organization_id=public.current_organization_id()
 and (e.id=public.current_employee_id() or public.has_organization_role(e.organization_id,array['hr','admin'])));
$$;
revoke all on function public.can_edit_employee_photo(uuid) from public,anon;
grant execute on function public.can_edit_employee_photo(uuid) to authenticated;

create policy employee_photos_insert on storage.objects for insert to authenticated
with check(bucket_id='employee-photos' and exists(
 select 1 from public.employees e where public.can_edit_employee_photo(e.id)
 and name ~ ('^' || e.organization_id::text || '/' || e.id::text || '/[0-9a-f-]{36}\.jpg$')
));
create policy employee_photos_read on storage.objects for select to authenticated
using(bucket_id='employee-photos' and exists(
 select 1 from public.employees e where (e.profile_photo_key=name or
   (public.can_edit_employee_photo(e.id) and name ~ ('^' || e.organization_id::text || '/' || e.id::text || '/[0-9a-f-]{36}\.jpg$')))
 and public.is_organization_member(e.organization_id)
 and (e.employment_status<>'terminated' or public.has_organization_role(e.organization_id,array['hr','admin']))
));
-- Referenced photos cannot be deleted before clearing/replacing the pointer.
create policy employee_photos_delete on storage.objects for delete to authenticated
using(bucket_id='employee-photos' and exists(
 select 1 from public.employees e where public.can_edit_employee_photo(e.id)
 and name ~ ('^' || e.organization_id::text || '/' || e.id::text || '/[0-9a-f-]{36}\.jpg$')
 and e.profile_photo_key is distinct from name
));

create function public.set_employee_photo(target uuid, expected_key text, new_key text)
returns void language plpgsql security definer set search_path='' as $$
declare e public.employees%rowtype;
begin
 if not public.can_edit_employee_photo(target) then raise exception 'You cannot change this employee photo'; end if;
 select * into e from public.employees where id=target for update;
 if e.profile_photo_key is distinct from expected_key then raise exception 'This photo changed. Reload before trying again'; end if;
 if new_key is not null and (new_key !~ ('^' || e.organization_id::text || '/' || e.id::text || '/[0-9a-f-]{36}\.jpg$')
 or not exists(select 1 from storage.objects where bucket_id='employee-photos' and name=new_key)) then
 raise exception 'Upload a valid employee photo before saving'; end if;
 update public.employees set profile_photo_key=new_key where id=target;
end $$;
revoke all on function public.set_employee_photo(uuid,text,text) from public,anon;
grant execute on function public.set_employee_photo(uuid,text,text) to authenticated;
commit;
