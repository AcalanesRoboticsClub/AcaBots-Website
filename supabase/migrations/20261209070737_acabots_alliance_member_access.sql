create schema if not exists acabots_private;
revoke all on schema acabots_private from public, anon;
grant usage on schema acabots_private to authenticated;

create or replace function acabots_private.is_alliance_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users as account
    join public.acabots_meeting_members as roster on roster.email = lower(account.email)
    where account.id = (select auth.uid())
      and account.email_confirmed_at is not null
      and not coalesce(account.is_anonymous, false)
  );
$$;

revoke all on function acabots_private.is_alliance_member() from public, anon;
grant execute on function acabots_private.is_alliance_member() to authenticated;

create or replace function public.acabots_is_alliance_member()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select acabots_private.is_alliance_member();
$$;

revoke all on function public.acabots_is_alliance_member() from public, anon;
grant execute on function public.acabots_is_alliance_member() to authenticated;

create or replace function acabots_private.alliance_photos_valid(photos jsonb)
returns boolean
language sql
immutable
strict
security invoker
set search_path = ''
as $$
  select case when jsonb_typeof(photos) <> 'array' then false else
    jsonb_array_length(photos) <= 3 and not exists (
      select 1
      from jsonb_array_elements(photos) as photo(value)
      where jsonb_typeof(photo.value) <> 'string'
        or char_length(photo.value #>> '{}') > 600000
        or (photo.value #>> '{}') !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]*={0,2}$'
    )
  end;
$$;

revoke all on function acabots_private.alliance_photos_valid(jsonb) from public, anon;
grant execute on function acabots_private.alliance_photos_valid(jsonb) to authenticated, service_role;

alter table public.acabots_alliance_matches
  alter column author_id set default auth.uid(),
  add constraint acabots_alliance_own_team check (kind <> 'ours' or team = 24689),
  add constraint acabots_alliance_photo_content check (acabots_private.alliance_photos_valid(photos)),
  add constraint acabots_alliance_recording_protocol
    check (recording is null or recording ~* '^https://[^/?#@[:space:]]+([/?#][^[:space:]]*)?$');

grant select on public.acabots_alliance_matches to authenticated;
grant insert (id, event, match, kind, team, auto_score, teleop_score, notes, recording, photos)
  on public.acabots_alliance_matches to authenticated;

create policy "Approved roster can read Alliance matches"
  on public.acabots_alliance_matches for select to authenticated
  using ((select acabots_private.is_alliance_member()));

create policy "Approved roster can record Alliance matches"
  on public.acabots_alliance_matches for insert to authenticated
  with check ((select acabots_private.is_alliance_member()) and author_id = (select auth.uid()));

create or replace function acabots_private.reserve_member_analysis()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not acabots_private.is_alliance_member() then
    return false;
  end if;
  return public.acabots_reserve_analysis(auth.uid());
end;
$$;

revoke all on function acabots_private.reserve_member_analysis() from public, anon;
grant execute on function acabots_private.reserve_member_analysis() to authenticated;

create or replace function public.acabots_reserve_member_analysis()
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select acabots_private.reserve_member_analysis();
$$;

revoke all on function public.acabots_reserve_member_analysis() from public, anon;
grant execute on function public.acabots_reserve_member_analysis() to authenticated;
