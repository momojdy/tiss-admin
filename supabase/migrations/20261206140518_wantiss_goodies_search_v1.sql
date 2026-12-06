-- Phase 3.2 Goodies search uses the existing discovery projection.
-- This migration creates no release, adapter, audience, or customer-facing UI.
set local lock_timeout='3s';
set local statement_timeout='30s';

create table wantiss_discovery_private.search_cursors(
 token uuid primary key default gen_random_uuid(),
 session_id uuid not null references auth.sessions(id) on delete cascade,
 context_revision text not null,
 query_digest bytea not null,
 after_kind text collate "C" not null,
 after_source text collate "C" not null,
 expires_at timestamptz not null,
 issued_at timestamptz not null default clock_timestamp()
);
create index discovery_search_cursor_session_idx on wantiss_discovery_private.search_cursors(session_id,issued_at,token);
create index discovery_search_cursor_expiry_idx on wantiss_discovery_private.search_cursors(expires_at);
create table wantiss_discovery_private.search_budgets(
 session_id uuid primary key references auth.sessions(id) on delete cascade,
 window_start timestamptz not null,
 requests integer not null check(requests between 1 and 12)
);
create index discovery_search_budget_expiry_idx on wantiss_discovery_private.search_budgets(window_start);
alter table wantiss_discovery_private.search_cursors enable row level security;
alter table wantiss_discovery_private.search_budgets enable row level security;
revoke all on wantiss_discovery_private.search_cursors,wantiss_discovery_private.search_budgets from public,anon,authenticated,service_role;

create function wantiss_discovery_private.search_normalize(p_text text)
returns text language sql immutable strict set search_path='' as $$
 select pg_catalog.normalize(pg_catalog.lower(pg_catalog.normalize(p_text,'NFC')),'NFC')
$$;

-- Match literal terms across authoritative public-facing fields. Do not
-- index or return the description payload or search any private metadata.
create function wantiss_discovery_private.goodies_search_matches(p_entry jsonb,p_terms text[])
returns boolean language sql stable set search_path='' as $$
 select not exists (
   select 1 from pg_catalog.unnest(p_terms) term
   where pg_catalog.strpos(fields.title,term)=0
     and pg_catalog.strpos(fields.merchant,term)=0
     and pg_catalog.strpos(fields.description,term)=0
 )
 from (
   select wantiss_discovery_private.search_normalize(p_entry->'listing'->>'title') title,
          wantiss_discovery_private.search_normalize(p_entry->'listing'->'merchant'->>'displayName') merchant,
          wantiss_discovery_private.search_normalize(coalesce((
             select p.description from public.goodies_products p
             where p_entry->'listing'->'ref'->>'kind'='product'
               and p.id=(p_entry->'listing'->'ref'->>'sourceId')::uuid
          ),'')) description
 ) fields
$$;

create function private.wantiss_discovery_search_v1(p_market uuid,p_request jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
 c record; policy record; hint record; saved wantiss_discovery_private.search_cursors%rowtype;
 terms text[]; digest bytea; requested_revision text; page_limit integer; cursor_token uuid; next_token uuid;
 after_kind text:=''; after_source text:=''; scanned integer:=0; hits integer:=0; more boolean:=false;
 entries jsonb:='[]'; entry jsonb; server_time timestamptz:=pg_catalog.clock_timestamp();
 valid_until timestamptz; cursor_until timestamptz:=server_time+interval '60 seconds'; include_media boolean;
begin
 if p_request is null or pg_catalog.jsonb_typeof(p_request)<>'object' or pg_catalog.octet_length(p_request::text)>2048
 or exists(select from pg_catalog.jsonb_object_keys(p_request) key where key not in ('v','query','contextRevision','limit','cursor'))
 or p_request->'v' is distinct from '1'::jsonb
 or pg_catalog.jsonb_typeof(p_request->'query') is distinct from 'string'
 or pg_catalog.char_length(p_request->>'query') not between 1 and 96
 or (p_request->>'query') ~ '[[:cntrl:]]'
 or pg_catalog.jsonb_typeof(p_request->'contextRevision') is distinct from 'string'
 or (p_request->>'contextRevision') !~ '^[0-9a-f]{64}$'
 or pg_catalog.jsonb_typeof(p_request->'limit') is distinct from 'number'
 or (p_request->>'limit') !~ '^([1-9]|1[0-9]|20)$'
 then return wantiss_discovery_private.feed_error('INVALID_REQUEST'); end if;
 requested_revision:=p_request->>'contextRevision';
 page_limit:=(p_request->>'limit')::integer;
 select pg_catalog.array_agg(distinct word collate "C" order by word collate "C") into terms
 from pg_catalog.regexp_split_to_table(wantiss_discovery_private.search_normalize(p_request->>'query'),'[[:space:]]+') word
 where word<>'';
 if terms is null or pg_catalog.cardinality(terms)>8 then return wantiss_discovery_private.feed_error('INVALID_REQUEST'); end if;
 if p_request?'cursor' then
   if pg_catalog.jsonb_typeof(p_request->'cursor') is distinct from 'string'
   or (p_request->>'cursor') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   then return wantiss_discovery_private.feed_error('INVALID_REQUEST'); end if;
   cursor_token:=(p_request->>'cursor')::uuid;
 end if;

 select * into strict c from wantiss_discovery_private.feed_context(p_market);
 if c.error_code is not null then return wantiss_discovery_private.feed_error(c.error_code); end if;
 if c.context_revision<>requested_revision then return wantiss_discovery_private.feed_error('CONTEXT_CHANGED'); end if;
 select * into strict policy from wantiss_discovery_private.discovery_release_decision('goodies',p_market,'search');
 if not policy.allowed or not exists(select from wantiss_discovery_private.source_adapters a where a.feature='goodies' and a.enabled)
 then return wantiss_discovery_private.feed_error('UNAVAILABLE'); end if;
 if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(c.session_id::text,603200))
 then return wantiss_discovery_private.feed_error('RATE_LIMITED',true); end if;
 digest:=pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_build_array(c.session_id,terms)::text,'UTF8'));
 if cursor_token is not null then
   select * into saved from wantiss_discovery_private.search_cursors s
   where s.token=cursor_token and s.session_id=c.session_id and s.context_revision=requested_revision
   and s.query_digest=digest and s.expires_at>server_time;
   if not found then return wantiss_discovery_private.feed_error('CURSOR_EXPIRED'); end if;
   after_kind:=saved.after_kind;
   after_source:=saved.after_source;
   cursor_until:=saved.expires_at;
 end if;

 -- Per-session work budget and bounded opportunistic cleanup. No query text
 -- is kept, and only cursors keep a session-scoped binding to matched terms.
 delete from wantiss_discovery_private.search_budgets b where b.session_id in (
   select z.session_id from wantiss_discovery_private.search_budgets z
   where z.window_start<server_time-interval '10 seconds'
   order by z.window_start limit 32 for update skip locked
 );
 insert into wantiss_discovery_private.search_budgets as b(session_id,window_start,requests)
 values(c.session_id,server_time,1)
 on conflict(session_id) do update
 set requests=case when b.window_start<=server_time-interval '10 seconds' then 1 else b.requests+1 end,
     window_start=case when b.window_start<=server_time-interval '10 seconds' then server_time else b.window_start end
 where b.window_start<=server_time-interval '10 seconds' or b.requests<12;
 if not found then return wantiss_discovery_private.feed_error('RATE_LIMITED',true); end if;
 delete from wantiss_discovery_private.search_cursors s where s.token in (
   select z.token from wantiss_discovery_private.search_cursors z where z.expires_at<=server_time
   order by z.expires_at limit 32 for update skip locked
 );

 select exists(select from wantiss_discovery_private.discovery_release_decision('goodies',p_market,'viewMedia') media
               where media.allowed and media.policy_revision=policy.policy_revision) into include_media;
 valid_until:=least(c.valid_until,coalesce(policy.policy_expires_at,'infinity'::timestamptz),cursor_until);
 -- Walk the bounded market keyset. Authorization and current projection
 -- precede matching; an empty bounded page can carry a continuation.
 for hint in select m.kind,m.source_id from wantiss_discovery_private.candidate_markets m
   where m.feature='goodies' and m.market_id=p_market
   and (m.kind,m.source_id)>(after_kind collate "C",after_source collate "C")
   order by m.kind,m.source_id limit 201
 loop
   if scanned=200 or hits=page_limit then more:=true; exit; end if;
   scanned:=scanned+1;
   after_kind:=hint.kind;
   after_source:=hint.source_id;
   select projected.item into entry
   from (select wantiss_discovery_private.goodies_authorized_entry(
      hint.kind,hint.source_id::uuid,p_market,valid_until,policy.policy_revision,include_media) item offset 0) projected
   where projected.item is not null and wantiss_discovery_private.goodies_search_matches(projected.item,terms);
   if entry is not null then
     entries:=entries||pg_catalog.jsonb_build_array(entry);
     hits:=hits+1;
     valid_until:=least(valid_until,(entry->'listing'->>'validUntil')::timestamptz);
   end if;
 end loop;

 select * into strict c from wantiss_discovery_private.feed_context(p_market);
 if c.error_code is not null then return wantiss_discovery_private.feed_error(c.error_code); end if;
 if c.context_revision<>requested_revision then return wantiss_discovery_private.feed_error('CONTEXT_CHANGED'); end if;
 if not exists(select from wantiss_discovery_private.discovery_release_decision('goodies',p_market,'search') d
   where d.allowed and d.policy_revision=policy.policy_revision)
 or not exists(select from wantiss_discovery_private.source_adapters a where a.feature='goodies' and a.enabled)
 then return wantiss_discovery_private.feed_error('UNAVAILABLE'); end if;
 if valid_until<=pg_catalog.clock_timestamp() then return wantiss_discovery_private.feed_error('TEMPORARY_FAILURE',true); end if;
 if more then
   delete from wantiss_discovery_private.search_cursors s where s.token in (
     select z.token from wantiss_discovery_private.search_cursors z where z.session_id=c.session_id
     order by z.issued_at desc,z.token desc offset 31
   );
   insert into wantiss_discovery_private.search_cursors(session_id,context_revision,query_digest,after_kind,after_source,expires_at)
   values(c.session_id,requested_revision,digest,after_kind,after_source,cursor_until) returning search_cursors.token into next_token;
 end if;
 return pg_catalog.jsonb_build_object('v',1,'surface','search','feature','goodies',
   'requestId',pg_catalog.gen_random_uuid()::text,'contextRevision',requested_revision,
   'serverTime',wantiss_discovery_private.feed_utc(server_time),'validUntil',wantiss_discovery_private.feed_utc(valid_until),
   'entries',entries,'nextCursor',next_token,'hasMore',more);
end$$;

create function public.wantiss_discovery_search_v1(p_market uuid,p_request jsonb)
returns jsonb language sql volatile security invoker set search_path='' as $$
 select private.wantiss_discovery_search_v1(p_market,p_request)
$$;

revoke all on function wantiss_discovery_private.search_normalize(text),
 wantiss_discovery_private.goodies_search_matches(jsonb,text[]),
 private.wantiss_discovery_search_v1(uuid,jsonb),public.wantiss_discovery_search_v1(uuid,jsonb)
 from public,anon,authenticated,service_role;
grant execute on function private.wantiss_discovery_search_v1(uuid,jsonb),
 public.wantiss_discovery_search_v1(uuid,jsonb) to authenticated;
