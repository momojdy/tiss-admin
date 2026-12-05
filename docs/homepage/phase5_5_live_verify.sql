-- Live verifier: no source mutation, no adapter enable, no persistent fixture.
do $$
declare r record; role_name text; v_id uuid:=pg_catalog.gen_random_uuid(); v_token uuid; v_scope uuid;
begin
 if exists(select 1 from wantiss_discovery_private.source_adapters where enabled) or exists(select 1 from wantiss_discovery_private.candidates) then raise exception 'Expected gated baseline';end if;
 if exists(select 1 from wantiss_discovery_private.claim_goodies_refs(50,30)) or exists(select 1 from wantiss_discovery_private.claim_goodies_scopes(50,30)) then raise exception 'Disabled providers claimed work';end if;
 for r in select w.kind,w.source_id,s.source_revision,s.scope_token from wantiss_discovery_private.ref_work w cross join lateral wantiss_discovery_private.goodies_ref_revision(w.kind,w.source_id::uuid) s loop
   if r.source_revision !~ '^[0-9a-f]{64}$' or r.scope_token is null then raise exception 'Invalid source revision';end if;
 end loop;
 if wantiss_discovery_private.lock_current_goodies_claim('product',v_id,gen_random_uuid(),gen_random_uuid(),v_id,gen_random_uuid(),repeat('0',64)) then raise exception 'Disabled claim guard accepted';end if;
 if wantiss_discovery_private.retry_goodies_ref('product',v_id,gen_random_uuid(),gen_random_uuid(),'SOURCE_ERROR',1) or wantiss_discovery_private.retry_goodies_scope(v_id,gen_random_uuid(),gen_random_uuid(),'WORKER_ERROR',1) then raise exception 'Unknown work retry accepted';end if;
 if exists(select 1 from wantiss_discovery_private.expand_goodies_scope(v_id,gen_random_uuid(),gen_random_uuid(),1)) then raise exception 'Disabled scope expansion accepted';end if;
 begin
   perform wantiss_discovery_private.enqueue_goodies_publication('product',v_id);
   select token into strict v_token from wantiss_discovery_private.ref_work where feature='goodies' and kind='product' and source_id=v_id::text;
   perform wantiss_discovery_private.enqueue_goodies_publication('product',v_id);
   if not exists(select 1 from wantiss_discovery_private.ref_work where feature='goodies' and kind='product' and source_id=v_id::text and token<>v_token and dirty and claim_token is null) then raise exception 'Invalidation failed';end if;
   perform wantiss_discovery_private.invalidate_goodies_merchant(v_id,true);
   select token into strict v_scope from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=v_id::text;
   perform wantiss_discovery_private.invalidate_goodies_merchant(v_id,true);
   if not exists(select 1 from wantiss_discovery_private.scope_work w join wantiss_discovery_private.scope_revision s using(scope_type,scope_id) where w.scope_id=v_id::text and w.token=s.token and w.token<>v_scope and w.dirty) then raise exception 'Scope invalidation failed';end if;
   raise exception using errcode='P5501',message='Intentional private fixture rollback';
 exception when sqlstate 'P5501' then null;end;
 if exists(select 1 from wantiss_discovery_private.ref_work where source_id=v_id::text) or exists(select 1 from wantiss_discovery_private.scope_revision where scope_id=v_id::text) or exists(select 1 from wantiss_discovery_private.scope_work where scope_id=v_id::text) then raise exception 'Fixture rollback residue';end if;
 foreach role_name in array array['anon','authenticated','service_role'] loop
   execute format('set local role %I',role_name);
   begin perform * from wantiss_discovery_private.claim_goodies_refs(1,1);raise exception 'Unexpected claim access';exception when insufficient_privilege then null;end;
   begin perform * from wantiss_discovery_private.goodies_ref_revision('product',v_id);raise exception 'Unexpected revision access';exception when insufficient_privilege then null;end;
   reset role;
 end loop;
end$$;
select 'PASS: disabled claims/expansion/CAS, source revision format, unknown retry rejection, reference and scope invalidation, rollback cleanup, worker/revision access denied for three roles' as result;