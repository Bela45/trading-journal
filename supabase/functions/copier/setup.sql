-- Run once, before deploying the function.
-- Where each user's Signal Copier is, and its key. Anyone with the key can place trades, so only the Edge Function
-- (service role) can read this table, and the function never sends the key back to the website.
create table if not exists public.copier_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  host text not null,
  key text not null,
  created_at timestamptz not null default now(),
  last_used timestamptz
);
alter table public.copier_links enable row level security;
revoke all on public.copier_links from anon, authenticated;
grant all on public.copier_links to service_role;
