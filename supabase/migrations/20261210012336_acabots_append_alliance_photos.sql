create or replace function acabots_private.append_alliance_photos(match_id uuid, incoming jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved jsonb;
  photo text;
begin
  if not acabots_private.is_alliance_member() then
    raise exception 'Alliance roster access is required' using errcode = '42501';
  end if;
  if incoming is null or not acabots_private.alliance_photos_valid(incoming) or incoming = '[]' then
    raise exception 'Select up to three valid photos' using errcode = '22023';
  end if;

  select photos into saved from public.acabots_alliance_matches where id = match_id for update;
  if not found then
    return null;
  end if;

  for photo in select jsonb_array_elements_text(incoming) loop
    if not (saved ? photo) then
      saved := saved || jsonb_build_array(photo);
    end if;
  end loop;
  if jsonb_array_length(saved) > 3 then
    raise exception 'This match can hold up to three photos' using errcode = '23514';
  end if;

  update public.acabots_alliance_matches set photos = saved where id = match_id;
  return saved;
end;
$$;

revoke all on function acabots_private.append_alliance_photos(uuid, jsonb) from public, anon;
grant execute on function acabots_private.append_alliance_photos(uuid, jsonb) to authenticated;

create or replace function public.acabots_append_alliance_photos(match_id uuid, incoming jsonb)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select acabots_private.append_alliance_photos(match_id, incoming);
$$;

revoke all on function public.acabots_append_alliance_photos(uuid, jsonb) from public, anon;
grant execute on function public.acabots_append_alliance_photos(uuid, jsonb) to authenticated;
