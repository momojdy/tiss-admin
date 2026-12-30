create or replace function public.konsoliss_booking_refund_window(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or not exists(select from public.konsoliss_booking_orders where id=p_order and customer_id=u
  and paid_at is not null and paid_cents>0 and nullif(trim(verified_payment_reference),'') is not null and status<>'cancelled')
 then raise exception 'ORDER_UNAVAILABLE' using errcode='42501';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('container',c.container_number,'until',o.paid_at+interval '288 hours',
  'deadline',s.fill_deadline_at,'cbm',b.active_cbm,'result',private.konsoliss_refund_window(
  (select sum(m.delta_cbm) from public.konsoliss_entitlement_rights a join public.konsoliss_entitlement_movements m on m.right_id=a.id
   where a.committed_container_id=c.id and m.created_at<=least(now(),s.fill_deadline_at)),c.capacity_cbm,o.paid_at,s.fill_deadline_at,now()))
  order by r.acquired_at,r.id)
  from public.konsoliss_entitlement_rights r join public.konsoliss_booking_orders o on o.id=r.order_id join public.konsoliss_rights_balance b on b.right_id=r.id
  left join public.konsoliss_containers c on c.id=r.committed_container_id
  left join private.konsoliss_konso_schedules s on s.container_id=c.id
  where r.order_id=p_order and r.customer_id=u and b.active_cbm>0),'[]'::jsonb);
end $$;
