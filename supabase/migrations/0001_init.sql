-- Fagata Cancel Tour: rejestr wejść, wykrywanie botów, ustawienia przekierowania.

create table public.settings (
  id int primary key default 1 check (id = 1),
  target_url text not null check (target_url ~ '^https://[^\s/]+\.[^\s]+$' and length(target_url) <= 2000),
  delay_ms int not null default 2200 check (delay_ms between 800 and 8000),
  cover text not null default 'bristol' check (cover in ('bristol', 'klub')),
  controller_name text not null default '' check (length(controller_name) <= 300),
  controller_contact text not null default '' check (length(controller_contact) <= 300),
  updated_at timestamptz not null default now()
);
insert into public.settings (target_url)
values ('https://www.kupbilecik.pl/pl/event/234139/czestochowa/fagata');

create table public.admins (user_id uuid primary key references auth.users (id) on delete cascade);

-- Dowód: wiersze tylko dopisywane, każdy zawiera skrót poprzedniego.
create table public.hits (
  seq bigint primary key,
  id uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null,
  kind text not null check (kind in ('visit', 'noscript', 'trap')),
  ip inet not null,
  ua text not null default '',
  referrer text not null default '',
  url text not null default '',
  headers jsonb not null default '{}',
  client jsonb not null default '{}',
  fp text not null default '',
  flags text[] not null default '{}',
  score int not null default 0,
  burst int not null default 1,
  prev_hash text not null,
  hash text not null
);
create index hits_created on public.hits (created_at desc);
create index hits_ip on public.hits (ip, created_at desc);

create table public.leaves (
  hit_id uuid primary key references public.hits (id) on delete cascade,
  created_at timestamptz not null default now(),
  data jsonb not null
);

create table public.ip_info (
  ip inet primary key,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  total bigint not null default 1,
  suppressed bigint not null default 0,
  claimed_at timestamptz,
  fetched_at timestamptz,
  info jsonb
);
create index ip_info_todo on public.ip_info (first_seen) where fetched_at is null;

create function public.hit_digest(h public.hits) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(concat_ws('|',
    h.prev_hash, h.seq, h.id,
    to_char(h.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    h.kind, host(h.ip), h.ua, h.referrer, h.url, h.headers::text, h.client::text,
    h.fp, array_to_string(h.flags, ','), h.score, h.burst), 'UTF8')), 'hex')
$$;

create function public.record_hit(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  h public.hits;
  hour_count int;
begin
  h.ip := (p ->> 'ip')::inet;
  perform pg_advisory_xact_lock(7201);
  select count(*), count(*) filter (where created_at > clock_timestamp() - interval '1 minute') + 1
    into hour_count, h.burst
    from public.hits where ip = h.ip and created_at > clock_timestamp() - interval '1 hour';

  insert into public.ip_info as i (ip, suppressed) values (h.ip, 0)
  on conflict (ip) do update set last_seen = now(), total = i.total + 1,
    suppressed = i.suppressed + (hour_count >= 500)::int;
  -- Zalew z jednego IP: dalej liczymy, ale nie zapełniamy bazy.
  if hour_count >= 500 then return null; end if;

  select seq, hash into h.seq, h.prev_hash from public.hits order by seq desc limit 1;
  h.seq := coalesce(h.seq, 0) + 1;
  h.prev_hash := coalesce(h.prev_hash, repeat('0', 64));
  h.id := gen_random_uuid();
  h.created_at := clock_timestamp();
  h.kind := p ->> 'kind';
  h.ua := coalesce(p ->> 'ua', '');
  h.referrer := coalesce(p ->> 'referrer', '');
  h.url := coalesce(p ->> 'url', '');
  h.headers := coalesce(p -> 'headers', '{}');
  h.client := coalesce(p -> 'client', '{}');
  h.fp := coalesce(p ->> 'fp', '');
  h.flags := array(select jsonb_array_elements_text(p -> 'flags'));
  h.score := (p ->> 'score')::int;
  h.hash := public.hit_digest(h);
  insert into public.hits select h.*;
  return h.id;
end $$;

create function public.hits_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and old.created_at < now() - interval '12 months' then return old; end if;
  raise exception 'Rejestr wejść jest tylko do dopisywania';
end $$;
create trigger hits_immutable before update or delete on public.hits
  for each row execute function public.hits_immutable();
create trigger hits_no_truncate before truncate on public.hits
  for each statement execute function public.hits_immutable();

-- Do 100 adresów naraz, nie częściej niż co 5 s (limit dostawcy geolokalizacji).
create function public.claim_ips() returns setof text
language plpgsql security definer set search_path = '' as $$
begin
  if not pg_try_advisory_xact_lock(7202)
     or exists (select 1 from public.ip_info where claimed_at > now() - interval '5 seconds') then return; end if;
  return query
    update public.ip_info set claimed_at = now() where ip in (
      select ip from public.ip_info
      where fetched_at is null and (claimed_at is null or claimed_at < now() - interval '2 minutes')
      order by first_seen limit 100)
    returning host(ip);
end $$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()))
$$;

create function public.tz_offset_min(tz text, at timestamptz) returns int
language plpgsql immutable set search_path = '' as $$
begin
  return extract(epoch from (at at time zone tz) - (at at time zone 'UTC'))::int / 60;
exception when others then return null;
end $$;

create view public.hits_v with (security_invoker = true) as
with a as (
  select h.*, host(h.ip) as ip_text, i.total as ip_total, i.suppressed as ip_suppressed, i.info,
    l.data as leave,
    h.ua ~* '(googlebot|google-inspectiontool|adsbot|bingbot|facebookexternalhit|facebot|meta-external|twitterbot|linkedinbot|whatsapp/|telegrambot|discordbot|slackbot|applebot|yandexbot|duckduckbot|pinterestbot|tiktokspider|bytespider|petalbot|ahrefs|semrush|gptbot|claudebot|perplexitybot)' as says_crawler,
    (h.ua ~* '(googlebot|adsbot|google-inspectiontool)' and i.info ->> 'as' !~* 'google')
      or (h.ua ~* '(facebookexternalhit|facebot|meta-external)' and i.info ->> 'as' !~* '(facebook|meta)')
      or (h.ua ~* 'bingbot' and i.info ->> 'as' !~* 'microsoft') as fake_crawler
  from public.hits h
  left join public.ip_info i on i.ip = h.ip
  left join public.leaves l on l.hit_id = h.id
), b as (
  select a.*,
    coalesce((info ->> 'hosting')::boolean, false) as f_hosting,
    coalesce((info ->> 'proxy')::boolean, false) as f_proxy,
    coalesce((info ->> 'mobile')::boolean, false) as f_mobile,
    coalesce(abs(public.tz_offset_min(info ->> 'timezone', created_at) - (client ->> 'tzOffset')::int) >= 60, false) as f_tz
  from a
), c as (
  select b.*,
    flags
      || case when f_hosting then array['ip_hosting'] else '{}' end
      || case when f_proxy then array['ip_proxy'] else '{}' end
      || case when f_tz then array['tz_mismatch'] else '{}' end
      || case when burst >= 20 then array['burst_high'] when burst >= 6 and not f_mobile then array['burst'] else '{}' end
      || case when coalesce(fake_crawler, false) then array['fake_crawler'] else '{}' end as all_flags,
    least(100, score
      + case when f_hosting then 45 else 0 end
      + case when f_proxy then 20 else 0 end
      + case when f_tz then 15 else 0 end
      + case when burst >= 20 then 50 when burst >= 6 and not f_mobile then 25 else 0 end
      + case when coalesce(fake_crawler, false) then 80 else 0 end) as final_score
  from b
)
select seq, id, created_at, kind, ip_text, ua, referrer, url, headers, client, fp, burst,
  prev_hash, hash, leave, info, ip_total, ip_suppressed,
  info ->> 'countryCode' as country_code, info ->> 'country' as country, info ->> 'city' as city,
  info ->> 'isp' as isp, info ->> 'as' as asn,
  all_flags as flags, final_score as score,
  case when says_crawler and not coalesce(fake_crawler, false) then 'crawler'
       when final_score >= 60 then 'bot'
       when final_score >= 30 then 'suspect'
       else 'human' end as verdict
from c;

create function public.stats(p_from timestamptz, p_bucket text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare r jsonb; f timestamptz;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_bucket not in ('hour', 'day') then raise exception 'bad bucket'; end if;
  f := greatest(p_from, coalesce((select min(created_at) from public.hits), now()));
  if p_bucket = 'hour' then f := p_from; end if;
  with v as materialized (
    select created_at, ip_text, fp, verdict, flags, country_code, isp, referrer, ua, leave, kind
    from public.hits_v where created_at >= p_from
  ), top_ref as (
    select coalesce(nullif(substring(referrer from '^[a-z-]+://(?:www\.)?([^/:?#]+)'), ''), 'Bezpośrednio') k, verdict from v
  ), dev as (
    select case when ua ~* '(ipad|tablet)' then 'Tablet' when ua ~* '(iphone|android|mobile)' then 'Telefon' else 'Komputer' end k, verdict from v
  )
  select jsonb_build_object(
    'total', (select count(*) from v),
    'ips', (select count(distinct ip_text) from v),
    'bot_ips', (select count(distinct ip_text) from v where verdict = 'bot'),
    'traps', (select count(*) from v where kind <> 'visit'),
    'redirected', (select count(*) from v where leave ->> 'reason' in ('auto', 'click')),
    'visits', (select count(*) from v where kind = 'visit'),
    'suppressed', (select coalesce(sum(suppressed), 0) from public.ip_info where last_seen >= p_from),
    'verdicts', (select coalesce(jsonb_object_agg(verdict, n), '{}') from (select verdict, count(*) n from v group by 1) x),
    'series', (select coalesce(jsonb_agg(x order by x.t), '[]') from (
      select g.t, count(v.*) filter (where verdict = 'human') human, count(v.*) filter (where verdict = 'suspect') suspect,
        count(v.*) filter (where verdict = 'bot') bot, count(v.*) filter (where verdict = 'crawler') crawler
      from generate_series(date_trunc(p_bucket, f, 'Europe/Warsaw'), now(), ('1 ' || p_bucket)::interval, 'Europe/Warsaw') g(t)
      left join v on date_trunc(p_bucket, v.created_at, 'Europe/Warsaw') = g.t group by g.t) x),
    'countries', (select coalesce(jsonb_agg(x), '[]') from (select coalesce(country_code, '') k, count(*) n, count(*) filter (where verdict = 'bot') b from v group by 1 order by 2 desc limit 6) x),
    'isps', (select coalesce(jsonb_agg(x), '[]') from (select coalesce(isp, 'Nieustalony') k, count(*) n, count(*) filter (where verdict = 'bot') b from v group by 1 order by 2 desc limit 6) x),
    'refs', (select coalesce(jsonb_agg(x), '[]') from (select k, count(*) n, count(*) filter (where verdict = 'bot') b from top_ref group by 1 order by 2 desc limit 6) x),
    'devices', (select coalesce(jsonb_agg(x), '[]') from (select k, count(*) n, count(*) filter (where verdict = 'bot') b from dev group by 1 order by 2 desc) x),
    'flags', (select coalesce(jsonb_agg(x), '[]') from (select k, count(*) n from v, unnest(flags) k group by 1 order by 2 desc limit 8) x),
    'top_ips', (select coalesce(jsonb_agg(x), '[]') from (select ip_text ip, count(*) n, count(*) filter (where verdict = 'bot') b, max(country_code) cc, max(isp) isp, max(created_at) last from v group by 1 order by 3 desc, 2 desc limit 10) x)
  ) into r;
  return r;
end $$;

-- Zwraca pierwszy naruszony wiersz albo null, gdy rejestr jest nienaruszony.
create function public.verify_chain() returns jsonb
language plpgsql stable set search_path = '' as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select jsonb_build_object('checked', count(*), 'broken_seq', min(seq) filter (where bad), 'last_hash', (array_agg(hash order by seq desc))[1])
  into r from (
    select h.seq, h.hash, h.hash <> public.hit_digest(h)
      or (lag(h.hash) over w is not null and (h.prev_hash <> lag(h.hash) over w or h.seq <> lag(h.seq) over w + 1)) as bad
    from public.hits h window w as (order by h.seq)) x;
  return r;
end $$;

alter table public.settings enable row level security;
alter table public.admins enable row level security;
alter table public.hits enable row level security;
alter table public.leaves enable row level security;
alter table public.ip_info enable row level security;
create policy settings_read on public.settings for select using (true);
create policy settings_write on public.settings for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy hits_read on public.hits for select to authenticated using ((select public.is_admin()));
create policy leaves_read on public.leaves for select to authenticated using ((select public.is_admin()));
create policy ip_read on public.ip_info for select to authenticated using ((select public.is_admin()));

revoke all on public.settings, public.admins, public.hits, public.leaves, public.ip_info, public.hits_v from anon, authenticated;
grant select on public.settings to anon, authenticated;
grant update on public.settings to authenticated;
grant select on public.hits, public.leaves, public.ip_info, public.hits_v to authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_admin(), public.stats(timestamptz, text), public.verify_chain(),
  public.hit_digest(public.hits), public.tz_offset_min(text, timestamptz) to authenticated;
grant all on public.settings, public.admins, public.hits, public.leaves, public.ip_info, public.hits_v to service_role;
grant execute on all functions in schema public to service_role;

-- Retencja: 12 miesięcy.
create extension if not exists pg_cron;
select cron.schedule('fagata-retention', '17 3 * * *', $$
  delete from public.hits where created_at < now() - interval '12 months';
  delete from public.ip_info i where last_seen < now() - interval '12 months';
$$);
