-- Disposable fixture only. Copy actual installed hours function exactly for parity.
alter table public.goodies_products add column restriction text not null default 'none';
alter table public.goodies_store_schedules add column accept_scheduled_orders boolean not null default false,
 add column scheduled_order_start_time time not null default '10:00',
 add column scheduled_order_timezone text not null default 'UTC',
 add column delivery_modes text[] not null default array['Delivery','Pickup'];
update public.goodies_store_schedules set hours='{"Sunday":{"open":"00:00","close":"00:00"},"Monday":{"open":"00:00","close":"00:00"},"Tuesday":{"open":"00:00","close":"00:00"},"Wednesday":{"open":"00:00","close":"00:00"},"Thursday":{"open":"00:00","close":"00:00"},"Friday":{"open":"00:00","close":"00:00"},"Saturday":{"open":"00:00","close":"00:00"}}';
select wantiss_discovery_private.enqueue_goodies_publication('product','10000000-0000-4000-8000-000000000001');
select wantiss_discovery_private.invalidate_goodies_merchant('20000000-0000-4000-8000-000000000001',true);
CREATE OR REPLACE FUNCTION public.goodies_hours_allow_order(p_hours jsonb, p_timezone text, p_at timestamp with time zone)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
  v_days text[] := array['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  v_local timestamp without time zone;
  v_day_index integer;
  v_today jsonb;
  v_yesterday jsonb;
  v_open time without time zone;
  v_close time without time zone;
  v_prev_open time without time zone;
  v_prev_close time without time zone;
  v_local_time time without time zone;
begin
  if p_at is null or p_hours is null or pg_catalog.jsonb_typeof(p_hours) <> 'object'
     or p_hours = '{}'::jsonb then
    return false;
  end if;

  begin
    v_local := p_at at time zone coalesce(nullif(pg_catalog.btrim(p_timezone), ''), 'UTC');
  exception when others then
    return false;
  end;

  v_day_index := extract(dow from v_local)::integer;
  v_local_time := v_local::time;
  v_today := p_hours -> v_days[v_day_index + 1];
  v_yesterday := p_hours -> v_days[((v_day_index + 6) % 7) + 1];

  if v_today is not null
     and pg_catalog.jsonb_typeof(v_today) = 'object'
     and coalesce(v_today ->> 'closed', 'false') <> 'true'
     and coalesce(v_today ->> 'open', '') ~ '^([0-9]|[01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
     and coalesce(v_today ->> 'close', '') ~ '^([0-9]|[01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' then
    v_open := (v_today ->> 'open')::time;
    v_close := (v_today ->> 'close')::time;

    if v_open < v_close and v_local_time >= v_open and v_local_time < v_close then
      return true;
    elsif v_open >= v_close and v_local_time >= v_open then
      return true;
    end if;
  end if;

  -- A previous day's overnight opening window may still be active after midnight.
  if v_yesterday is not null
     and pg_catalog.jsonb_typeof(v_yesterday) = 'object'
     and coalesce(v_yesterday ->> 'closed', 'false') <> 'true'
     and coalesce(v_yesterday ->> 'open', '') ~ '^([0-9]|[01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
     and coalesce(v_yesterday ->> 'close', '') ~ '^([0-9]|[01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' then
    v_prev_open := (v_yesterday ->> 'open')::time;
    v_prev_close := (v_yesterday ->> 'close')::time;

    if v_prev_open >= v_prev_close and v_local_time < v_prev_close then
      return true;
    end if;
  end if;

  return false;
end;
$function$;
