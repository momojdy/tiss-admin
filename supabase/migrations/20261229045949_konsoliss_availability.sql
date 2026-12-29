-- Allocation is not a new reservation. Booking stays closed until financial activation.
create or replace function konsoliss_konso_internal.snapshot() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); facts jsonb; summary jsonb; result jsonb; unassigned_rows jsonb; unassigned_exact numeric; reconciled boolean;
begin
 if actor is null then raise exception 'SIGN_IN_REQUIRED' using errcode='28000'; end if;
 facts:=private.konsoliss_home_facts(actor);
 if facts->>'kind'='recorded' and coalesce((facts->>'unknown_measurements')::bigint,0)=0 then
  summary:=jsonb_build_object('purchased_cbm',(facts->>'reserved_exact')::numeric,'allocated_cbm',(facts->'progress'->>'allocated_cbm')::numeric,'loaded_cbm',(facts->'progress'->>'loaded_cbm')::numeric,'unassigned_cbm',greatest(0,(facts->>'reserved_exact')::numeric-(facts->'progress'->>'allocated_cbm')::numeric));
 elsif facts->>'kind'='unrecorded' then
  if not exists(select 1 from public.konsoliss_container_assignments where user_id=actor and is_current) then
   summary:=jsonb_build_object('purchased_cbm',0,'allocated_cbm',0,'loaded_cbm',0,'unassigned_cbm',0);
  end if;
 end if;

 with owned_pieces as (
  select c.id as container_id,p.order_id,p.id as piece_id,a.cbm,a.state
  from private.konsoliss_warehouse_allocations a
  join public.konsoliss_consignment_pieces p on p.id=a.piece_id and p.customer_id=actor and p.warehouse_returned_at is null
  join public.konsoliss_booking_orders o on o.id=p.order_id and o.customer_id=actor and o.paid_at is not null and o.paid_cents>0 and nullif(trim(o.verified_payment_reference),'') is not null
  join public.konsoliss_containers c on c.id=a.container_id where a.customer_id=actor
 ), own_groups as (
  select container_id,count(*) as package_count,array_agg(distinct order_id) order_ids,
   sum(cbm) as own_allocated,sum(cbm) filter(where state='loaded') as own_loaded
  from owned_pieces group by container_id
 ), visible as (
  select container_id from own_groups union select container_id from public.konsoliss_container_assignments where user_id=actor and is_current
 ), measured as (
  select c.id,c.container_number,c.status,c.capacity_cbm,c.warehouse_route_code,g.package_count,g.order_ids,g.own_allocated,g.own_loaded,
   public.konsoliss_container_occupancy(c.id) as occ
  from visible v join public.konsoliss_containers c on c.id=v.container_id left join own_groups g on g.container_id=c.id
 )
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',m.id,'number',m.container_number,'status',m.status,'capacity_cbm',case when m.capacity_cbm=68 then 68 else null end,
  'country',r.country,'region',r.region,'shipping_mode',r.shipping_mode,'delivery',r.delivery,
  'loaded_cbm',(m.occ->>'loaded_cbm')::numeric,
  -- Do not claim saleable space from physical free volume. Commercial availability is not transactional here.
  'allocated_cbm',case when m.occ is not null then (select sum(a.allocated_cbm) from public.konsoliss_container_assignments a where a.container_id=m.id and a.is_current) else null end,
  'my_loaded_cbm',case when m.occ is not null then (m.occ->>'your_loaded_cbm')::numeric when m.package_count>0 then coalesce(m.own_loaded,0) else null end,
  'my_allocated_cbm',case when m.occ is not null then (m.occ->>'your_allocated_cbm')::numeric when m.package_count>0 then m.own_allocated else null end,
  'package_count',coalesce(m.package_count,0),'order_ids',coalesce(to_jsonb(m.order_ids),'[]'::jsonb),
  'cutoff_at',s.cutoff_at,'departure_at',s.departure_at)
  order by (m.status='arrived'),m.container_number),'[]'::jsonb)
 into result from measured m left join public.konsoliss_booking_routes r on r.code=m.warehouse_route_code
 left join private.konsoliss_konso_schedules s on s.container_id=m.id;

 -- Unassigned is purchased entitlement less actual allocation, not declared, staged-for-processing or sent volume.
 -- If per-booking attribution cannot reconcile with the authoritative account snapshot, hide it rather than invent a booking.
 with bookings as (
  select b.* from jsonb_to_recordset(public.konsoliss_my_load_items()) b(id uuid,country text,region text,shipping_mode text,delivery text,purchased_cbm numeric,tracking_due_at timestamptz,buckets jsonb)
 ), amounts as (
  select b.*,greatest(0,b.purchased_cbm-coalesce((
   select sum(a.cbm) from private.konsoliss_warehouse_allocations a join public.konsoliss_consignment_pieces p on p.id=a.piece_id and p.customer_id=actor and p.warehouse_returned_at is null
   join public.konsoliss_containers c on c.id=a.container_id
   where a.customer_id=actor and p.order_id=b.id
  ),0)) as unassigned_cbm
  from bookings b
 ), rows as (
  select id,country,region,shipping_mode,delivery,purchased_cbm,tracking_due_at,unassigned_cbm,
    coalesce((buckets->'ready'->>'count')::integer,0) ready_count,
    coalesce((buckets->'payment'->>'count')::integer,0) payment_count,
    coalesce((select sum((v->>'count')::integer) from jsonb_each(coalesce(buckets,'{}'::jsonb)) b(k,v)),0)::integer package_count
  from amounts where unassigned_cbm>0
 )
 select coalesce(jsonb_agg(to_jsonb(rows) order by tracking_due_at,id),'[]'::jsonb),coalesce(sum(unassigned_cbm),0)
 into unassigned_rows,unassigned_exact from rows;
 reconciled:=summary is not null and abs(unassigned_exact-(summary->>'unassigned_cbm')::numeric)<=.0005;
 if not reconciled then unassigned_rows:='[]'::jsonb;end if;

 return jsonb_build_object('summary',summary,'containers',result,'unassigned',unassigned_rows,'allocation_reconciled',reconciled,
 'offers',coalesce((
  select jsonb_agg(jsonb_build_object('id',o.id,'number',o.container_number,'country',o.country,'region',o.region,'shipping_mode',o.shipping_mode,'delivery',o.delivery,
      'cutoff_at',o.cutoff_at,'departure_at',o.departure_at,'allocated_percent',o.allocated_percent,
      'capacity_cbm',o.capacity_cbm,'allocated_cbm',o.allocated_cbm,'loaded_cbm',o.loaded_cbm,
      'my_allocated_cbm',o.my_allocated_cbm,'my_loaded_cbm',o.my_loaded_cbm,
      'bookable_cbm',0,'booking_status','closed') order by o.cutoff_at,o.id)
  from (select c.id,c.container_number,r.country,r.region,r.shipping_mode,r.delivery,s.cutoff_at,s.departure_at,
   c.capacity_cbm,z.total allocated_cbm,z.loaded loaded_cbm,z.mine my_allocated_cbm,z.used my_loaded_cbm,
   case when z.n=z.valid and z.total between 0 and 68 then round(z.total/68*100,3) else null end allocated_percent
   from private.konsoliss_konso_schedules s join public.konsoliss_containers c on c.id=s.container_id
   join public.konsoliss_booking_routes r on r.code=c.warehouse_route_code
   cross join lateral(select count(*) n,count(*)filter(where a.allocated_cbm>=0 and a.allocated_cbm<=68 and a.loaded_cbm>=0 and a.loaded_cbm<=a.allocated_cbm) valid,coalesce(sum(a.allocated_cbm),0) total,
      coalesce(sum(a.loaded_cbm),0) loaded,coalesce(sum(a.allocated_cbm) filter(where a.user_id=actor),0) mine,
      coalesce(sum(a.loaded_cbm) filter(where a.user_id=actor),0) used
      from public.konsoliss_container_assignments a where a.container_id=c.id and a.is_current) z
   where s.enquiries_published and c.status='filling' and c.container_type='40HQ' and c.capacity_cbm=68
   and r.service_verified and r.requests_enabled and s.cutoff_at>now() and s.departure_at>=s.cutoff_at
   and z.n=z.valid and z.total between 0 and 68
   order by s.cutoff_at,c.id limit 50) o
 ),'[]'::jsonb));
end $$;
