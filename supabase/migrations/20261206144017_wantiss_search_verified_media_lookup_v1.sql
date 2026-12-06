-- Homepage exact-code and visual lookup. The shared registry has no public
-- table access. A feature needs a real source adapter and a search release.
set local lock_timeout='3s';
set local statement_timeout='30s';
create table wantiss_discovery_private.search_codes(
 feature text collate "C" not null,
 kind text collate "C" not null,
 source_id uuid not null,
 qr_token uuid not null default gen_random_uuid() unique,
 barcode text collate "C",
 primary key(feature,kind,source_id),
 check(barcode is null or barcode ~ '^[A-Za-z0-9._-]{3,64}$')
);
create index search_codes_barcode_idx on wantiss_discovery_private.search_codes(barcode,feature,kind,source_id)
 where barcode is not null;
create table wantiss_discovery_private.search_visual_signatures(
 feature text collate "C" not null,kind text collate "C" not null,source_id uuid not null,
 object_id uuid not null,object_version text not null,signature bit(64) not null,
 primary key(feature,kind,source_id)
);
alter table wantiss_discovery_private.search_codes enable row level security;
alter table wantiss_discovery_private.search_visual_signatures enable row level security;
revoke all on wantiss_discovery_private.search_codes,wantiss_discovery_private.search_visual_signatures from public,anon,authenticated,service_role;

create function wantiss_discovery_private.eligible_search_entry(
 p_feature text,p_kind text,p_id uuid,p_market uuid,p_until timestamptz)
returns jsonb language plpgsql stable set search_path='' as $$
declare policy record; visible_media boolean;
begin
 select * into strict policy from wantiss_discovery_private.discovery_release_decision(p_feature,p_market,'search');
 if not policy.allowed then return null; end if;
 if p_feature='goodies' then
  select exists(select from wantiss_discovery_private.discovery_release_decision(p_feature,p_market,'viewMedia') media
    where media.allowed and media.policy_revision=policy.policy_revision) into visible_media;
  return wantiss_discovery_private.goodies_authorized_entry(p_kind,p_id,p_market,
   least(p_until,coalesce(policy.policy_expires_at,'infinity'::timestamptz)),policy.policy_revision,visible_media);
 end if;
 return null;
end$$;

-- Use the same bounded per-session budget as typed search. No code, image,
-- signature, or individual search event is stored by a lookup request.
create function wantiss_discovery_private.allow_lookup_request(p_session uuid)
returns boolean language plpgsql set search_path='' as $$
declare ts timestamptz:=pg_catalog.clock_timestamp();
begin
 if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(p_session::text,603200)) then return false; end if;
 delete from wantiss_discovery_private.search_budgets b where b.session_id in (
   select z.session_id from wantiss_discovery_private.search_budgets z
   where z.window_start<ts-interval '10 seconds' order by z.window_start limit 32 for update skip locked);
 insert into wantiss_discovery_private.search_budgets as b(session_id,window_start,requests)
 values(p_session,ts,1) on conflict(session_id) do update
 set requests=case when b.window_start<=ts-interval '10 seconds' then 1 else b.requests+1 end,
     window_start=case when b.window_start<=ts-interval '10 seconds' then ts else b.window_start end
 where b.window_start<=ts-interval '10 seconds' or b.requests<12;
 return found;
end$$;

create function private.wantiss_search_lookup_v1(p_market uuid,p_context text,p_mode text,p_value text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare c record; item jsonb; entries jsonb:='[]'; hit record; ttl timestamptz;
begin
 if p_mode is null or p_mode not in ('qr','barcode','image') or p_value is null
 or (p_mode='qr' and p_value !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
 or (p_mode='barcode' and p_value !~ '^[A-Za-z0-9._-]{3,64}$')
 or (p_mode='image' and p_value !~ '^[01]{64}$')
 then return wantiss_discovery_private.feed_error('INVALID_REQUEST'); end if;
 select * into strict c from wantiss_discovery_private.feed_context(p_market);
 if c.error_code is not null then return wantiss_discovery_private.feed_error(c.error_code); end if;
 if p_context is distinct from c.context_revision then return wantiss_discovery_private.feed_error('CONTEXT_CHANGED'); end if;
 if not wantiss_discovery_private.allow_lookup_request(c.session_id) then return wantiss_discovery_private.feed_error('RATE_LIMITED',true); end if;
 ttl:=c.valid_until;
 for hit in
  select q.feature,q.kind,q.source_id,q.object_id,q.object_version,q.distance from (
   (select r.feature,r.kind,r.source_id,null::uuid object_id,null::text object_version,0::bigint distance
    from wantiss_discovery_private.search_codes r where p_mode='qr' and r.qr_token=(case when p_mode='qr' then p_value::uuid end))
   union all
   (select r.feature,r.kind,r.source_id,null::uuid,null::text,0::bigint
    from wantiss_discovery_private.search_codes r
    join wantiss_discovery_private.candidate_markets m
      on (m.feature,m.kind,m.source_id)=(r.feature,r.kind,r.source_id::text)
    where p_mode='barcode' and r.barcode=p_value and m.market_id=p_market)
   union all
   (select v.feature,v.kind,v.source_id,v.object_id,v.object_version,pg_catalog.bit_count(v.signature # (case when p_mode='image' then p_value::bit(64) end))
    from wantiss_discovery_private.search_visual_signatures v
    join wantiss_discovery_private.candidate_markets m on (m.feature,m.kind,m.source_id)=(v.feature,v.kind,v.source_id::text)
    where p_mode='image' and m.market_id=p_market
      and exists(select from wantiss_discovery_private.discovery_release_decision(v.feature,p_market,'search') g where g.allowed)
      and pg_catalog.bit_count(v.signature # (case when p_mode='image' then p_value::bit(64) end))<=12)
  ) q order by q.distance,q.feature,q.kind,q.source_id limit 100
 loop
   item:=wantiss_discovery_private.eligible_search_entry(hit.feature,hit.kind,hit.source_id,p_market,ttl);
   if item is null then continue; end if;
   if p_mode='image' and not exists(select from pg_catalog.jsonb_array_elements(item->'listing'->'media') m
     where m->>'id'=hit.object_id::text and m->>'version'=hit.object_version) then continue; end if;
   entries:=entries||pg_catalog.jsonb_build_array(item);
   ttl:=least(ttl,(item->'listing'->>'validUntil')::timestamptz);
   if pg_catalog.jsonb_array_length(entries)>=12 then exit; end if;
 end loop;
 select * into strict c from wantiss_discovery_private.feed_context(p_market);
 if c.error_code is not null then return wantiss_discovery_private.feed_error(c.error_code); end if;
 if c.context_revision is distinct from p_context then return wantiss_discovery_private.feed_error('CONTEXT_CHANGED'); end if;
 if ttl<=pg_catalog.clock_timestamp() then return wantiss_discovery_private.feed_error('TEMPORARY_FAILURE',true); end if;
 return pg_catalog.jsonb_build_object('v',1,'surface','search','feature','goodies',
   'requestId',pg_catalog.gen_random_uuid()::text,'contextRevision',c.context_revision,
   'serverTime',wantiss_discovery_private.feed_utc(pg_catalog.now()),'validUntil',wantiss_discovery_private.feed_utc(ttl),
   'entries',entries,'hasMore',false,'nextCursor',null);
end$$;

create function public.wantiss_search_lookup_v1(p_market uuid,p_context text,p_mode text,p_value text)
returns jsonb language sql volatile set search_path='' as $$
 select private.wantiss_search_lookup_v1(p_market,p_context,p_mode,p_value)
$$;

-- Only the original Goodies owner/manager can bind identifiers to a listing.
-- Disabled and pending listings still cannot be found by buyers.
create function private.wantiss_vendor_goodies_listing_code(p_id uuid,p_barcode text,p_write boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare merchant uuid; r wantiss_discovery_private.search_codes%rowtype;
begin
 select p.business_id into merchant from public.goodies_products p where p.id=p_id;
 if auth.uid() is null or merchant is null or not private.goodies_merchant_can_operate(merchant)
 or not exists(select from public.business_members m where m.business_id=merchant and m.user_id=auth.uid() and m.role in ('owner','admin'))
 then raise exception 'Listing manager required' using errcode='42501'; end if;
 if p_write then
  if p_barcode is not null and p_barcode !~ '^[A-Za-z0-9._-]{3,64}$' then
   raise exception 'Invalid exact code' using errcode='22023'; end if;
  insert into wantiss_discovery_private.search_codes(feature,kind,source_id,barcode)
  values('goodies','product',p_id,p_barcode)
  on conflict(feature,kind,source_id) do update set barcode=excluded.barcode;
 end if;
 select * into r from wantiss_discovery_private.search_codes where feature='goodies' and kind='product' and source_id=p_id;
 return pg_catalog.jsonb_build_object('barcode',r.barcode,'listingUrl',
  case when r.qr_token is not null then 'https://wantiss.app/listing/'||r.qr_token::text end);
end$$;

create function public.wantiss_vendor_goodies_listing_code(p_id uuid,p_barcode text default null,p_write boolean default false)
returns jsonb language sql set search_path='' as $$
 select private.wantiss_vendor_goodies_listing_code(p_id,p_barcode,p_write)
$$;

revoke all on function wantiss_discovery_private.eligible_search_entry(text,text,uuid,uuid,timestamptz),
 wantiss_discovery_private.allow_lookup_request(uuid),private.wantiss_search_lookup_v1(uuid,text,text,text),
 public.wantiss_search_lookup_v1(uuid,text,text,text),private.wantiss_vendor_goodies_listing_code(uuid,text,boolean),
 public.wantiss_vendor_goodies_listing_code(uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function private.wantiss_search_lookup_v1(uuid,text,text,text),public.wantiss_search_lookup_v1(uuid,text,text,text),
 private.wantiss_vendor_goodies_listing_code(uuid,text,boolean),public.wantiss_vendor_goodies_listing_code(uuid,text,boolean)
 to authenticated;
