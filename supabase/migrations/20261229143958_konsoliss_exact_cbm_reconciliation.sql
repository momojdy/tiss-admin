-- Measured pieces and paid entitlement already use six places.
-- Keep the same integer ranges. Do not alter tariff, currency or payment switches.
set local lock_timeout='2s';
lock table public.konsoliss_container_assignments, public.konsoliss_customer_load_progress in access exclusive mode;
do $volume$
declare def text; prior_comment text; prior_acl aclitem[]; current_acl aclitem[];
begin
 -- Only the empty operating tables audited for this deployment are eligible for this widening.
 if exists(select from public.konsoliss_container_assignments) or exists(select from public.konsoliss_customer_load_progress) then
  raise exception 'Review existing measurements before applying precision change';end if;
 select pg_get_viewdef(c.oid,true),obj_description(c.oid,'pg_class'),c.relacl into strict def,prior_comment,prior_acl
 from pg_class c where c.oid='public.konsoliss_customer_load_breakdown'::regclass and c.relkind='v'
  and c.reloptions=array['security_invoker=true'] and c.relowner=current_user::regrole;
 -- RESTRICT aborts on unexpected dependencies. Restore the identical view, comment and grants.
 drop view public.konsoliss_customer_load_breakdown restrict;
 alter table public.konsoliss_container_assignments
  alter column allocated_cbm type numeric(11,6),alter column loaded_cbm type numeric(11,6);
 alter table public.konsoliss_customer_load_progress
  alter column reserved_cbm type numeric(13,6),alter column sent_cbm type numeric(13,6),
  alter column loaded_cbm type numeric(13,6),alter column inbound_to_container_cbm type numeric(13,6);
 execute 'create view public.konsoliss_customer_load_breakdown with (security_invoker=true) as '||def;
 execute format('comment on view public.konsoliss_customer_load_breakdown is %L',prior_comment);
 revoke all on public.konsoliss_customer_load_breakdown from public,anon,authenticated,service_role;
 grant all on public.konsoliss_customer_load_breakdown to authenticated,service_role;
 select relacl into current_acl from pg_class where oid='public.konsoliss_customer_load_breakdown'::regclass;
 if current_acl is null or prior_acl is null or not (current_acl @> prior_acl and prior_acl @> current_acl) then raise exception 'Unexpected view privileges';end if;
end $volume$;

-- Replace only reviewed fragments so changes elsewhere in these functions survive.
do $contract$
declare src text:=pg_get_functiondef('private.konsoliss_home_facts(uuid)'::regprocedure); original text;
begin
 original:=$old$Explicit exact CBM limits precede rounding for the existing three-decimal read model.$old$;
 if array_length(string_to_array(src,original),1) is distinct from 2 then raise exception 'Unexpected private.konsoliss_home_facts(uuid) contract';end if;
 src:=replace(src,original,$new$Keep verified volumes at the same precision as measured pieces.$new$);
 original:=$old$v_r:=round(v_reserved,3);v_s:=round(v_sent,3);$old$;
 if array_length(string_to_array(src,original),1) is distinct from 2 then raise exception 'Unexpected private.konsoliss_home_facts(uuid) contract';end if;
 src:=replace(src,original,$new$v_r:=v_reserved;v_s:=v_sent;$new$);
 original:=$old$'warehouse_cbm',round(v_received,3),'transit_cbm',round(v_transit,3)$old$;
 if array_length(string_to_array(src,original),1) is distinct from 2 then raise exception 'Unexpected private.konsoliss_home_facts(uuid) contract';end if;
 src:=replace(src,original,$new$'warehouse_cbm',v_received,'transit_cbm',v_transit$new$);
 execute src;
end $contract$;
do $contract$
declare src text:=pg_get_functiondef('public.konsoliss_admin_verify_container_measurements(uuid,jsonb,timestamptz,text)'::regprocedure); original text;
begin
 original:=$old$mod(loaded,0.001)<>0 or mod(allocated,0.001)<>0$old$;
 if array_length(string_to_array(src,original),1) is distinct from 2 then raise exception 'Unexpected public.konsoliss_admin_verify_container_measurements(uuid,jsonb,timestamptz,text) contract';end if;
 src:=replace(src,original,$new$mod(loaded,0.000001)<>0 or mod(allocated,0.000001)<>0$new$);
 execute src;
end $contract$;
do $contract$
declare src text:=pg_get_functiondef('public.konsoliss_admin_set_customer_load_progress(uuid,numeric,numeric,numeric,numeric,text)'::regprocedure); original text;
begin
 original:=$old$or p_reserved_cbm<0 or p_sent_cbm<0$old$;
 if array_length(string_to_array(src,original),1) is distinct from 2 then raise exception 'Unexpected public.konsoliss_admin_set_customer_load_progress(uuid,numeric,numeric,numeric,numeric,text) contract';end if;
 src:=replace(src,original,$new$or exists(select 1 from unnest(array[p_reserved_cbm,p_sent_cbm,p_loaded_cbm,p_inbound_cbm]) v
  where v>9999999.999 or v<>round(v,6))
 or p_reserved_cbm<0 or p_sent_cbm<0$new$);
 execute src;
end $contract$;
do $contract$
declare src text:=pg_get_functiondef('private.konsoliss_warehouse_guard_receipt()'::regprocedure); original text;
begin
 original:=$old$other_volume+new.measured_cbm>cap+0.000001$old$;
 if array_length(string_to_array(src,original),1) is distinct from 2 then raise exception 'Unexpected private.konsoliss_warehouse_guard_receipt() contract';end if;
 src:=replace(src,original,$new$other_volume+new.measured_cbm>cap$new$);
 execute src;
end $contract$;
do $contract$
declare src text:=pg_get_functiondef('public.konsoliss_customer_declare_piece(uuid,text,text,text,numeric,numeric)'::regprocedure); original text;
begin
 original:=$old$p_cbm is null or p_cbm<=0 or p_cbm>68 then$old$;
 if array_length(string_to_array(src,original),1) is distinct from 2 then raise exception 'Unexpected public.konsoliss_customer_declare_piece(uuid,text,text,text,numeric,numeric) contract';end if;
 src:=replace(src,original,$new$p_cbm is null or p_cbm<=0 or p_cbm>68 or p_cbm<>round(p_cbm,6) then$new$);
 original:=$old$+p_cbm>active+0.000001 then$old$;
 if array_length(string_to_array(src,original),1) is distinct from 2 then raise exception 'Unexpected public.konsoliss_customer_declare_piece(uuid,text,text,text,numeric,numeric) contract';end if;
 src:=replace(src,original,$new$+p_cbm>active then$new$);
 execute src;
end $contract$;
do $contract$
declare src text:=pg_get_functiondef('public.konsoliss_warehouse_allocate(uuid,uuid,text,text)'::regprocedure); original text;
begin
 original:=$old$ if p_action='stage' then$old$;
 if array_length(string_to_array(src,original),1) is distinct from 2 then raise exception 'Unexpected public.konsoliss_warehouse_allocate(uuid,uuid,text,text) contract';end if;
 src:=replace(src,original,$new$ -- The booking row is locked above. Recheck current entitlement across all its containers.
 if coalesce((select sum(w.cbm) from private.konsoliss_warehouse_allocations w
       join public.konsoliss_consignment_pieces cp on cp.id=w.piece_id where cp.order_id=p.order_id),0)
    + (case when p_action='stage' then p.measured_cbm else 0 end) > private.konsoliss_active_paid_cbm(p.order_id,p.customer_id)
 then raise exception 'PAID_CBM_INSUFFICIENT' using errcode='55000';end if;
 if p_action='stage' then$new$);
 execute src;
end $contract$;
