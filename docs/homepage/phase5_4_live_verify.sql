-- Phase 5.4 live verification: no original source DML, no notifications or persistent synthetic records.
do $$
declare v_id uuid:=gen_random_uuid(); v_token uuid; v_scope uuid; r text;
begin
  if exists(select 1 from wantiss_discovery_private.ref_work where source_id=v_id::text) or exists(select 1 from wantiss_discovery_private.scope_revision where scope_id=v_id::text) then raise exception 'Unexpected fixture collision';end if;
  begin
    perform wantiss_discovery_private.enqueue_goodies_publication('product',v_id);
    select token into strict v_token from wantiss_discovery_private.ref_work where feature='goodies' and kind='product' and source_id=v_id::text and dirty;
    perform wantiss_discovery_private.enqueue_goodies_publication('product',v_id);
    if (select count(*) from wantiss_discovery_private.ref_work where feature='goodies' and kind='product' and source_id=v_id::text)<>1 or (select token from wantiss_discovery_private.ref_work where feature='goodies' and kind='product' and source_id=v_id::text)=v_token then raise exception 'Coalescing failed';end if;
    perform wantiss_discovery_private.enqueue_goodies_merchant_scope(v_id);
    select token into strict v_scope from wantiss_discovery_private.scope_revision where scope_type='goodiesMerchant' and scope_id=v_id::text;
    perform wantiss_discovery_private.enqueue_goodies_merchant_scope(v_id);
    if not exists(select 1 from wantiss_discovery_private.scope_work w join wantiss_discovery_private.scope_revision s using(scope_type,scope_id) where w.scope_id=v_id::text and w.token=s.token and w.token<>v_scope and w.dirty) then raise exception 'Scope coalescing failed';end if;
    begin perform wantiss_discovery_private.enqueue_goodies_publication('invalid',v_id);raise exception 'Invalid kind accepted';exception when invalid_parameter_value then null;end;
    raise exception using errcode='P5401',message='Intentional private fixture rollback';
  exception when sqlstate 'P5401' then null;end;
  if exists(select 1 from wantiss_discovery_private.ref_work where source_id=v_id::text) or exists(select 1 from wantiss_discovery_private.scope_revision where scope_id=v_id::text) or exists(select 1 from wantiss_discovery_private.scope_work where scope_id=v_id::text) then raise exception 'Private fixture rollback residue';end if;
  foreach r in array array['anon','authenticated','service_role'] loop
    execute format('set local role %I',r);
    begin perform * from wantiss_discovery_private.ref_work;raise exception 'Unexpected table access';exception when insufficient_privilege then null;end;
    begin perform wantiss_discovery_private.enqueue_goodies_publication('product',v_id);raise exception 'Unexpected function access';exception when insufficient_privilege then null;end;
    reset role;
  end loop;
  if exists(select 1 from wantiss_discovery_private.candidates) or exists(select 1 from wantiss_discovery_private.source_adapters where enabled) then raise exception 'Unexpected release';end if;
end $$;
select 'PASS: private reference coalescing; scope coalescing; invalid kind; fixture rollback; SQL table and function denial for three roles; gated empty candidates' as result;
