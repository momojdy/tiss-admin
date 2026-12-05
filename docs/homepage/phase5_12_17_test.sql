\set ON_ERROR_STOP on
begin;
create function pg_temp.claims_as(p_user integer) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub','80000000-0000-4000-8000-00000000000'||p_user,'session_id','81000000-0000-4000-8000-00000000000'||p_user)::text,true);end$$;
select pg_temp.claims_as(1);
create temp table context_result as select public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001') ctx;
create function pg_temp.req(p_limit integer,p_cursor text default null) returns jsonb language sql as $$
 select jsonb_build_object('v',1,'channel','forYou','contextRevision',ctx->>'contextRevision','limit',p_limit)||case when p_cursor is null then '{}'::jsonb else jsonb_build_object('cursor',p_cursor) end from context_result
$$;
do $$declare j jsonb;begin
 j:=public.wantiss_discovery_feed_v1('30000000-0000-4000-8000-000000000001',pg_temp.req(1));
 if j->>'code' is distinct from 'UNAVAILABLE' then raise exception 'gated feed %',j;end if;
end$$;
select 'PASS 150 gated provider returns unavailable, not fabricated empty result';
do $$declare j jsonb;begin
 perform set_config('request.jwt.claims','{}',true);
 j:=public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001');
 if j->>'code' is distinct from 'AUTH_REQUIRED' then raise exception 'missing auth accepted';end if;
 perform pg_temp.claims_as(1);
 update auth.sessions set not_after=now() where user_id=auth.uid();
 if public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001')->>'code' is distinct from 'AUTH_REQUIRED' then raise exception 'expired session';end if;
 update auth.sessions set not_after=null where user_id=auth.uid();
 delete from public.account_modes where user_id=auth.uid();
 if public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001')->>'code' is distinct from 'FORBIDDEN' then raise exception 'nonbuyer';end if;
 insert into public.account_modes values(auth.uid(),'buyer');
end$$;
select 'PASS 151 missing auth, expired session, nonbuyer denied';
insert into public.wantiss_shopping_preferences values(auth.uid(),'30000000-0000-4000-8000-000000000002',now());
do $$begin if public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001')->>'code' is distinct from 'CONTEXT_CHANGED' then raise exception 'saved preference bypass';end if;end$$;
delete from public.wantiss_shopping_preferences;
select 'PASS 152 saved market preference enforced';
insert into public.wantiss_admin_account_restrictions(target_user_id,kind,scope,starts_at) values(auth.uid(),'Ban','GoodiesCustomer',now());
do $$begin if public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001')->>'code' is distinct from 'FORBIDDEN' then raise exception 'restricted buyer';end if;end$$;
delete from public.wantiss_admin_account_restrictions;
select 'PASS 153 current customer restriction enforced';
insert into wantiss_discovery_private.feature_release_revisions(revision,feature,market_id,revision_number,lifecycle,operational_state,allow_discover,contract_version,effective_from,approval_ref,evidence_ref,reason) values('70000000-0000-4000-8000-000000000003','goodies','30000000-0000-4000-8000-000000000001',3,'released','normal',true,1,now(),'fixture only','fixture only','fixture only');
insert into wantiss_discovery_private.feature_release_current values('goodies','30000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000003');
update wantiss_discovery_private.source_adapters set enabled=true;
create temp table claims as select * from wantiss_discovery_private.claim_goodies_refs(50,120);
do $$declare w record;n integer:=0;begin
 for w in select * from claims where source_id in ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001') loop
 if not wantiss_discovery_private.finish_goodies_projection(w.kind,w.source_id::uuid,w.token,w.claim_token) then raise exception 'positive projection %',w;end if;
 if wantiss_discovery_private.finish_goodies_projection(w.kind,w.source_id::uuid,w.token,w.claim_token) then raise exception 'duplicate claim accepted';end if;
 n:=n+1;
 end loop;
 if n<>2 or (select count(*) from wantiss_discovery_private.candidates)<>2 or (select count(*) from wantiss_discovery_private.candidate_markets)<>2 then raise exception 'candidate count';end if;
end$$;
select 'PASS 154 actual source positive projection atomically binds two candidates, duplicate claim rejected';
do $$begin
 begin insert into wantiss_discovery_private.ref_work(feature,kind,source_id) values('goodies','product','10000000-0000-4000-8000-00000000000A');raise exception 'noncanonical ref';exception when check_violation then null;end;
end$$;
select 'PASS 155 canonical UUID aliases denied and PK identity enforced';
do $$begin
 if public.wantiss_discovery_feed_v1('30000000-0000-4000-8000-000000000001',pg_temp.req(1))->>'code' is distinct from 'CONTEXT_CHANGED' then raise exception 'policy revision not bound to context';end if;
end$$;
update context_result set ctx=public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001');
create temp table pages as select public.wantiss_discovery_feed_v1('30000000-0000-4000-8000-000000000001',pg_temp.req(1)) p1,null::jsonb p2;
update pages set p2=public.wantiss_discovery_feed_v1('30000000-0000-4000-8000-000000000001',pg_temp.req(1,p1->>'nextCursor'));
do $$declare a record;begin
 select * into strict a from pages;
 if jsonb_array_length(a.p1->'entries')<>1 or jsonb_array_length(a.p2->'entries')<>1 or a.p1->>'generation' is distinct from a.p2->>'generation' or a.p1->'entries'->0->>'entryId'=a.p2->'entries'->0->>'entryId' or a.p1->>'hasMore'<>'true' or a.p2->>'hasMore'<>'false' then raise exception 'page contract %',a;end if;
 if a.p2->'entries'->0->'listing'->'price'->'amount'->>'minor' is distinct from '702' or a.p2->'entries'->0->'listing'->'price'->'amount'->>'currency' is distinct from 'USD' then raise exception 'source price missing';end if;
 if a.p1->'entries'->0->'listing'?'price' then raise exception 'merchant price fabricated';end if;
end$$;
select 'PASS 156 two-page stable keyset, unique IDs, source price and no merchant price';
do $$declare t text;j jsonb;begin
 select p1->>'nextCursor' into t from pages;
 perform pg_temp.claims_as(2);
 j:=public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001');
 j:=public.wantiss_discovery_feed_v1('30000000-0000-4000-8000-000000000001',jsonb_build_object('v',1,'channel','forYou','contextRevision',j->>'contextRevision','limit',1,'cursor',t));
 if j->>'code' is distinct from 'CURSOR_EXPIRED' then raise exception 'cross-account cursor accepted %',j;end if;
 perform pg_temp.claims_as(1);
 update wantiss_discovery_private.feed_cursors set expires_at=now();
 if public.wantiss_discovery_feed_v1('30000000-0000-4000-8000-000000000001',pg_temp.req(1,t))->>'code' is distinct from 'CURSOR_EXPIRED' then raise exception 'expired cursor';end if;
 if wantiss_discovery_private.prune_discovery_cursors(50)<>1 then raise exception 'cursor prune';end if;
end$$;
select 'PASS 157 owner/session cursor isolation, expiry, bounded pruning';
do $$begin
 if public.wantiss_discovery_feed_v1('30000000-0000-4000-8000-000000000001',pg_temp.req(41))->>'code' is distinct from 'INVALID_REQUEST' or public.wantiss_discovery_feed_v1('30000000-0000-4000-8000-000000000001',pg_temp.req(1)||'{"filters":{"features":["goodies"]}}')->>'code' is distinct from 'INVALID_REQUEST' then raise exception 'invalid request accepted';end if;
end$$;
select 'PASS 158 bounded request and unsupported filters rejected';
update public.goodies_products set stock=0 where id='10000000-0000-4000-8000-000000000001';
do $$declare j jsonb;begin j:=public.wantiss_discovery_feed_v1('30000000-0000-4000-8000-000000000001',pg_temp.req(40));if jsonb_array_length(j->'entries')<>0 then raise exception 'stale stock exposed';end if;end$$;
select 'PASS 159 eligibility rechecked on retrieval, zero-stock product and merchant hidden';
update public.goodies_products set stock=1 where id='10000000-0000-4000-8000-000000000001';
-- Simulate missed capture without real source writes or trigger changes in live DB.
delete from wantiss_discovery_private.candidates where kind='product';
update wantiss_discovery_private.ref_work set dirty=false,claim_token=null,lease_until=null,completed_at=clock_timestamp() where kind='product' and source_id='10000000-0000-4000-8000-000000000001';
do $$declare r record;begin select * into strict r from wantiss_discovery_private.reconcile_goodies_batch('source','product',null,1);
 if r.scanned<>1 or r.requeued<>1 or r.finished or r.next_after is null then raise exception 'source reconciliation %',r;end if;
 select * into strict r from wantiss_discovery_private.reconcile_goodies_batch('source','product',r.next_after,50);
 if not r.finished then raise exception 'bounded continuation';end if;
end$$;
select 'PASS 160 source reconciliation repairs missing projection in bounded batches';
-- Claim and project again, then emulate missed withdrawal event.
do $$declare w record;begin
 for w in select * from wantiss_discovery_private.claim_goodies_refs(50,120) where kind='product' and source_id='10000000-0000-4000-8000-000000000001' loop
 if not wantiss_discovery_private.finish_goodies_projection(w.kind,w.source_id::uuid,w.token,w.claim_token) then raise exception 'reprojection failed';end if;
 end loop;
end$$;
alter table public.goodies_products disable trigger zz_wantiss_discovery_goodies_product_publication;
update public.goodies_products set is_available=false where id='10000000-0000-4000-8000-000000000001';
alter table public.goodies_products enable trigger zz_wantiss_discovery_goodies_product_publication;
do $$declare r record;begin select * into strict r from wantiss_discovery_private.reconcile_goodies_batch('ref','product',null,50);
 if r.withdrawn<>1 or exists(select 1 from wantiss_discovery_private.candidates where kind='product') then raise exception 'withdrawal reconciliation %',r;end if;
end$$;
select 'PASS 161 ref reconciliation removes structurally withdrawn stale candidate';
-- Existing active leases must not be superseded by reconciliation.
update public.goodies_products set is_available=true where id='10000000-0000-4000-8000-000000000001';
create temp table held_claim as select * from wantiss_discovery_private.claim_goodies_refs(50,120) where kind='product' and source_id='10000000-0000-4000-8000-000000000001';
do $$declare before_row record;after_row record;r record;begin
 select * into strict before_row from held_claim;
 select * into strict r from wantiss_discovery_private.reconcile_goodies_batch('source','product',null,50);
 select * into strict after_row from wantiss_discovery_private.ref_work where feature='goodies' and kind='product' and source_id=before_row.source_id;
 if before_row.token is distinct from after_row.token or before_row.claim_token is distinct from after_row.claim_token or before_row.lease_until is distinct from after_row.lease_until then raise exception 'reconciliation stole active claim';end if;
end$$;
select 'PASS 165 active lease survives reconciliation';
do $$declare r text;begin
 foreach r in array array['anon','authenticated','service_role'] loop
 if has_schema_privilege(r,'wantiss_discovery_private','USAGE') or has_table_privilege(r,'wantiss_discovery_private.feed_cursors','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') or has_function_privilege(r,'wantiss_discovery_private.finish_goodies_projection(text,uuid,uuid,uuid)','EXECUTE') then raise exception 'private exposure %',r;end if;
 if has_function_privilege(r,'public.wantiss_discovery_feed_v1(uuid,jsonb)','EXECUTE') is distinct from (r='authenticated') then raise exception 'gateway grant %',r;end if;
 end loop;
end$$;
set local role authenticated;
do $$declare j jsonb;begin j:=public.wantiss_discovery_context_v1('30000000-0000-4000-8000-000000000001');if j->>'contextRevision' is null then raise exception 'authenticated gateway failed %',j;end if;
 begin perform * from wantiss_discovery_private.feed_cursors;raise exception 'cursor access';exception when insufficient_privilege then null;end;
end$$;
reset role;
select 'PASS 162 narrow authenticated gateway works; client direct private data and worker privileges denied';
do $$begin
 if (select count(*) from pg_indexes where schemaname='wantiss_discovery_private' and indexname in ('discovery_market_keyset_idx','discovery_scope_reverse_idx','discovery_merchant_product_idx','discovery_due_ref_idx','discovery_due_scope_idx','discovery_cursor_session_idx','discovery_cursor_expiry_idx'))<>7 then raise exception 'missing indexes';end if;
end$$;
set local enable_seqscan=off;
explain (costs off) select kind,source_id from wantiss_discovery_private.candidate_markets where market_id='30000000-0000-4000-8000-000000000001' and feature='goodies' and (kind,source_id)>('','') order by kind,source_id limit 201;
select 'PASS 163 all seven targeted indexes installed; keyset EXPLAIN captured';
rollback;
do $$begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or exists(select 1 from wantiss_discovery_private.candidates) or exists(select 1 from wantiss_discovery_private.feature_release_current) or exists(select 1 from wantiss_discovery_private.feed_cursors) then raise exception 'fixture residue';end if;
end$$;
select 'PASS 164 isolated rollback restores gated baseline';
