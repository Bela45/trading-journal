-- Run once, before deploying the function.
-- One row per day; attempts counts that day's Claude calls. Signed-in users can read it. Only the Edge Function (service role) writes it.
create table if not exists public.market_news (
  news_date date primary key,
  status text not null default 'running' check (status in ('running', 'ready', 'failed')),
  attempts int not null default 0,
  data jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.market_news enable row level security;
revoke all on public.market_news from anon, authenticated;
grant select on public.market_news to authenticated;
grant all on public.market_news to service_role;
drop policy if exists "market_news read" on public.market_news;
create policy "market_news read" on public.market_news for select to authenticated using (true);

-- Every 30 minutes, offset from the other jobs.
select cron.schedule('market-news-30min', '7,37 * * * *', $$
  select net.http_post(
    url := 'https://fbmtvcdgdrfmpgstgtns.supabase.co/functions/v1/market-news',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-token', (select cron_token from public.gold_bias where id = 1)),
    body := '{}'::jsonb, timeout_milliseconds := 30000)
$$);
