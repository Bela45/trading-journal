-- Run once, before deploying the function.
-- One row per user and market. Only the Edge Function (service role) reads or writes it.
create table if not exists public.marcus_alarms (
  user_id uuid not null references auth.users(id) on delete cascade,
  symbol text not null check (symbol ~ '^([A-Z]{6}|US30)$'),
  state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  last_sent timestamptz,
  primary key (user_id, symbol)
);
alter table public.marcus_alarms enable row level security;
revoke all on public.marcus_alarms from anon, authenticated;

-- Every 5 minutes, offset from the other jobs. It does nothing when no alarms are set.
select cron.schedule('marcus-alarms-5min', '3-59/5 * * * *', $$
  select net.http_post(
    url := 'https://fbmtvcdgdrfmpgstgtns.supabase.co/functions/v1/marcus-alarms',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-token', (select cron_token from public.gold_bias where id = 1)),
    body := '{}'::jsonb, timeout_milliseconds := 60000)
$$);

-- Phone numbers for text messages. A number is used only after the user types in the code sent to it.
create table if not exists public.marcus_phones (
  user_id uuid primary key references auth.users(id) on delete cascade,
  phone text check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  verified boolean not null default false,
  code_hash text,
  code_expires timestamptz,
  code_tries int not null default 0,
  day date not null default current_date,
  codes_today int not null default 0,
  sms_today int not null default 0
);
alter table public.marcus_phones enable row level security;
revoke all on public.marcus_phones from anon, authenticated;

-- Texts cost money, so each one is counted before it is sent: 3 codes and 12 alarms per user per day, 100 texts per day in total.
create or replace function public.marcus_sms_take(p_user uuid, p_kind text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare ok boolean := false;
begin
  perform pg_advisory_xact_lock(hashtext('marcus_sms'));
  insert into public.marcus_phones (user_id) values (p_user) on conflict do nothing;
  update public.marcus_phones set day = current_date, codes_today = 0, sms_today = 0 where day <> current_date;
  if (select coalesce(sum(codes_today + sms_today), 0) from public.marcus_phones) >= 100 then return false; end if;
  if p_kind = 'code' then
    update public.marcus_phones set codes_today = codes_today + 1 where user_id = p_user and codes_today < 3 returning true into ok;
  else
    update public.marcus_phones set sms_today = sms_today + 1 where user_id = p_user and sms_today < 12 returning true into ok;
  end if;
  return coalesce(ok, false);
end $$;
revoke all on function public.marcus_sms_take(uuid, text) from public, anon, authenticated;
grant execute on function public.marcus_sms_take(uuid, text) to service_role;

-- Counts a try before the code is compared, so guesses sent at the same time cannot get past the limit of 5.
create or replace function public.marcus_code_check(p_user uuid, p_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare h text;
begin
  update public.marcus_phones set code_tries = code_tries + 1
    where user_id = p_user and phone is not null and code_hash is not null and code_expires > now() and code_tries < 5
    returning code_hash into h;
  if h is null or h <> p_hash then return false; end if;
  update public.marcus_phones set verified = true, code_hash = null, code_expires = null where user_id = p_user;
  return true;
end $$;
revoke all on function public.marcus_code_check(uuid, text) from public, anon, authenticated;
grant execute on function public.marcus_code_check(uuid, text) to service_role;

-- What the bell on the site shows: every alarm that rang, in the same words as the notification. Kept for 30 days.
create table if not exists public.marcus_alerts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  symbol text not null,
  kind text not null check (kind in ('ready', 'remind', 'level')),
  title text not null,
  body text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists marcus_alerts_user on public.marcus_alerts (user_id, id desc);
alter table public.marcus_alerts enable row level security;
revoke all on public.marcus_alerts from anon, authenticated;
