-- Phase 6.1 restricted internal acceptance candidate. NOT an installed migration.
-- No policy, merchant, audience, adapter, schedule, client grant or commercial
-- release is created. Existing public release decision remains unchanged.
set local lock_timeout='3s';
set local statement_timeout='30s';
do $baseline$begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled)
 or exists(select 1 from wantiss_discovery_private.feature_release_current)
 or exists(select 1 from wantiss_discovery_private.candidates)
 or exists(select 1 from wantiss_discovery_private.ref_work where claim_token is not null)
 or exists(select 1 from wantiss_discovery_private.scope_work where claim_token is not null)
 then raise exception 'Expected closed discovery baseline';end if;
end$baseline$;

-- Only privileged operators may enroll explicitly designated identities.
-- Dedicated buyer account AND exact live session, not a client flag, claimed
-- email, raw_user_meta_data, device ID or general staff/vendor entitlement.
create table wantiss_discovery_private.goodies_preview_audience(
 grant_id uuid primary key default gen_random_uuid(),
 revision uuid not null references wantiss_discovery_private.feature_release_revisions(revision),
 account_id uuid not null references auth.users(id) on delete cascade,
 session_id uuid not null references auth.sessions(id) on delete cascade,
 expires_at timestamptz not null check(isfinite(expires_at)),
 unique(revision,session_id)
);
create table wantiss_discovery_private.goodies_preview_sources(
 revision uuid not null references wantiss_discovery_private.feature_release_revisions(revision),
 business_id uuid not null references public.businesses(id) on delete cascade,
 primary key(revision,business_id)
);
alter table wantiss_discovery_private.goodies_preview_audience enable row level security;
alter table wantiss_discovery_private.goodies_preview_sources enable row level security;
revoke all on wantiss_discovery_private.goodies_preview_audience,wantiss_discovery_private.goodies_preview_sources from public,anon,authenticated,service_role;

-- Only an explicitly approved, time-limited internal-preview policy qualifies.
-- Search stays disabled; this does not authorize a public commercial market.
create function wantiss_discovery_private.goodies_preview_policy(p_market uuid)
returns table(revision uuid,expires_at timestamptz,allow_media boolean)
language sql stable security invoker set search_path='' as $$
 select r.revision,r.effective_until,r.allow_media
 from wantiss_discovery_private.feature_release_current c
 join wantiss_discovery_private.feature_release_revisions r using(feature,market_id,revision)
 join public.wantiss_shopping_markets m on m.market_id=c.market_id
 where c.feature='goodies' and c.market_id=p_market and m.is_listed
 and r.lifecycle='internal_preview' and r.operational_state='normal'
 and r.contract_version=1 and r.allow_discover and not r.allow_search
 and r.approval_ref is not null and r.evidence_ref is not null
 and r.effective_from<=pg_catalog.now()
 and r.effective_until is not null and r.effective_until>pg_catalog.now()
$$;

create function wantiss_discovery_private.goodies_preview_buyer_grant(p_market uuid)
returns table(grant_id uuid,valid_until timestamptz)
language plpgsql stable security invoker set search_path='' as $$
declare v_user uuid;v_session uuid;
begin
 begin
  v_user:=auth.uid();v_session:=(auth.jwt()->>'session_id')::uuid;
 exception when invalid_text_representation then return;end;
 if v_user is null or v_session is null or auth.jwt()->>'role' is distinct from 'authenticated' then return;end if;
 -- No mixed buyer/vendor/courier account is accepted for this initial test.
 if not exists(select 1 from public.account_modes a where a.user_id=v_user and a.mode='buyer')
 or exists(select 1 from public.account_modes a where a.user_id=v_user and a.mode<>'buyer')
 or private.goodies_customer_can_access() is distinct from true then return;end if;
 return query select a.grant_id,least(a.expires_at,p.expires_at,coalesce(s.not_after,'infinity'::timestamptz))
 from wantiss_discovery_private.goodies_preview_policy(p_market) p
 join wantiss_discovery_private.goodies_preview_audience a on a.revision=p.revision
 join auth.sessions s on s.id=a.session_id and s.user_id=a.account_id
 join auth.users u on u.id=s.user_id
 where a.account_id=v_user and a.session_id=v_session and a.expires_at>pg_catalog.now()
 and (s.not_after is null or s.not_after>pg_catalog.now())
 and u.deleted_at is null and not coalesce(u.is_anonymous,false)
 and (u.banned_until is null or u.banned_until<=pg_catalog.now());
end$$;

-- Public release decision remains the authoritative non-preview path.
-- Only existing customer gateways use the separate audience-aware decision.
create function wantiss_discovery_private.discovery_consumer_decision(p_feature text,p_market uuid,p_capability text)
returns table(allowed boolean,reason text,policy_revision uuid,policy_expires_at timestamptz)
language plpgsql stable security invoker set search_path='' as $$
declare p record;g record;
begin
 if p_feature='goodies' and p_capability in ('discover','viewMedia') then
  select * into p from wantiss_discovery_private.goodies_preview_policy(p_market);
  if found then
   select * into g from wantiss_discovery_private.goodies_preview_buyer_grant(p_market);
   if found then
    return query select (p_capability='discover' or p.allow_media),
     case when p_capability='discover' or p.allow_media then 'AVAILABLE' else 'CAPABILITY_DENIED' end::text,
     p.revision,g.valid_until;
    return;
   end if;
  end if;
 end if;
 return query select d.allowed,d.reason,d.policy_revision,d.policy_expires_at
 from wantiss_discovery_private.discovery_release_decision(p_feature,p_market,p_capability) d;
end$$;

-- Projection may run without a buyer JWT, but only within the current
-- explicitly selected business scope. Public policies retain existing rules.
create function wantiss_discovery_private.goodies_preview_source_allowed(p_market uuid,p_business uuid,p_release uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce(p_release is not null and (
 exists(select 1 from wantiss_discovery_private.goodies_preview_policy(p_market) p
 join wantiss_discovery_private.goodies_preview_sources s on s.revision=p.revision
 where p.revision=p_release and s.business_id=p_business)
 or exists(select 1 from (values ('discover'),('search')) v(capability)
 cross join lateral wantiss_discovery_private.discovery_release_decision('goodies',p_market,v.capability) d
 where d.allowed and d.policy_revision=p_release)
 ),false)
$$;

create or replace function wantiss_discovery_private.discovery_projection_revision(p_feature text,p_market uuid)
returns uuid language sql stable security invoker set search_path='' as $$
 select coalesce((select policy_revision from wantiss_discovery_private.discovery_release_decision(p_feature,p_market,'discover') where allowed),
 (select policy_revision from wantiss_discovery_private.discovery_release_decision(p_feature,p_market,'search') where allowed),
 (select p.revision from wantiss_discovery_private.goodies_preview_policy(p_market) p where p_feature='goodies'))
$$;

create or replace function wantiss_discovery_private.lock_current_goodies_release_claim(p_kind text,p_id uuid,p_token uuid,p_claim uuid,p_business uuid,p_scope uuid,p_revision text,p_market uuid,p_release uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_release is null or not wantiss_discovery_private.lock_current_goodies_market_claim(p_kind,p_id,p_token,p_claim,p_business,p_scope,p_revision,p_market) then return false;end if;
 if not coalesce(wantiss_discovery_private.lock_discovery_release('goodies',p_market)=p_release,false) then return false;end if;
 if exists(select 1 from wantiss_discovery_private.goodies_preview_policy(p_market) where revision=p_release) then
  perform 1 from wantiss_discovery_private.goodies_preview_sources where revision=p_release and business_id=p_business for share;
  if not found then return false;end if;
 end if;
 return wantiss_discovery_private.goodies_preview_source_allowed(p_market,p_business,p_release);
end$$;

create or replace function wantiss_discovery_private.goodies_candidate_for_surface(p_kind text,p_id uuid,p_market uuid,p_capability text)
returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce(p_capability in ('discover','search','viewMedia')
 and p_market=wantiss_discovery_private.goodies_ref_market(p_kind,p_id)
 and exists(select 1 from wantiss_discovery_private.discovery_consumer_decision('goodies',p_market,p_capability) d
 cross join lateral wantiss_discovery_private.goodies_ref_revision(p_kind,p_id) r
 where d.allowed and wantiss_discovery_private.goodies_preview_source_allowed(p_market,r.business_id,d.policy_revision))
 and wantiss_discovery_private.goodies_candidate_is_current(p_kind,p_id),false)
$$;

create or replace function wantiss_discovery_private.feed_context(p_market uuid)
returns table(account_id uuid,session_id uuid,market_id uuid,context_revision text,valid_until timestamptz,error_code text)
language plpgsql stable security invoker set search_path='' as $$
declare v_user uuid;v_session uuid;v_pref uuid;v_pref_time timestamptz;v_session_end timestamptz;v_boundary timestamptz;v_policy jsonb;v_error text;v_revision text;v_until timestamptz;v_preview uuid;v_preview_until timestamptz;v_preview_sources jsonb;
begin
 begin
  v_user:=auth.uid();
  v_session:=(auth.jwt()->>'session_id')::uuid;
 exception when invalid_text_representation then v_user:=null;v_session:=null;end;
 if v_user is null or v_session is null or auth.jwt()->>'role' is distinct from 'authenticated' then v_error:='AUTH_REQUIRED';
 else
  select s.not_after into v_session_end from auth.sessions s join auth.users u on u.id=s.user_id
  where s.id=v_session and s.user_id=v_user and (s.not_after is null or s.not_after>pg_catalog.now())
  and u.deleted_at is null and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=pg_catalog.now());
  if not found then v_error:='AUTH_REQUIRED';
  elsif not exists(select 1 from public.account_modes a where a.user_id=v_user and a.mode='buyer') or not private.goodies_customer_can_access() then v_error:='FORBIDDEN';
  elsif p_market is null or not exists(select 1 from public.wantiss_shopping_markets m where m.market_id=p_market and m.is_listed) then v_error:='MARKET_UNAVAILABLE';
  else
   select p.market_id,p.updated_at into v_pref,v_pref_time from public.wantiss_shopping_preferences p where p.user_id=v_user;
   if v_pref is not null and v_pref<>p_market then v_error:='CONTEXT_CHANGED';end if;
  end if;
 end if;
 if v_error is not null then return query select null::uuid,null::uuid,null::uuid,null::text,null::timestamptz,v_error;return;end if;
 -- Future start/expiry of existing customer restrictions caps presentation TTL.
 select min(x.boundary) into v_boundary from public.wantiss_admin_account_restrictions r
 cross join lateral (values(r.starts_at),(r.ends_at)) x(boundary)
 where r.target_user_id=v_user and r.scope in ('all','GoodiesCustomer') and r.status='active' and x.boundary>pg_catalog.now();
 select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(c.feature,c.revision) order by c.feature) into v_policy from wantiss_discovery_private.feature_release_current c where c.market_id=p_market;
 v_revision:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(v_user,v_session,p_market,v_pref,v_pref_time,v_policy)::text,'UTF8')),'hex');
 v_until:=least(pg_catalog.now()+interval '5 seconds',coalesce(v_session_end,'infinity'::timestamptz),coalesce(v_boundary,'infinity'::timestamptz));
 select g.grant_id,g.valid_until into v_preview,v_preview_until from wantiss_discovery_private.goodies_preview_buyer_grant(p_market) g;
 if found then
  -- Source enrollment changes invalidate preview contexts and cursors too.
  select pg_catalog.jsonb_agg(s.business_id order by s.business_id) into v_preview_sources
  from wantiss_discovery_private.goodies_preview_policy(p_market) p
  join wantiss_discovery_private.goodies_preview_sources s on s.revision=p.revision;
  v_revision:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(v_revision,v_preview,v_preview_until,v_preview_sources)::text,'UTF8')),'hex');
  v_until:=least(v_until,v_preview_until);
 end if;
 return query select v_user,v_session,p_market,v_revision,v_until,null::text;
end$$;

create or replace function private.wantiss_discovery_feed_v1(p_market uuid,p_request jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare c record;v_cursor wantiss_discovery_private.feed_cursors%rowtype;v_limit integer;v_input uuid;v_after_kind text:='';v_after_source text:='';v_gen uuid;v_next uuid;v_entry jsonb;v_entries jsonb:='[]';v_count integer:=0;v_scan integer:=0;v_more boolean:=false;r record;v_expiry timestamptz;v_valid timestamptz;
begin
 -- Bounded supported channel only. No ranking/filter semantics invented.
 if p_request is null or pg_catalog.jsonb_typeof(p_request)<>'object' or pg_catalog.octet_length(p_request::text)>8192 then return wantiss_discovery_private.feed_error('INVALID_REQUEST');end if;
 if exists(select 1 from pg_catalog.jsonb_object_keys(p_request) k where k not in ('v','channel','contextRevision','limit','cursor')) or p_request->'v' is distinct from '1'::jsonb or p_request->>'channel' is distinct from 'forYou'
 or pg_catalog.jsonb_typeof(p_request->'limit') is distinct from 'number' or coalesce(p_request->>'limit','') !~ '^([1-9]|[1-3][0-9]|40)$'
 or pg_catalog.jsonb_typeof(p_request->'contextRevision') is distinct from 'string' or coalesce(p_request->>'contextRevision','') !~ '^[0-9a-f]{64}$'
 then return wantiss_discovery_private.feed_error('INVALID_REQUEST');end if;
 v_limit:=(p_request->>'limit')::integer;
 if p_request?'cursor' then
  if pg_catalog.jsonb_typeof(p_request->'cursor') is distinct from 'string' or coalesce(p_request->>'cursor','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return wantiss_discovery_private.feed_error('INVALID_REQUEST');end if;
  v_input:=(p_request->>'cursor')::uuid;
 end if;
 select * into strict c from wantiss_discovery_private.feed_context(p_market);
 if c.error_code is not null then return wantiss_discovery_private.feed_error(c.error_code);end if;
 if c.context_revision<>p_request->>'contextRevision' then return wantiss_discovery_private.feed_error('CONTEXT_CHANGED');end if;
 if not exists(select 1 from wantiss_discovery_private.source_adapters a where a.feature='goodies' and a.enabled)
 or not exists(select 1 from wantiss_discovery_private.discovery_consumer_decision('goodies',p_market,'discover') where allowed) then return wantiss_discovery_private.feed_error('UNAVAILABLE');end if;
 -- Serialize cursor creation per session, never accept arbitrary offset.
 if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(c.session_id::text,551200)) then return wantiss_discovery_private.feed_error('RATE_LIMITED',true);end if;
 v_gen:=pg_catalog.gen_random_uuid();v_expiry:=pg_catalog.now()+interval '60 seconds';
 if v_input is not null then
  select * into v_cursor from wantiss_discovery_private.feed_cursors t where t.token=v_input and t.account_id=c.account_id and t.session_id=c.session_id and t.market_id=p_market and t.context_revision=c.context_revision and t.expires_at>pg_catalog.now();
  if not found then return wantiss_discovery_private.feed_error('CURSOR_EXPIRED');end if;
  v_after_kind:=v_cursor.after_kind;v_after_source:=v_cursor.after_source;v_gen:=v_cursor.generation;v_expiry:=v_cursor.expires_at;
 end if;
 v_valid:=c.valid_until;
 -- Identity keyset is immutable across revisions. Newly inserted earlier
 -- identities wait for refresh. Scan at most 200 hints + one lookahead.
 for r in select m.kind,m.source_id from wantiss_discovery_private.candidate_markets m
 where m.market_id=p_market and m.feature='goodies' and (m.kind,m.source_id)>(v_after_kind collate "C",v_after_source collate "C")
 order by m.kind,m.source_id limit 201
 loop
  if v_scan=200 or v_count=v_limit then v_more:=true;exit;end if;
  v_scan:=v_scan+1;v_after_kind:=r.kind;v_after_source:=r.source_id;
  v_entry:=wantiss_discovery_private.goodies_feed_entry(r.kind,r.source_id::uuid,p_market,c.valid_until);
  if v_entry is not null then
   v_entries:=v_entries||pg_catalog.jsonb_build_array(v_entry);v_count:=v_count+1;
   v_valid:=least(v_valid,(v_entry->'listing'->>'validUntil')::timestamptz);
  end if;
 end loop;
 select * into strict c from wantiss_discovery_private.feed_context(p_market);
 if c.error_code is not null then return wantiss_discovery_private.feed_error(c.error_code);end if;
 if c.context_revision<>p_request->>'contextRevision' then return wantiss_discovery_private.feed_error('CONTEXT_CHANGED');end if;
 if not exists(select 1 from wantiss_discovery_private.source_adapters a where a.feature='goodies' and a.enabled) or not exists(select 1 from wantiss_discovery_private.discovery_consumer_decision('goodies',p_market,'discover') where allowed) then return wantiss_discovery_private.feed_error('UNAVAILABLE');end if;
 v_valid:=least(v_valid,c.valid_until);
 if v_valid<=pg_catalog.clock_timestamp() then return wantiss_discovery_private.feed_error('TEMPORARY_FAILURE',true);end if;
 if v_more then
  delete from wantiss_discovery_private.feed_cursors t where t.session_id=c.session_id and t.expires_at<=pg_catalog.now();
  -- Bound retained cursors per session. Retry of an evicted token refreshes.
  delete from wantiss_discovery_private.feed_cursors t where t.token in (select z.token from wantiss_discovery_private.feed_cursors z where z.session_id=c.session_id order by z.issued_at desc,z.token desc offset 31);
  insert into wantiss_discovery_private.feed_cursors(account_id,session_id,market_id,context_revision,generation,after_kind,after_source,expires_at)
  values(c.account_id,c.session_id,p_market,c.context_revision,v_gen,v_after_kind,v_after_source,v_expiry) returning token into v_next;
 end if;
 return pg_catalog.jsonb_build_object('v',1,'channel','forYou','requestId',pg_catalog.gen_random_uuid()::text,'contextRevision',c.context_revision,'generation',v_gen::text,'serverTime',wantiss_discovery_private.feed_utc(pg_catalog.now()),'entries',v_entries,'nextCursor',v_next,'hasMore',v_more,'coverage','partial','unavailableFeatures',pg_catalog.to_jsonb(array['woulib','services','globiz','konsoliss','stayz','flyz','habita','rideza','frenzies','artsLits','streamz','gatherz','glowz','prezo','topup','dealz','bidz','lutz','sourcingPlus']),'validUntil',wantiss_discovery_private.feed_utc(v_valid));
end$$;

create or replace function wantiss_discovery_private.goodies_feed_entry(p_kind text,p_id uuid,p_market uuid,p_until timestamptz)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare c record;p record;v_av record;v_merch record;v_release record;v_price jsonb;v_ref jsonb;v_until timestamptz;v_entry jsonb;v_store record;v_category jsonb;v_media jsonb;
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
 select * into strict v_release from wantiss_discovery_private.discovery_consumer_decision('goodies',p_market,'discover');
 if not v_av.eligible or not v_merch.eligible or not v_release.allowed then return null;end if;
 v_until:=least(p_until,coalesce(v_merch.next_recheck_at,'infinity'::timestamptz),coalesce(v_release.policy_expires_at,'infinity'::timestamptz));
 select wantiss_discovery_private.goodies_schedule_deadline(s.hours,s.scheduled_order_timezone,pg_catalog.now(),v_until) into v_until from public.goodies_store_schedules s where s.business_id=p.business_id;
 if v_until is null or v_until<=pg_catalog.now() then return null;end if;
 select s.store_id,pg_catalog.btrim(coalesce(nullif(pg_catalog.btrim(s.store_name),''),b.name)) display_name,s.category into v_store from public.goodies_store_schedules s join public.businesses b on b.id=s.business_id where s.business_id=p.business_id and s.is_live;
 if not found or v_store.store_id is null or char_length(v_store.store_id) not between 1 and 256 or v_store.store_id ~ '[[:cntrl:]]' or v_store.store_id<>pg_catalog.btrim(v_store.store_id) or char_length(v_store.display_name) not between 1 and 256 or v_store.display_name ~ '[[:cntrl:]]' then return null;end if;
 v_category:=case when v_store.category in ('restaurants','produce','beverages','bakery','meat','groceries','haitian','care','drugstore') then pg_catalog.jsonb_build_array('goodies:'||v_store.category) else '[]'::jsonb end;
 v_media:=wantiss_discovery_private.goodies_verified_media(p_kind,p_id,p.business_id,p_market);
 v_ref:=pg_catalog.jsonb_build_object('feature','goodies','kind',p_kind,'sourceId',p_id::text);
 v_entry:=pg_catalog.jsonb_build_object('ref',v_ref,'sourceRevision',c.source_revision,'title',p.title,'categoryIds',v_category,'merchant',pg_catalog.jsonb_build_object('publicId',v_store.store_id,'displayName',v_store.display_name),'media',v_media,'availability',v_av.availability,'marketIds',pg_catalog.jsonb_build_array(p_market::text),'sourceUpdatedAt',wantiss_discovery_private.feed_utc(p.source_updated_at),'observedAt',wantiss_discovery_private.feed_utc(pg_catalog.now()),'validUntil',wantiss_discovery_private.feed_utc(v_until),'target',pg_catalog.jsonb_build_object('type','listing','ref',v_ref));
 if v_price is not null then v_entry:=v_entry||pg_catalog.jsonb_build_object('price',v_price);end if;
 return pg_catalog.jsonb_build_object('type','listing','entryId',pg_catalog.format('["goodies","%s","%s"]',p_kind,p_id::text),'listing',v_entry);
end$$;

create or replace function wantiss_discovery_private.goodies_verified_media(p_kind text,p_id uuid,p_business uuid,p_market uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare v_url text;v_media jsonb;
begin
 if not exists(select 1 from wantiss_discovery_private.discovery_consumer_decision('goodies',p_market,'viewMedia') where allowed) then return '[]'::jsonb;end if;
 if exists(select 1 from wantiss_discovery_private.goodies_preview_policy(p_market) q
 where not wantiss_discovery_private.goodies_preview_source_allowed(p_market,p_business,q.revision)) then return '[]'::jsonb;end if;
 if p_kind='product' then
  select coalesce(nullif(p.photo_urls->>0,''),p.photo_url) into v_url from public.goodies_products p where p.id=p_id and p.business_id=p_business;
 elsif p_kind='merchant' and p_id=p_business then
  select coalesce(nullif(s.thumbnail_url,''),nullif(s.cover_url,''),s.logo_url) into v_url from public.goodies_store_schedules s where s.business_id=p_business;
 else return '[]'::jsonb;end if;
 if v_url is null or char_length(v_url)>2048 then return '[]'::jsonb;end if;
 select pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id',o.id::text,'type','image','width',d.width,'height',d.height,'thumbnailUrl',v_url,'version',o.version,'access','public'))
 into v_media from storage.objects o join storage.buckets b on b.id=o.bucket_id and b.public
 join wantiss_discovery_private.goodies_media_dimensions d on (d.object_id,d.object_version,d.etag)=(o.id,o.version,o.metadata->>'eTag')
 where o.bucket_id='listing-photos'
 and o.name like p_business::text||'/goodies/%'
 and o.name ~ '^[A-Za-z0-9_./-]+$' and o.name !~ '(^|/)\.\.?(/|$)'
 and v_url='https://ycbirmgppwavorwudlrv.supabase.co/storage/v1/object/public/'||o.bucket_id||'/'||o.name
 and o.metadata->>'mimetype' in ('image/jpeg','image/png','image/webp')
 and d.verified_at<=pg_catalog.now();
 return coalesce(v_media,'[]'::jsonb);
end$$;

create or replace function private.wantiss_goodies_discovery_route_v1(p_market uuid,p_context text,p_kind text,p_id uuid,p_source_revision text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c record;e jsonb;v_store text;
begin
 select * into strict c from wantiss_discovery_private.feed_context(p_market);
 if c.error_code is not null then return wantiss_discovery_private.feed_error(c.error_code);end if;
 if p_context is distinct from c.context_revision then return wantiss_discovery_private.feed_error('CONTEXT_CHANGED');end if;
 if p_kind is null or p_kind not in ('product','merchant') or p_id is null or coalesce(p_source_revision,'') !~ '^[0-9a-f]{64}$' then return wantiss_discovery_private.feed_error('INVALID_REQUEST');end if;
 e:=wantiss_discovery_private.goodies_feed_entry(p_kind,p_id,p_market,c.valid_until);
 if e is null or e->'listing'->>'sourceRevision' is distinct from p_source_revision then return wantiss_discovery_private.feed_error('UNAVAILABLE');end if;
 if c.valid_until<=pg_catalog.clock_timestamp() or (e->'listing'->>'validUntil')::timestamptz<=pg_catalog.clock_timestamp() then
  return wantiss_discovery_private.feed_error('UNAVAILABLE');
 end if;
 v_store:=e->'listing'->'merchant'->>'publicId';
 return pg_catalog.jsonb_build_object('v',1,'kind',p_kind,'sourceId',p_id::text,'storeId',v_store,'sourceRevision',p_source_revision,'contextRevision',c.context_revision);
end$$;

revoke all on all functions in schema wantiss_discovery_private from public,anon,authenticated,service_role;

-- Operator-only bounded internal acceptance worker candidate. NOT installed.
-- No cron schedule, external service, policy approval, enrollment or source writes.
-- Scope is one explicitly designated test merchant in its actual eligible market.
create function wantiss_discovery_private.goodies_preview_worker_ready(p_market uuid,p_business uuid)
returns uuid language sql stable security invoker set search_path='' as $$
 select p.revision from wantiss_discovery_private.goodies_preview_policy(p_market) p
 join wantiss_discovery_private.goodies_preview_sources src on src.revision=p.revision and src.business_id=p_business
 where p.expires_at>pg_catalog.clock_timestamp()
 and exists(select 1 from wantiss_discovery_private.goodies_regional_eligibility(p_business) g where g.eligible and g.market_id=p_market)
 and (select count(*) from wantiss_discovery_private.source_adapters where feature='goodies' and kind in ('product','merchant') and enabled)=2
 and exists(select 1 from wantiss_discovery_private.goodies_preview_audience a
 join auth.sessions s on s.id=a.session_id and s.user_id=a.account_id
 join auth.users u on u.id=s.user_id
 where a.revision=p.revision and a.expires_at>pg_catalog.clock_timestamp()
 and (s.not_after is null or s.not_after>pg_catalog.clock_timestamp())
 and u.deleted_at is null and not coalesce(u.is_anonymous,false)
 and (u.banned_until is null or u.banned_until<=pg_catalog.clock_timestamp())
 and exists(select 1 from public.account_modes m where m.user_id=u.id and m.mode='buyer')
 and not exists(select 1 from public.account_modes m where m.user_id=u.id and m.mode<>'buyer'))
$$;

create function wantiss_discovery_private.run_goodies_preview_batch(p_market uuid,p_business uuid,p_limit integer,p_lease_seconds integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_release uuid;w record;e record;v_expanded integer:=0;v_scope_retries integer:=0;v_claimed integer:=0;v_projected integer:=0;v_withdrawn integer:=0;v_retried integer:=0;v_lost integer:=0;
begin
 if p_market is null or p_business is null or p_limit is null or p_limit not between 1 and 10 or p_lease_seconds is null or p_lease_seconds not between 30 and 300 then raise exception 'Invalid internal worker bounds' using errcode='22023';end if;
 if auth.uid() is not null or pg_catalog.current_setting('transaction_isolation')<>'read committed' then raise exception 'Privileged no-session READ COMMITTED worker required' using errcode='42501';end if;
 v_release:=wantiss_discovery_private.goodies_preview_worker_ready(p_market,p_business);
 if v_release is null then return pg_catalog.jsonb_build_object('status','CLOSED');end if;
 if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('goodies-preview:'||p_business::text,651001)) then return pg_catalog.jsonb_build_object('status','BUSY');end if;
 -- Preserve the source engine's adapter -> scope revision -> work-row lock
 -- ordering before claiming work in this single bounded transaction.
 perform 1 from wantiss_discovery_private.source_adapters where feature='goodies' and kind in ('merchant','product') and enabled order by kind for share;
 if not exists(select 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=p_business::text) then
  perform wantiss_discovery_private.enqueue_goodies_merchant_scope(p_business);
 end if;
 perform 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=p_business::text for share;
 if not found or wantiss_discovery_private.goodies_preview_worker_ready(p_market,p_business) is distinct from v_release then return pg_catalog.jsonb_build_object('status','CLOSED');end if;
 -- Claim at most one designated merchant scope; never consume a public or
 -- another merchant's queue entry. Existing expansion validates generation,
 -- token, lease and enabled adapters. All ordinary source triggers remain.
 for w in with picked as (
  select x.scope_type,x.scope_id from wantiss_discovery_private.scope_work x
  where x.scope_type='goodiesMerchant' and x.scope_id=p_business::text and x.dirty and x.next_attempt_at<=pg_catalog.clock_timestamp()
  and (x.lease_until is null or x.lease_until<=pg_catalog.clock_timestamp()) and x.attempts<2147483647
  for update of x skip locked
 ) update wantiss_discovery_private.scope_work x set claim_token=pg_catalog.gen_random_uuid(),lease_until=pg_catalog.clock_timestamp()+pg_catalog.make_interval(secs=>p_lease_seconds),attempts=x.attempts+1
 from picked p where (x.scope_type,x.scope_id)=(p.scope_type,p.scope_id) returning x.*
 loop
  begin
   if wantiss_discovery_private.goodies_preview_worker_ready(p_market,p_business) is distinct from v_release then raise exception 'Preview gate changed';end if;
   select * into e from wantiss_discovery_private.expand_goodies_scope(p_business,w.token,w.claim_token,p_limit);
   if not found then raise exception 'Scope claim unavailable';end if;
   v_expanded:=v_expanded+e.processed;
  exception when others then
   if wantiss_discovery_private.retry_goodies_scope(p_business,w.token,w.claim_token,'WORKER_ERROR',30) then v_scope_retries:=v_scope_retries+1;else v_lost:=v_lost+1;end if;
  end;
 end loop;
 if wantiss_discovery_private.goodies_preview_worker_ready(p_market,p_business) is distinct from v_release then
  return pg_catalog.jsonb_build_object('status','CLOSED','expanded',v_expanded,'scopeRetries',v_scope_retries,'lostLeases',v_lost);
 end if;
 -- Claim only existing source refs owned by this designated business.
 -- Source deletion triggers already remove candidates atomically; orphan
 -- queue cleanup is separate reconciliation/maintenance, not public exposure.
 for w in with picked as (
  select x.feature,x.kind,x.source_id from wantiss_discovery_private.ref_work x join wantiss_discovery_private.source_adapters a using(feature,kind)
  where x.feature='goodies' and a.enabled and x.dirty and x.next_attempt_at<=pg_catalog.clock_timestamp()
  and (x.lease_until is null or x.lease_until<=pg_catalog.clock_timestamp()) and x.attempts<2147483647
  and ((x.kind='merchant' and x.source_id=p_business::text) or
   (x.kind='product' and exists(select 1 from public.goodies_products p where p.business_id=p_business and p.id::text=x.source_id)))
  order by x.next_attempt_at,x.kind,x.source_id limit p_limit for update of x skip locked
 ) update wantiss_discovery_private.ref_work x set claim_token=pg_catalog.gen_random_uuid(),lease_until=pg_catalog.clock_timestamp()+pg_catalog.make_interval(secs=>p_lease_seconds),attempts=x.attempts+1
 from picked p where (x.feature,x.kind,x.source_id)=(p.feature,p.kind,p.source_id) returning x.*
 loop
  v_claimed:=v_claimed+1;
  begin
   if wantiss_discovery_private.goodies_preview_worker_ready(p_market,p_business) is distinct from v_release then raise exception 'Preview gate changed';end if;
   if wantiss_discovery_private.finish_goodies_withdrawal(w.kind,w.source_id::uuid,w.token,w.claim_token) then v_withdrawn:=v_withdrawn+1;
   elsif wantiss_discovery_private.finish_goodies_projection(w.kind,w.source_id::uuid,w.token,w.claim_token) then v_projected:=v_projected+1;
   elsif wantiss_discovery_private.retry_goodies_ref(w.kind,w.source_id::uuid,w.token,w.claim_token,'INVALID_PROJECTION',30) then v_retried:=v_retried+1;
   else v_lost:=v_lost+1;end if;
  exception when others then
   if wantiss_discovery_private.retry_goodies_ref(w.kind,w.source_id::uuid,w.token,w.claim_token,'WORKER_ERROR',30) then v_retried:=v_retried+1;else v_lost:=v_lost+1;end if;
  end;
 end loop;
 return pg_catalog.jsonb_build_object('status','COMPLETE','expanded',v_expanded,'scopeRetries',v_scope_retries,'claimed',v_claimed,'projected',v_projected,'withdrawn',v_withdrawn,'retried',v_retried,'lostLeases',v_lost);
end$$;

-- Bounded, source-to-index reconciliation for exactly one test business.
-- A missing ref is inserted without overwriting a concurrent source capture.
-- Existing dirty/leased work is not reset; the normal worker owns its retry.
create function wantiss_discovery_private.reconcile_goodies_preview_source(p_market uuid,p_business uuid,p_kind text,p_after uuid,p_limit integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_release uuid;v_id uuid;v_last uuid;v_count integer:=0;v_requeued integer:=0;v_more boolean:=false;w record;v_added integer;
begin
 if p_market is null or p_business is null or p_kind is null or p_kind not in ('merchant','product') or p_limit is null or p_limit not between 1 and 10 then raise exception 'Invalid preview reconciliation bounds' using errcode='22023';end if;
 if auth.uid() is not null or pg_catalog.current_setting('transaction_isolation')<>'read committed' then raise exception 'Privileged no-session READ COMMITTED worker required' using errcode='42501';end if;
 v_release:=wantiss_discovery_private.goodies_preview_worker_ready(p_market,p_business);
 if v_release is null then return pg_catalog.jsonb_build_object('status','CLOSED');end if;
 if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('goodies-preview:'||p_business::text,651001)) then return pg_catalog.jsonb_build_object('status','BUSY');end if;
 if not exists(select 1 from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=p_business::text) then perform wantiss_discovery_private.enqueue_goodies_merchant_scope(p_business);end if;
 for v_id in select q.id from (
  (select p.id from public.goodies_products p where p_kind='product' and p.business_id=p_business and (p_after is null or p.id>p_after) order by p.id limit p_limit+1)
  union all
  (select s.business_id from public.goodies_store_schedules s where p_kind='merchant' and s.business_id=p_business and (p_after is null or s.business_id>p_after))
 ) q order by q.id limit p_limit+1
 loop
  if v_count=p_limit then v_more:=true;exit;end if;
  if wantiss_discovery_private.goodies_preview_worker_ready(p_market,p_business) is distinct from v_release then return pg_catalog.jsonb_build_object('status','CLOSED','scanned',v_count,'requeued',v_requeued);end if;
  v_count:=v_count+1;v_last:=v_id;
  select * into w from wantiss_discovery_private.ref_work x where x.feature='goodies' and x.kind=p_kind and x.source_id=v_id::text for update skip locked;
  if not found then
   -- A skipped lock is not a missing source reference.
   if exists(select 1 from wantiss_discovery_private.ref_work x where x.feature='goodies' and x.kind=p_kind and x.source_id=v_id::text) then continue;end if;
   insert into wantiss_discovery_private.ref_work(feature,kind,source_id) values('goodies',p_kind,v_id::text) on conflict(feature,kind,source_id) do nothing;
   get diagnostics v_added=row_count;v_requeued:=v_requeued+v_added;
  elsif not w.dirty and (w.lease_until is null or w.lease_until<=pg_catalog.clock_timestamp()) and not wantiss_discovery_private.goodies_candidate_is_current(p_kind,v_id) then
   perform wantiss_discovery_private.enqueue_goodies_publication(p_kind,v_id);v_requeued:=v_requeued+1;
  end if;
 end loop;
 return pg_catalog.jsonb_build_object('status','COMPLETE','scanned',v_count,'requeued',v_requeued,'nextAfter',case when v_more then v_last else null end,'finished',not v_more);
end$$;
revoke all on function wantiss_discovery_private.goodies_preview_worker_ready(uuid,uuid),wantiss_discovery_private.run_goodies_preview_batch(uuid,uuid,integer,integer),wantiss_discovery_private.reconcile_goodies_preview_source(uuid,uuid,text,uuid,integer) from public,anon,authenticated,service_role;

-- Phase 6.1 dual-mode preview candidate: disposable CI only; not installed.
-- Operator enrolls an exact session with inactive initial state. This is a
-- preview-only server context, NOT a global account-mode or role change.
create table wantiss_discovery_private.goodies_preview_session_mode(
 session_id uuid primary key references auth.sessions(id) on delete cascade,
 account_id uuid not null references auth.users(id) on delete cascade,
 generation uuid not null default gen_random_uuid(),
 mode text not null default 'inactive' check(mode in ('inactive','buyer','business','courier')),
 expires_at timestamptz not null check(isfinite(expires_at))
);
alter table wantiss_discovery_private.goodies_preview_session_mode enable row level security;
revoke all on wantiss_discovery_private.goodies_preview_session_mode from public,anon,authenticated,service_role;

-- Shared worker/customer predicate. The dual-mode exception exists ONLY
-- for an operator-enrolled exact session whose authoritative mode is buyer.
-- An enrolled session must respect its mode even if account roles later change.
create function wantiss_discovery_private.goodies_preview_mode_ok(p_account uuid,p_session uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.account_modes a where a.user_id=p_account and a.mode='buyer')
 and (case when exists(select 1 from wantiss_discovery_private.goodies_preview_session_mode m where m.session_id=p_session)
 then exists(select 1 from wantiss_discovery_private.goodies_preview_session_mode m where m.session_id=p_session and m.account_id=p_account and m.mode='buyer' and m.expires_at>pg_catalog.now())
 else not exists(select 1 from public.account_modes a where a.user_id=p_account and a.mode<>'buyer') end)
 and not exists(select 1 from public.wantiss_admin_account_restrictions r where r.target_user_id=p_account and r.scope in ('all','GoodiesCustomer') and r.status='active' and r.starts_at<=pg_catalog.now() and (r.ends_at is null or r.ends_at>pg_catalog.now()))
$$;

-- Only the caller's exact authenticated session may read/change its mode.
-- No account/session IDs are accepted as arguments. No enrollment, role
-- registration, source or policy writes are exposed. CAS rejects replay.
-- Business/courier/inactive close preview; buyer requires existing enrollment
-- and policy. This is an explicit server-side choice, not UI/build attestation.
create function private.wantiss_goodies_preview_mode_v1(p_mode text,p_expected uuid)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_user uuid;v_session uuid;v_mode wantiss_discovery_private.goodies_preview_session_mode%rowtype;v_generation uuid;
begin
 begin v_user:=auth.uid();v_session:=(auth.jwt()->>'session_id')::uuid;
 exception when invalid_text_representation then return jsonb_build_object('code','AUTH_REQUIRED');end;
 if v_user is null or v_session is null or auth.jwt()->>'role' is distinct from 'authenticated' or not exists(
 select 1 from auth.sessions s join auth.users u on u.id=s.user_id where s.id=v_session and s.user_id=v_user
 and (s.not_after is null or s.not_after>pg_catalog.clock_timestamp()) and u.deleted_at is null
 and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=pg_catalog.clock_timestamp())
 ) then return jsonb_build_object('code','AUTH_REQUIRED');end if;
 if (p_mode is null and p_expected is not null) or (p_mode is not null and (p_expected is null or p_mode not in ('inactive','buyer','business','courier'))) then return jsonb_build_object('code','INVALID_REQUEST');end if;
 select * into v_mode from wantiss_discovery_private.goodies_preview_session_mode m where m.session_id=v_session and m.account_id=v_user for update;
 if not found then return jsonb_build_object('code','NOT_ENROLLED');end if;
 -- A session may have expired while waiting for the mode-row lock.
 if not exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id where s.id=v_session and s.user_id=v_user
 and (s.not_after is null or s.not_after>pg_catalog.clock_timestamp()) and u.deleted_at is null
 and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=pg_catalog.clock_timestamp()))
 then return jsonb_build_object('code','AUTH_REQUIRED');end if;
 if p_mode is null then return jsonb_build_object('code','OK','mode',case when v_mode.expires_at>pg_catalog.clock_timestamp() then v_mode.mode else 'inactive' end,'generation',v_mode.generation);end if;
 if v_mode.generation is distinct from p_expected then return jsonb_build_object('code','CONTEXT_CHANGED');end if;
 if p_mode='buyer' and (
 v_mode.expires_at<=pg_catalog.clock_timestamp()
 or not exists(select 1 from public.account_modes a where a.user_id=v_user and a.mode='buyer')
 or private.goodies_customer_can_access() is distinct from true
 or not exists(select 1 from wantiss_discovery_private.goodies_preview_audience a
 join wantiss_discovery_private.feature_release_current c on c.revision=a.revision
 cross join lateral wantiss_discovery_private.goodies_preview_policy(c.market_id) p
 where p.revision=a.revision and a.account_id=v_user and a.session_id=v_session
 and a.expires_at>pg_catalog.clock_timestamp() and p.expires_at>pg_catalog.clock_timestamp())
 ) then return jsonb_build_object('code','FORBIDDEN');end if;
 -- Non-buyer transitions only close preview, never grant those roles.
 update wantiss_discovery_private.goodies_preview_session_mode m
 set mode=p_mode,generation=pg_catalog.gen_random_uuid()
 where m.session_id=v_session and m.account_id=v_user and m.generation=p_expected returning m.generation into v_generation;
 if not found then return jsonb_build_object('code','CONTEXT_CHANGED');end if;
 return jsonb_build_object('code','OK','mode',p_mode,'generation',v_generation);
end$$;
create function public.wantiss_goodies_preview_mode_v1(p_mode text,p_expected uuid)
returns jsonb language sql volatile security invoker set search_path='' as $$
 select private.wantiss_goodies_preview_mode_v1(p_mode,p_expected)
$$;
revoke all on function wantiss_discovery_private.goodies_preview_mode_ok(uuid,uuid),private.wantiss_goodies_preview_mode_v1(text,uuid),public.wantiss_goodies_preview_mode_v1(text,uuid) from public,anon,authenticated,service_role;
grant execute on function private.wantiss_goodies_preview_mode_v1(text,uuid),public.wantiss_goodies_preview_mode_v1(text,uuid) to authenticated;

create or replace function wantiss_discovery_private.goodies_preview_buyer_grant(p_market uuid)
returns table(grant_id uuid,valid_until timestamptz)
language plpgsql stable security invoker set search_path='' as $$
declare v_user uuid;v_session uuid;
begin
 begin
  v_user:=auth.uid();v_session:=(auth.jwt()->>'session_id')::uuid;
 exception when invalid_text_representation then return;end;
 if v_user is null or v_session is null or auth.jwt()->>'role' is distinct from 'authenticated' then return;end if;
 if not wantiss_discovery_private.goodies_preview_mode_ok(v_user,v_session) or private.goodies_customer_can_access() is distinct from true then return;end if;
 return query select a.grant_id,least(a.expires_at,p.expires_at,coalesce(s.not_after,'infinity'::timestamptz),coalesce((select m.expires_at from wantiss_discovery_private.goodies_preview_session_mode m where m.session_id=v_session and m.account_id=v_user),'infinity'::timestamptz))
 from wantiss_discovery_private.goodies_preview_policy(p_market) p
 join wantiss_discovery_private.goodies_preview_audience a on a.revision=p.revision
 join auth.sessions s on s.id=a.session_id and s.user_id=a.account_id
 join auth.users u on u.id=s.user_id
 where a.account_id=v_user and a.session_id=v_session and a.expires_at>pg_catalog.now()
 and (s.not_after is null or s.not_after>pg_catalog.now())
 and u.deleted_at is null and not coalesce(u.is_anonymous,false)
 and (u.banned_until is null or u.banned_until<=pg_catalog.now());
end$$;

create or replace function wantiss_discovery_private.feed_context(p_market uuid)
returns table(account_id uuid,session_id uuid,market_id uuid,context_revision text,valid_until timestamptz,error_code text)
language plpgsql stable security invoker set search_path='' as $$
declare v_user uuid;v_session uuid;v_pref uuid;v_pref_time timestamptz;v_session_end timestamptz;v_boundary timestamptz;v_policy jsonb;v_error text;v_revision text;v_until timestamptz;v_preview uuid;v_preview_until timestamptz;v_preview_sources jsonb;v_mode_generation uuid;
begin
 begin
  v_user:=auth.uid();
  v_session:=(auth.jwt()->>'session_id')::uuid;
 exception when invalid_text_representation then v_user:=null;v_session:=null;end;
 if v_user is null or v_session is null or auth.jwt()->>'role' is distinct from 'authenticated' then v_error:='AUTH_REQUIRED';
 else
  select s.not_after into v_session_end from auth.sessions s join auth.users u on u.id=s.user_id
  where s.id=v_session and s.user_id=v_user and (s.not_after is null or s.not_after>pg_catalog.now())
  and u.deleted_at is null and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=pg_catalog.now());
  if not found then v_error:='AUTH_REQUIRED';
  elsif not exists(select 1 from public.account_modes a where a.user_id=v_user and a.mode='buyer') or not private.goodies_customer_can_access() then v_error:='FORBIDDEN';
  elsif p_market is null or not exists(select 1 from public.wantiss_shopping_markets m where m.market_id=p_market and m.is_listed) then v_error:='MARKET_UNAVAILABLE';
  else
   select p.market_id,p.updated_at into v_pref,v_pref_time from public.wantiss_shopping_preferences p where p.user_id=v_user;
   if v_pref is not null and v_pref<>p_market then v_error:='CONTEXT_CHANGED';end if;
  end if;
 end if;
 if v_error is not null then return query select null::uuid,null::uuid,null::uuid,null::text,null::timestamptz,v_error;return;end if;
 -- Future start/expiry of existing customer restrictions caps presentation TTL.
 select min(x.boundary) into v_boundary from public.wantiss_admin_account_restrictions r
 cross join lateral (values(r.starts_at),(r.ends_at)) x(boundary)
 where r.target_user_id=v_user and r.scope in ('all','GoodiesCustomer') and r.status='active' and x.boundary>pg_catalog.now();
 select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(c.feature,c.revision) order by c.feature) into v_policy from wantiss_discovery_private.feature_release_current c where c.market_id=p_market;
 v_revision:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(v_user,v_session,p_market,v_pref,v_pref_time,v_policy)::text,'UTF8')),'hex');
 v_until:=least(pg_catalog.now()+interval '5 seconds',coalesce(v_session_end,'infinity'::timestamptz),coalesce(v_boundary,'infinity'::timestamptz));
 select g.grant_id,g.valid_until into v_preview,v_preview_until from wantiss_discovery_private.goodies_preview_buyer_grant(p_market) g;
 if found then
  -- Source enrollment changes invalidate preview contexts and cursors too.
  select pg_catalog.jsonb_agg(s.business_id order by s.business_id) into v_preview_sources
  from wantiss_discovery_private.goodies_preview_policy(p_market) p
  join wantiss_discovery_private.goodies_preview_sources s on s.revision=p.revision;
  select m.generation into v_mode_generation from wantiss_discovery_private.goodies_preview_session_mode m where m.session_id=v_session and m.account_id=v_user;
  v_revision:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(v_revision,v_preview,v_preview_until,v_preview_sources,v_mode_generation)::text,'UTF8')),'hex');
  v_until:=least(v_until,v_preview_until);
 end if;
 return query select v_user,v_session,p_market,v_revision,v_until,null::text;
end$$;

create or replace function wantiss_discovery_private.goodies_preview_worker_ready(p_market uuid,p_business uuid)
returns uuid language sql stable security invoker set search_path='' as $$
 select p.revision from wantiss_discovery_private.goodies_preview_policy(p_market) p
 join wantiss_discovery_private.goodies_preview_sources src on src.revision=p.revision and src.business_id=p_business
 where p.expires_at>pg_catalog.clock_timestamp()
 and exists(select 1 from wantiss_discovery_private.goodies_regional_eligibility(p_business) g where g.eligible and g.market_id=p_market)
 and (select count(*) from wantiss_discovery_private.source_adapters where feature='goodies' and kind in ('product','merchant') and enabled)=2
 and exists(select 1 from wantiss_discovery_private.goodies_preview_audience a
 join auth.sessions s on s.id=a.session_id and s.user_id=a.account_id
 join auth.users u on u.id=s.user_id
 where a.revision=p.revision and a.expires_at>pg_catalog.clock_timestamp()
 and (s.not_after is null or s.not_after>pg_catalog.clock_timestamp())
 and u.deleted_at is null and not coalesce(u.is_anonymous,false)
 and (u.banned_until is null or u.banned_until<=pg_catalog.clock_timestamp())
 and wantiss_discovery_private.goodies_preview_mode_ok(u.id,s.id)
 and not exists(select 1 from wantiss_discovery_private.goodies_preview_session_mode m where m.session_id=s.id and m.expires_at<=pg_catalog.clock_timestamp()))
$$;
