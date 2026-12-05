-- Phase 5 full audit: canonical listing identity and bounded schedule validity.
-- No source DML, policy approval, provider enablement, grants or application release.
set local lock_timeout='3s';
set local statement_timeout='30s';
do $$begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled)
 or exists(select 1 from wantiss_discovery_private.candidates)
 or exists(select 1 from wantiss_discovery_private.feature_release_current)
 then raise exception 'Audit correction expects gated discovery';end if;
end$$;

-- Cap cached availability at known schedule boundaries, without changing admission.
-- The minute boundary covers the rolling scheduled-order grid; the calendar
-- boundaries cover second-precision opening/closing and overnight hours.
create function wantiss_discovery_private.goodies_schedule_deadline(p_hours jsonb,p_zone text,p_at timestamptz,p_until timestamptz)
returns timestamptz language plpgsql stable security invoker set search_path='' as $$
declare v_zone text;v_day date;v_date date;v_row jsonb;v_open time;v_close time;v_bound timestamptz;v_until timestamptz;v_step integer;v_offset interval;
 v_days text[]:=array['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
begin
 if p_at is null or p_until is null or not pg_catalog.isfinite(p_at) or not pg_catalog.isfinite(p_until) or p_until<=p_at
 or p_hours is null or pg_catalog.jsonb_typeof(p_hours)<>'object' or p_hours='{}'::jsonb then return p_at;end if;
 v_zone:=coalesce(nullif(pg_catalog.btrim(p_zone),''),'UTC');
 if not exists(select 1 from pg_catalog.pg_timezone_names z where z.name=v_zone) then return p_at;end if;
 v_until:=least(p_until,p_at+interval '5 seconds',pg_catalog.date_trunc('minute',p_at)+interval '1 minute');
 v_day:=(p_at at time zone v_zone)::date;
 for v_step in -1..1 loop
  v_date:=v_day+v_step;
  v_bound:=v_date::timestamp at time zone v_zone;
  if v_bound>p_at then v_until:=least(v_until,v_bound);end if;
  v_row:=p_hours->v_days[extract(dow from v_date)::integer+1];
  if pg_catalog.jsonb_typeof(v_row)='object' and coalesce(v_row->>'closed','false')<>'true'
  and coalesce(v_row->>'open','') ~ '^([0-9]|[01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
  and coalesce(v_row->>'close','') ~ '^([0-9]|[01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' then
   v_open:=(v_row->>'open')::time;v_close:=(v_row->>'close')::time;
   v_bound:=(v_date+v_open) at time zone v_zone;
   if v_bound>p_at then v_until:=least(v_until,v_bound);end if;
   v_bound:=((v_date+case when v_open>=v_close then 1 else 0 end)+v_close) at time zone v_zone;
   if v_bound>p_at then v_until:=least(v_until,v_bound);end if;
  end if;
 end loop;
 -- A DST/offset jump can change the hours predicate before a nominal local
 -- boundary. At most five whole-second probes, only when an offset changes.
 v_offset:=(p_at at time zone v_zone)-(p_at at time zone 'UTC');
 if (v_until at time zone v_zone)-(v_until at time zone 'UTC') is distinct from v_offset then
  select min(t.instant) into v_bound from pg_catalog.generate_series(pg_catalog.date_trunc('second',p_at)+interval '1 second',v_until,interval '1 second') t(instant)
  where (t.instant at time zone v_zone)-(t.instant at time zone 'UTC') is distinct from v_offset;
  v_until:=least(v_until,v_bound);
 end if;
 return v_until;
end$$;
revoke all on function wantiss_discovery_private.goodies_schedule_deadline(jsonb,text,timestamptz,timestamptz) from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION wantiss_discovery_private.goodies_feed_entry(p_kind text, p_id uuid, p_market uuid, p_until timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare c record;p record;v_av record;v_merch record;v_release record;v_price jsonb;v_ref jsonb;v_until timestamptz;v_entry jsonb;
begin
 if not wantiss_discovery_private.goodies_candidate_for_surface(p_kind,p_id,p_market,'discover') then return null;end if;
 select * into c from wantiss_discovery_private.candidates where feature='goodies' and kind=p_kind and source_id=p_id::text;
 select * into p from wantiss_discovery_private.goodies_projection(p_kind,p_id);
 if not found or p.title is distinct from c.search_title or p.source_updated_at is distinct from c.source_updated_at then return null;end if;
 -- Conservative initial public standard-product slice. Existing OTC is not
 -- declared illegal; omitted pending feature-specific customer admission.
 if p_kind='product' then
  if not exists(select 1 from public.goodies_products x where x.id=p_id and x.restriction='none') then return null;end if;
  v_price:=wantiss_discovery_private.goodies_base_price(p_kind,p_id);
  if v_price is null then return null;end if;
 elsif not exists(select 1 from public.goodies_products x where x.business_id=p_id and x.restriction='none'
  and wantiss_discovery_private.goodies_stock_eligible(x.review_status,x.is_available,x.stock,x.restriction,x.name,x.description)
  and wantiss_discovery_private.goodies_usd_minor(x.price) is not null) then return null;
 end if;
 select * into strict v_av from wantiss_discovery_private.goodies_availability_at(p_kind,p_id,pg_catalog.now());
 select * into strict v_merch from wantiss_discovery_private.goodies_merchant_eligibility(p.business_id);
 select * into strict v_release from wantiss_discovery_private.discovery_release_decision('goodies',p_market,'discover');
 if not v_av.eligible or not v_merch.eligible or not v_release.allowed then return null;end if;
 v_until:=least(p_until,coalesce(v_merch.next_recheck_at,'infinity'::timestamptz),coalesce(v_release.policy_expires_at,'infinity'::timestamptz));
 select wantiss_discovery_private.goodies_schedule_deadline(s.hours,s.scheduled_order_timezone,pg_catalog.now(),v_until) into v_until from public.goodies_store_schedules s where s.business_id=p.business_id;
 if v_until is null then return null;end if;
 if v_until<=pg_catalog.now() then return null;end if;
 v_ref:=pg_catalog.jsonb_build_object('feature','goodies','kind',p_kind,'sourceId',p_id::text);
 v_entry:=pg_catalog.jsonb_build_object('ref',v_ref,'sourceRevision',c.source_revision,'title',p.title,'categoryIds','[]'::jsonb,'media','[]'::jsonb,'availability',v_av.availability,'marketIds',pg_catalog.jsonb_build_array(p_market::text),'sourceUpdatedAt',wantiss_discovery_private.feed_utc(p.source_updated_at),'observedAt',wantiss_discovery_private.feed_utc(pg_catalog.now()),'validUntil',wantiss_discovery_private.feed_utc(v_until),'target',pg_catalog.jsonb_build_object('type','listing','ref',v_ref));
 if v_price is not null then v_entry:=v_entry||pg_catalog.jsonb_build_object('price',v_price);end if;
 return pg_catalog.jsonb_build_object('type','listing','entryId',pg_catalog.format('[%s,%s,%s]',pg_catalog.to_json('goodies'::text),pg_catalog.to_json(p_kind),pg_catalog.to_json(p_id::text)),'listing',v_entry);
end$function$

