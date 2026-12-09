create table if not exists public.acabots_alliance_matches (
  id uuid primary key,
  author_id uuid not null,
  created_at timestamptz not null default now(),
  event text not null check (char_length(event) between 1 and 80),
  match text check (char_length(match) <= 40),
  kind text not null check (kind in ('ours', 'scouted')),
  team integer not null check (team between 1 and 99999),
  auto_score integer check (auto_score between 0 and 999),
  teleop_score integer check (teleop_score between 0 and 999),
  notes text not null check (char_length(notes) <= 1500),
  recording text check (char_length(recording) <= 500),
  photos jsonb not null default '[]' check (jsonb_typeof(photos) = 'array' and jsonb_array_length(photos) <= 3),
  photo_count integer generated always as (jsonb_array_length(photos)) stored
);

create index if not exists acabots_alliance_recent on public.acabots_alliance_matches (created_at desc, id desc);
alter table public.acabots_alliance_matches enable row level security;
revoke all on public.acabots_alliance_matches from public, anon, authenticated;
grant select, insert on public.acabots_alliance_matches to service_role;

create table if not exists public.acabots_analysis_quota (
  user_id uuid not null,
  day date not null,
  runs integer not null,
  primary key (user_id, day)
);

alter table public.acabots_analysis_quota enable row level security;
revoke all on public.acabots_analysis_quota from public, anon, authenticated;
grant select, insert, update, delete on public.acabots_analysis_quota to service_role;

create or replace function public.acabots_reserve_analysis(member_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.acabots_analysis_quota where day < current_date - 7;
  insert into public.acabots_analysis_quota (user_id, day, runs)
  values (member_id, current_date, 1)
  on conflict (user_id, day) do update set runs = acabots_analysis_quota.runs + 1
  where acabots_analysis_quota.runs < 8;
  return found;
end;
$$;

revoke all on function public.acabots_reserve_analysis(uuid) from public, anon, authenticated;
grant execute on function public.acabots_reserve_analysis(uuid) to service_role;
