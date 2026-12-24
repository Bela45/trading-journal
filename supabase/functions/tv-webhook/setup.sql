-- Run once, before deploying tv-webhook and chart-analyst.
-- One row with the latest point of control values from TradingView. Every scan on the site uses it, so only the webhook
-- link of the owner may write it. Only the Edge Functions (service role) can read or change the table.
create table if not exists public.tv_poc (
  id int primary key default 1 check (id = 1),
  owner_id uuid references auth.users (id) on delete set null,
  data jsonb,
  updated_at timestamptz
);
alter table public.tv_poc enable row level security;
revoke all on public.tv_poc from anon, authenticated;
grant all on public.tv_poc to service_role;

-- Replace the address with the site owner's sign-in email.
insert into public.tv_poc (id, owner_id) values (1, (select id from auth.users where email = 'OWNER_EMAIL'))
  on conflict (id) do update set owner_id = excluded.owner_id;
