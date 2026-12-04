create table if not exists public.acabots_meeting_members (
  email text primary key,
  constraint acabots_meeting_members_normalized_email
    check (
      email = lower(email)
      and char_length(email) <= 254
      and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    )
);

alter table public.acabots_meeting_members enable row level security;
revoke all on table public.acabots_meeting_members from public, anon, authenticated;
grant select, insert, update, delete on table public.acabots_meeting_members to service_role;
