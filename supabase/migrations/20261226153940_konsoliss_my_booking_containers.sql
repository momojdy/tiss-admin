create or replace function public.konsoliss_my_booking_containers(p_order_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result jsonb;
begin
 if actor is null then raise exception 'SIGN_IN_REQUIRED' using errcode='28000'; end if;
 if p_order_ids is null or cardinality(p_order_ids)>30 then raise exception 'INVALID_BOOKING_BATCH' using errcode='22023'; end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.order_id,x.container_number),'[]'::jsonb) into result from (
 select p.order_id,c.id as container_id,c.container_number,c.status as container_status,
 count(*)::integer as package_count,count(*) filter(where a.state='loaded')::integer as loaded_count,
 coalesce(sum(a.cbm) filter(where a.state='loaded'),0) as loaded_cbm,
 sum(a.cbm) as allocated_cbm,min(a.staged_at) as staged_at,max(a.loaded_at) as loaded_at,
 (select min(l.created_at) from public.wantiss_admin_audit_log l where l.resource_type='konsoliss_container' and l.resource_id=c.id::text and l.action='konsoliss.container.advance' and l.after_state->>'status'='departed') as departed_at,
 (select min(l.created_at) from public.wantiss_admin_audit_log l where l.resource_type='konsoliss_container' and l.resource_id=c.id::text and l.action='konsoliss.container.advance' and l.after_state->>'status'='arrived') as arrived_at
 from public.konsoliss_booking_orders b
 join public.konsoliss_consignment_pieces p on p.order_id=b.id and p.customer_id=actor
 join private.konsoliss_warehouse_allocations a on a.piece_id=p.id and a.customer_id=actor
 join public.konsoliss_containers c on c.id=a.container_id
 where b.customer_id=actor and b.id=any(p_order_ids) and p.warehouse_returned_at is null
 group by p.order_id,c.id,c.container_number,c.status
 ) x;
 return result;
end $$;
revoke all on function public.konsoliss_my_booking_containers(uuid[]) from public,anon;
grant execute on function public.konsoliss_my_booking_containers(uuid[]) to authenticated;
;
