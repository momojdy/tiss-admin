\set ON_ERROR_STOP on
begin;
do $$declare r record;begin
 for r in select * from (values(0::numeric,'0'),(0.01,'1'),(1.2300,'123'),(100000,'10000000'),(0.001,null),(-1,null),(100000.01,null),('NaN'::numeric,null),('Infinity'::numeric,null),('-Infinity'::numeric,null),(null::numeric,null)) x(price,expected) loop
 if wantiss_discovery_private.goodies_usd_minor(r.price) is distinct from r.expected then raise exception 'minor boundary %',r;end if;
 end loop;
end$$;
select 'PASS 1 exact USD minor units and invalid precision/finite/range boundaries';
update public.goodies_products set price=12.34 where id='10000000-0000-4000-8000-000000000001';
do $$declare p jsonb;begin
 p:=wantiss_discovery_private.goodies_base_price('product','10000000-0000-4000-8000-000000000001');
 if p->'amount' is distinct from '{"minor":"1234","currency":"USD","exponent":2}'::jsonb or p->>'kind'<>'exact' or p->>'unit'<>'item' or p->>'indicative'<>'false' then raise exception 'base shape %',p;end if;
 if wantiss_discovery_private.goodies_base_price('merchant','20000000-0000-4000-8000-000000000001') is not null or wantiss_discovery_private.goodies_base_price('product',gen_random_uuid()) is not null then raise exception 'invented price';end if;
 if not wantiss_discovery_private.goodies_price_eligible('merchant','20000000-0000-4000-8000-000000000001') then raise exception 'merchant price gate';end if;
end$$;
select 'PASS 2 canonical source price contract; no fabricated merchant or missing price';
update public.goodies_products set price=0 where id='10000000-0000-4000-8000-000000000001';
do $$begin if wantiss_discovery_private.goodies_base_price('product','10000000-0000-4000-8000-000000000001')->>'kind' is distinct from 'free' then raise exception 'zero price';end if;end$$;
select 'PASS 3 only explicit valid zero is free';
update public.goodies_products set price=0.001 where id='10000000-0000-4000-8000-000000000001';
do $$begin if wantiss_discovery_private.goodies_price_eligible('product','10000000-0000-4000-8000-000000000001') or wantiss_discovery_private.goodies_price_eligible('merchant','20000000-0000-4000-8000-000000000001') then raise exception 'invalid cent price passed';end if;end$$;
update public.goodies_products set price=12.34 where id='10000000-0000-4000-8000-000000000001';
select 'PASS 4 invalid source price blocks product and merchant without rounding';
insert into public.exchange_rates(id,from_currency,to_currency,market_rate,wantiss_rate,created_at,expires_at,is_active) values
('50000000-0000-4000-8000-000000000001','USD','HTG',100,100,now()-interval '2 days',now()-interval '1 day',true),
('50000000-0000-4000-8000-000000000002','USD','HTG',100,100,now()-interval '2 hours',now()+interval '1 hour',true),
('50000000-0000-4000-8000-000000000003','USD','HTG',101,101.123456789,now()-interval '1 hour',now()+interval '2 hours',true),
('50000000-0000-4000-8000-000000000004','USD','HTG',102,102,now()-interval '1 minute',now()+interval '1 hour',false),
('50000000-0000-4000-8000-000000000005','USD','HTG',103,103,now()+interval '1 minute',now()+interval '1 hour',true),
('50000000-0000-4000-8000-000000000006','USD','HTG',104,'NaN',now()-interval '1 minute',now()+interval '1 hour',true),
('50000000-0000-4000-8000-000000000007','USD','DOP',50,50,now()-interval '2 hours',now(),true),
('50000000-0000-4000-8000-000000000008','DOP','USD',0.02,0.02,now()-interval '1 hour',now()+interval '1 hour',true);
do $$declare p jsonb;begin
 p:=wantiss_discovery_private.goodies_indicative_conversion('10000000-0000-4000-8000-000000000001','HTG');
 if p->>'rateRef' is distinct from '50000000-0000-4000-8000-000000000003' or p->'amount'->>'minor' is distinct from round(1234*round(101.123456789::numeric,8),0)::text or p->'amount'->>'currency'<>'HTG' then raise exception 'rate selection %',p;end if;
end$$;
select 'PASS 5 latest valid direct rate, exact decimal rounding and provenance';
do $$declare cur text;begin foreach cur in array array['DOP','PHP','CAD','USD','htg','unknown'] loop
 if wantiss_discovery_private.goodies_indicative_conversion('10000000-0000-4000-8000-000000000001',cur) is not null then raise exception 'unsupported/expired conversion %',cur;end if;end loop;
 if wantiss_discovery_private.goodies_base_price('product','10000000-0000-4000-8000-000000000001')->'amount'->>'minor' is distinct from '1234' then raise exception 'FX altered source';end if;
end$$;
select 'PASS 6 absent, expired, same-currency or unsupported target omitted, no inverse or guessed rate';
update public.exchange_rates set expires_at=now() where from_currency='USD' and to_currency='HTG';
do $$begin if wantiss_discovery_private.goodies_indicative_conversion('10000000-0000-4000-8000-000000000001','HTG') is not null or not wantiss_discovery_private.goodies_price_eligible('product','10000000-0000-4000-8000-000000000001') then raise exception 'expired FX blocked base or converted';end if;end$$;
select 'PASS 7 exact expiry fails closed, USD remains authoritative';
insert into public.goodies_promotions(id,code,discount_type,discount_value,min_subtotal,store_id,starts_at,expires_at,max_redemptions) values
('60000000-0000-4000-8000-000000000001','TEST10','percent',10,20,null,now(),now()+interval '1 day',2),
('60000000-0000-4000-8000-000000000002','TESTFREE','free_delivery',0,0,'20000000-0000-4000-8000-000000000001',null,null,null),
('60000000-0000-4000-8000-000000000003','OTHER','percent',20,0,'20000000-0000-4000-8000-000000000002',null,null,null),
('60000000-0000-4000-8000-000000000004','FUTURE','percent',10,0,null,now()+interval '1 day',null,null),
('60000000-0000-4000-8000-000000000005','EXPIRED','percent',10,0,null,null,now(),null),
('60000000-0000-4000-8000-000000000006','INVALID','percent',0,0,null,null,null,null);
do $$declare p jsonb;begin
 p:=wantiss_discovery_private.goodies_current_coupon('20000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001');
 if p->>'conditional' is distinct from 'true' or p->>'minimumMinor' is distinct from '2000' or p->>'kind' is distinct from 'percent' then raise exception 'coupon terms %',p;end if;
 p:=wantiss_discovery_private.goodies_current_coupon('20000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000002');
 if p->>'kind' is distinct from 'free_delivery' then raise exception 'free delivery';end if;
 if wantiss_discovery_private.goodies_base_price('product','10000000-0000-4000-8000-000000000001')->'amount'->>'minor' is distinct from '1234' then raise exception 'coupon rewrote product price';end if;
end$$;
select 'PASS 8 valid coupon conditional terms only, not product discount';
do $$declare i integer;begin for i in 3..6 loop
 if wantiss_discovery_private.goodies_current_coupon('20000000-0000-4000-8000-000000000001',('60000000-0000-4000-8000-00000000000'||i)::uuid) is not null then raise exception 'invalid coupon %',i;end if;
 end loop;end$$;
select 'PASS 9 wrong store, future, expired and invalid terms denied';
update public.goodies_promotions set redemption_count=2 where id='60000000-0000-4000-8000-000000000001';
update public.goodies_promotions set is_active=false where id='60000000-0000-4000-8000-000000000002';
do $$begin
 if wantiss_discovery_private.goodies_current_coupon('20000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000001') is not null or wantiss_discovery_private.goodies_current_coupon('20000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000002') is not null then raise exception 'exhausted/disabled coupon';end if;
end$$;
select 'PASS 10 exhausted and disabled coupons blocked without redemption';
update wantiss_discovery_private.source_adapters set enabled=true;
create temp table claims as select * from wantiss_discovery_private.claim_goodies_refs(50,120);
create temp table rev as select * from wantiss_discovery_private.goodies_ref_revision('product','10000000-0000-4000-8000-000000000001');
do $$declare w record;r record;begin select * into strict w from claims where kind='product';select * into strict r from rev;
 if not wantiss_discovery_private.lock_current_goodies_claim(w.kind,w.source_id::uuid,w.token,w.claim_token,r.business_id,r.scope_token,r.source_revision) then raise exception 'valid price claim denied';end if;
end$$;
update public.goodies_products set price=12.35 where id='10000000-0000-4000-8000-000000000001';
do $$declare w record;r record;begin select * into strict w from claims where kind='product';select * into strict r from rev;
 if wantiss_discovery_private.lock_current_goodies_claim(w.kind,w.source_id::uuid,w.token,w.claim_token,r.business_id,r.scope_token,r.source_revision) then raise exception 'stale price claim';end if;
 if wantiss_discovery_private.goodies_base_price('product',w.source_id::uuid)->'amount'->>'minor' is distinct from '1235' then raise exception 'new price missing';end if;
end$$;
select 'PASS 11 price edit invalidates prior claim and fresh projection reads source';
update public.goodies_products set price=12.345 where id='10000000-0000-4000-8000-000000000001';
truncate claims;insert into claims select * from wantiss_discovery_private.claim_goodies_refs(50,120);
truncate rev;insert into rev select * from wantiss_discovery_private.goodies_ref_revision('product','10000000-0000-4000-8000-000000000001');
do $$declare w record;r record;begin select * into strict w from claims where kind='product';select * into strict r from rev;
 if wantiss_discovery_private.lock_current_goodies_claim(w.kind,w.source_id::uuid,w.token,w.claim_token,r.business_id,r.scope_token,r.source_revision) or wantiss_discovery_private.finish_goodies_withdrawal(w.kind,w.source_id::uuid,w.token,w.claim_token) then raise exception 'invalid price claim admitted or deletion';end if;
 if not wantiss_discovery_private.retry_goodies_ref(w.kind,w.source_id::uuid,w.token,w.claim_token,'PRICE_BLOCKED',1) then raise exception 'price retry';end if;
end$$;
select 'PASS 12 invalid price blocks current claim and remains retryable, not deleted';
update public.goodies_products set price=12.34 where id='10000000-0000-4000-8000-000000000001';
do $$declare r record;w record;begin
 select * into strict r from wantiss_discovery_private.goodies_ref_revision('merchant','20000000-0000-4000-8000-000000000001');
 update wantiss_discovery_private.ref_work set dirty=false,claim_token=null,lease_until=null,completed_at=clock_timestamp() where kind='merchant' returning * into w;
 insert into wantiss_discovery_private.candidates(feature,kind,source_id,ref_token,adapter_version,source_revision,source_updated_at,search_title,merchant_source_id) values('goodies','merchant',w.source_id,w.token,1,r.source_revision,clock_timestamp(),'Synthetic',r.business_id::text);
 insert into wantiss_discovery_private.candidate_scopes values('goodies','merchant',w.source_id,'goodiesMerchant',r.business_id::text,r.scope_token);
 insert into wantiss_discovery_private.candidate_markets values('goodies','merchant',w.source_id,'30000000-0000-4000-8000-000000000001');
 if not wantiss_discovery_private.goodies_candidate_for_market('merchant',w.source_id::uuid,'30000000-0000-4000-8000-000000000001') then raise exception 'merchant fixture';end if;
end$$;
update public.goodies_products set price=12.345 where id='10000000-0000-4000-8000-000000000001';
do $$begin if wantiss_discovery_private.goodies_candidate_for_market('merchant','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001') then raise exception 'merchant with no valid prices admitted';end if;end$$;
select 'PASS 13 current merchant guard catches invalid child price without fanout';
create role fixture_price_limited nologin;
grant usage on schema public,wantiss_discovery_private to fixture_price_limited;
grant select on public.goodies_products to fixture_price_limited;
grant execute on function wantiss_discovery_private.goodies_price_eligible(text,uuid) to fixture_price_limited;
alter table public.goodies_products enable row level security;
set local role fixture_price_limited;
do $$begin begin perform wantiss_discovery_private.goodies_price_eligible('product','10000000-0000-4000-8000-000000000001');raise exception 'RLS hidden price admitted';exception when insufficient_privilege then null;end;end$$;
reset role;
alter table public.goodies_products disable row level security;
select 'PASS 14 restricted source visibility fails closed';
do $$declare r text;begin foreach r in array array['anon','authenticated','service_role'] loop
 if exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='wantiss_discovery_private' and has_function_privilege(r,p.oid,'EXECUTE')) then raise exception 'unexpected grant %',r;end if;
 execute format('set local role %I',r);begin perform wantiss_discovery_private.goodies_base_price('product',gen_random_uuid());raise exception 'unexpected access';exception when insufficient_privilege then null;end;reset role;
end loop;end$$;
select 'PASS 15 direct client role denial';
rollback;
do $$begin if exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or exists(select 1 from wantiss_discovery_private.candidates) or exists(select 1 from public.exchange_rates) or exists(select 1 from public.goodies_promotions) then raise exception 'fixture residue';end if;end$$;
select 'PASS 16 rollback restores gated baseline';
