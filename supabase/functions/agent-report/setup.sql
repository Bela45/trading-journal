-- Run once, before deploying the function.
-- One report per day. Signed-in users can read it. Only the Edge Function (service role) writes it.
create table if not exists public.agent_reports (
  report_date date primary key,
  status text not null default 'running' check (status in ('running', 'ready', 'closed', 'failed')),
  attempts int not null default 0,
  data jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.agent_reports enable row level security;
revoke all on public.agent_reports from anon, authenticated;
grant select on public.agent_reports to authenticated;
grant all on public.agent_reports to service_role;
drop policy if exists "agent_reports read" on public.agent_reports;
create policy "agent_reports read" on public.agent_reports for select to authenticated using (true);

-- 05:00 in Germany, Monday to Friday. Cron runs in UTC, so it wakes at 03:00 and 04:00 UTC and only the hour that is
-- 5 o'clock in Berlin starts the scan. That keeps 05:00 through summer and winter time.
-- 05:20 and 05:40 are retries: the function does nothing when the day's report is already there.
select cron.schedule('agent-report-5am-berlin', '0,20,40 3,4 * * 1-5', $$
  select case when extract(hour from now() at time zone 'Europe/Berlin') = 5 then net.http_post(
    url := 'https://fbmtvcdgdrfmpgstgtns.supabase.co/functions/v1/agent-report',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-token', (select cron_token from public.gold_bias where id = 1)),
    body := '{}'::jsonb, timeout_milliseconds := 30000) end
$$);
