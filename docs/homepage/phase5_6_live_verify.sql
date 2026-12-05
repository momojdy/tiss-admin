-- Live 5.6 verifier: no real source DML, no adapter enable, no persistent fixture.
do $$
declare v_id uuid:=pg_catalog.gen_random_uuid();v_state record;v_token uuid;r text;
begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or exists(select 1 from wantiss_discovery_private.candidates) then raise exception 'Expected gated baseline';end if;
 select * into strict v_state from wantiss_discovery_private.goodies_withdrawal_state('product',v_id);
 if v_state.reason is distinct from 'SOURCE_MISSING' or v_state.business_id is not null then raise exception 'Missing source classification';end if;
 select * into strict v_state from wantiss_discovery_private.goodies_withdrawal_state('merchant',v_id);
 if v_state.reason is distinct from 'BUSINESS_MISSING' then raise exception 'Missing merchant classification';end if;
 if wantiss_discovery_private.finish_goodies_withdrawal('product',v_id,gen_random_uuid(),gen_random_uuid()) or wantiss_discovery_private.goodies_candidate_is_current('product',v_id) or wantiss_discovery_private.goodies_candidate_is_current('merchant',v_id) then raise exception 'Disabled/missing source admitted';end if;
 begin
   perform wantiss_discovery_private.enqueue_goodies_publication('product',v_id);
   select token into strict v_token from wantiss_discovery_private.ref_work where feature='goodies' and kind='product' and source_id=v_id::text;
   perform wantiss_discovery_private.withdraw_goodies_ref('product',v_id);
   if not exists(select 1 from wantiss_discovery_private.ref_work where feature='goodies' and kind='product' and source_id=v_id::text and token<>v_token and dirty and claim_token is null) then raise exception 'Withdrawal invalidation failed';end if;
   perform wantiss_discovery_private.invalidate_goodies_merchant(v_id,true);
   if not exists(select 1 from wantiss_discovery_private.scope_work w join wantiss_discovery_private.scope_revision s using(scope_type,scope_id) where w.scope_id=v_id::text and w.token=s.token and w.dirty) then raise exception 'Merchant withdrawal invalidation failed';end if;
   raise exception using errcode='P5601',message='Intentional private fixture rollback';
 exception when sqlstate 'P5601' then null;end;
 if exists(select 1 from wantiss_discovery_private.ref_work where source_id=v_id::text) or exists(select 1 from wantiss_discovery_private.scope_revision where scope_id=v_id::text) or exists(select 1 from wantiss_discovery_private.scope_work where scope_id=v_id::text) then raise exception 'Fixture rollback residue';end if;
 foreach r in array array['anon','authenticated','service_role'] loop
   execute format('set local role %I',r);
   begin perform wantiss_discovery_private.finish_goodies_withdrawal('product',v_id,gen_random_uuid(),gen_random_uuid());raise exception 'Unexpected completion access';exception when insufficient_privilege then null;end;
   begin perform * from wantiss_discovery_private.goodies_withdrawal_state('product',v_id);raise exception 'Unexpected classification access';exception when insufficient_privilege then null;end;
   begin perform wantiss_discovery_private.goodies_candidate_is_current('product',v_id);raise exception 'Unexpected guard access';exception when insufficient_privilege then null;end;
   reset role;
 end loop;
end$$;
select 'PASS: definitive missing product/merchant classification, disabled completion/read barrier, private generation invalidation, merchant scope, rollback cleanup, three-role function denial' as result;