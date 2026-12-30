-- Separate the commercial fill date from operations' cargo cutoff.
alter table private.konsoliss_konso_schedules add column fill_deadline_at timestamptz,
 add constraint konsoliss_publish_fill_date check (not enquiries_published or
  (fill_deadline_at is not null and isfinite(fill_deadline_at) and fill_deadline_at<=departure_at));
CREATE OR REPLACE FUNCTION konsoliss_konso_internal.save_schedule(p_container uuid, p_cutoff timestamp with time zone, p_departure timestamp with time zone, p_publish boolean, p_expected_revision bigint, p_reason text, p_fill_deadline timestamptz)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.konsoliss_containers%rowtype; prior private.konsoliss_konso_schedules%rowtype; saved private.konsoliss_konso_schedules%rowtype;
begin
 if not konsoliss_konso_internal.staff() then raise exception 'STAFF_REQUIRED' using errcode='42501';end if;
 if p_container is null or p_publish is null or p_expected_revision is null or p_expected_revision<0 or length(trim(coalesce(p_reason,''))) not between 5 and 500
  or (p_cutoff is not null and not isfinite(p_cutoff)) or (p_departure is not null and not isfinite(p_departure)) or (p_cutoff>p_departure)
 then raise exception 'INVALID_SCHEDULE' using errcode='22023';end if;
 select * into c from public.konsoliss_containers where id=p_container for update;
 if not found then raise exception 'CONTAINER_UNAVAILABLE' using errcode='55000';end if;
 select * into prior from private.konsoliss_konso_schedules where container_id=p_container for update;
 if coalesce(prior.revision,0)<>p_expected_revision then raise exception 'SCHEDULE_CHANGED' using errcode='40001';end if;
 if p_fill_deadline is not null and (not isfinite(p_fill_deadline) or p_fill_deadline>p_departure)
   or (p_publish and (p_fill_deadline is null or p_fill_deadline<=now())) then raise exception 'INVALID_FILL_DEADLINE' using errcode='22023';end if;
 if prior.enquiries_published and prior.fill_deadline_at is distinct from p_fill_deadline then
  raise exception 'UNPUBLISH_BEFORE_REVISIONS' using errcode='40001';end if;
 if p_publish and (c.status<>'filling' or c.container_type<>'40HQ' or c.capacity_cbm<>68 or p_cutoff is null or p_departure is null or p_cutoff<=now() or not exists(
  select 1 from public.konsoliss_booking_routes r where r.code=c.warehouse_route_code and r.service_verified and r.requests_enabled
 )) then raise exception 'VERIFIED_ROUTE_AND_FUTURE_SCHEDULE_REQUIRED' using errcode='55000';end if;
 insert into private.konsoliss_konso_schedules(container_id,fill_deadline_at,cutoff_at,departure_at,enquiries_published,revision,updated_by)
 values(p_container,p_fill_deadline,p_cutoff,p_departure,p_publish,1,auth.uid())
 on conflict(container_id) do update set fill_deadline_at=excluded.fill_deadline_at,cutoff_at=excluded.cutoff_at,departure_at=excluded.departure_at,enquiries_published=excluded.enquiries_published,revision=private.konsoliss_konso_schedules.revision+1,updated_at=now(),updated_by=auth.uid()
 returning * into saved;
 insert into public.wantiss_admin_audit_log(actor_user_id,action,resource_type,resource_id,reason,before_state,after_state)
 values(auth.uid(),'konsoliss.konso.schedule','konsoliss_container',p_container::text,trim(p_reason),case when prior.container_id is null then null else to_jsonb(prior) end,to_jsonb(saved));
 return jsonb_build_object('fill_deadline_at',saved.fill_deadline_at,'revision',saved.revision,'cutoff_at',saved.cutoff_at,'departure_at',saved.departure_at,'enquiries_published',saved.enquiries_published);
end $function$;
create function public.konsoliss_admin_konso_save_schedule(p_container uuid,p_cutoff timestamptz,p_departure timestamptz,p_publish boolean,p_expected_revision bigint,p_reason text,p_fill_deadline timestamptz)
returns jsonb language sql security invoker set search_path='' as $$
 select konsoliss_konso_internal.save_schedule(p_container,p_cutoff,p_departure,p_publish,p_expected_revision,p_reason,p_fill_deadline)
$$;
revoke all on function public.konsoliss_admin_konso_save_schedule(uuid,timestamptz,timestamptz,boolean,bigint,text,timestamptz),konsoliss_konso_internal.save_schedule(uuid,timestamptz,timestamptz,boolean,bigint,text,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.konsoliss_admin_konso_save_schedule(uuid,timestamptz,timestamptz,boolean,bigint,text,timestamptz),konsoliss_konso_internal.save_schedule(uuid,timestamptz,timestamptz,boolean,bigint,text,timestamptz) to authenticated;
-- Old clients cannot publish without validating the deadline.
CREATE OR REPLACE FUNCTION konsoliss_konso_internal.save_schedule(p_container uuid, p_cutoff timestamp with time zone, p_departure timestamp with time zone, p_publish boolean, p_expected_revision bigint, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.konsoliss_containers%rowtype; prior private.konsoliss_konso_schedules%rowtype; saved private.konsoliss_konso_schedules%rowtype;
begin
 if not konsoliss_konso_internal.staff() then raise exception 'STAFF_REQUIRED' using errcode='42501';end if;
 if p_container is null or p_publish is null or p_expected_revision is null or p_expected_revision<0 or length(trim(coalesce(p_reason,''))) not between 5 and 500
  or (p_cutoff is not null and not isfinite(p_cutoff)) or (p_departure is not null and not isfinite(p_departure)) or (p_cutoff>p_departure)
 then raise exception 'INVALID_SCHEDULE' using errcode='22023';end if;
 select * into c from public.konsoliss_containers where id=p_container for update;
 if not found then raise exception 'CONTAINER_UNAVAILABLE' using errcode='55000';end if;
 select * into prior from private.konsoliss_konso_schedules where container_id=p_container for update;
 if coalesce(prior.revision,0)<>p_expected_revision then raise exception 'SCHEDULE_CHANGED' using errcode='40001';end if;
 if p_publish then raise exception 'FILL_DEADLINE_REQUIRED' using errcode='22023'; end if;
 if p_publish and (c.status<>'filling' or c.container_type<>'40HQ' or c.capacity_cbm<>68 or p_cutoff is null or p_departure is null or p_cutoff<=now() or not exists(
  select 1 from public.konsoliss_booking_routes r where r.code=c.warehouse_route_code and r.service_verified and r.requests_enabled
 )) then raise exception 'VERIFIED_ROUTE_AND_FUTURE_SCHEDULE_REQUIRED' using errcode='55000';end if;
 insert into private.konsoliss_konso_schedules(container_id,cutoff_at,departure_at,enquiries_published,revision,updated_by)
 values(p_container,p_cutoff,p_departure,p_publish,1,auth.uid())
 on conflict(container_id) do update set cutoff_at=excluded.cutoff_at,departure_at=excluded.departure_at,enquiries_published=excluded.enquiries_published,revision=private.konsoliss_konso_schedules.revision+1,updated_at=now(),updated_by=auth.uid()
 returning * into saved;
 insert into public.wantiss_admin_audit_log(actor_user_id,action,resource_type,resource_id,reason,before_state,after_state)
 values(auth.uid(),'konsoliss.konso.schedule','konsoliss_container',p_container::text,trim(p_reason),case when prior.container_id is null then null else to_jsonb(prior) end,to_jsonb(saved));
 return jsonb_build_object('revision',saved.revision,'cutoff_at',saved.cutoff_at,'departure_at',saved.departure_at,'enquiries_published',saved.enquiries_published);
end $function$;
CREATE OR REPLACE FUNCTION konsoliss_konso_internal.admin_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not konsoliss_konso_internal.staff() then raise exception 'STAFF_REQUIRED' using errcode='42501';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'number',c.container_number,'status',c.status,'route',c.warehouse_route_code,
  'service_verified',coalesce(r.service_verified,false),'requests_enabled',coalesce(r.requests_enabled,false),
  'capacity_cbm',c.capacity_cbm,'allocated_cbm',case when z.n=z.valid and z.allocated between 0 and c.capacity_cbm then z.allocated else null end,
  'loaded_cbm',case when z.n=z.valid and z.allocated between 0 and c.capacity_cbm and z.loaded between 0 and z.allocated then z.loaded else null end,
  'fill_deadline_at',s.fill_deadline_at,'cutoff_at',s.cutoff_at,'departure_at',s.departure_at,'enquiries_published',coalesce(s.enquiries_published,false),'revision',coalesce(s.revision,0))
  order by c.updated_at desc,c.id)
  from public.konsoliss_containers c left join public.konsoliss_booking_routes r on r.code=c.warehouse_route_code
  left join private.konsoliss_konso_schedules s on s.container_id=c.id
  cross join lateral(select count(*) n,count(*)filter(where a.allocated_cbm>=0 and a.allocated_cbm<=c.capacity_cbm and a.loaded_cbm>=0 and a.loaded_cbm<=a.allocated_cbm) valid,
   coalesce(sum(a.allocated_cbm),0) allocated,coalesce(sum(a.loaded_cbm),0) loaded from public.konsoliss_container_assignments a where a.container_id=c.id and a.is_current) z
 ),'[]'::jsonb);
end $function$;
CREATE OR REPLACE FUNCTION konsoliss_konso_internal.snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  'fill_deadline_at',case when s.enquiries_published then s.fill_deadline_at end,'cutoff_at',s.cutoff_at,'departure_at',s.departure_at)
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
      'fill_deadline_at',o.fill_deadline_at,'cutoff_at',o.cutoff_at,'departure_at',o.departure_at,'allocated_percent',o.allocated_percent,
      'capacity_cbm',o.capacity_cbm,'allocated_cbm',o.allocated_cbm,'loaded_cbm',o.loaded_cbm,
      'my_allocated_cbm',o.my_allocated_cbm,'my_loaded_cbm',o.my_loaded_cbm,
      'bookable_cbm',0,'booking_status','closed') order by o.cutoff_at,o.id)
  from (select c.id,c.container_number,r.country,r.region,r.shipping_mode,r.delivery,s.fill_deadline_at,s.cutoff_at,s.departure_at,
   c.capacity_cbm,z.total allocated_cbm,z.loaded loaded_cbm,z.mine my_allocated_cbm,z.used my_loaded_cbm,
   case when z.n=z.valid and z.total between 0 and 68 then round(z.total/68*100,3) else null end allocated_percent
   from private.konsoliss_konso_schedules s join public.konsoliss_containers c on c.id=s.container_id
   join public.konsoliss_booking_routes r on r.code=c.warehouse_route_code
   cross join lateral(select count(*) n,count(*)filter(where a.allocated_cbm>=0 and a.allocated_cbm<=68 and a.loaded_cbm>=0 and a.loaded_cbm<=a.allocated_cbm) valid,coalesce(sum(a.allocated_cbm),0) total,
      coalesce(sum(a.loaded_cbm),0) loaded,coalesce(sum(a.allocated_cbm) filter(where a.user_id=actor),0) mine,
      coalesce(sum(a.loaded_cbm) filter(where a.user_id=actor),0) used
      from public.konsoliss_container_assignments a where a.container_id=c.id and a.is_current) z
   where s.enquiries_published and c.status='filling' and c.container_type='40HQ' and c.capacity_cbm=68
   and r.service_verified and r.requests_enabled and s.fill_deadline_at>now() and s.cutoff_at>now() and s.departure_at>=s.cutoff_at
   and z.n=z.valid and z.total between 0 and 68
   order by s.cutoff_at,c.id limit 50) o
 ),'[]'::jsonb));
end $function$;
notify pgrst,'reload schema';

-- A paid entitlement belongs to one published departure. Split purchases use distinct rights.
-- No write access is added. Legacy unlinked rights require review.
alter table public.konsoliss_entitlement_rights add column committed_container_id uuid references public.konsoliss_containers(id);
create index konsoliss_committed_rights on public.konsoliss_entitlement_rights(committed_container_id);
create function private.konsoliss_protect_deadline() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.fill_deadline_at is distinct from new.fill_deadline_at and exists(
  select from public.konsoliss_entitlement_rights where committed_container_id=old.container_id)
 then raise exception 'DEADLINE_ALREADY_COMMITTED' using errcode='55000';end if;
 return new;
end $$;
create trigger konsoliss_protect_deadline before update on private.konsoliss_konso_schedules
 for each row execute function private.konsoliss_protect_deadline();

-- The entitlement movement guard already locks each right. Serialize positive
-- movements for different rights on the same container before checking paid space.
create function private.konsoliss_paid_capacity() returns trigger
language plpgsql security definer set search_path='' as $$
declare box uuid; volume numeric; used numeric; deadline timestamptz;
begin
 select r.committed_container_id into box from public.konsoliss_entitlement_rights r
 where r.id=new.right_id and r.order_id=new.order_id for update;
 if box is null then return new;end if;
 select capacity_cbm into volume from public.konsoliss_containers where id=box and status='filling' for update;
 select fill_deadline_at into deadline from private.konsoliss_konso_schedules where container_id=box and enquiries_published and cutoff_at>now();
 if volume is null or deadline is null or deadline<=now() or not exists(
  select from public.konsoliss_booking_orders o join public.konsoliss_entitlement_rights r on r.order_id=o.id and r.customer_id=o.customer_id
  where r.id=new.right_id and o.paid_cents>0 and o.paid_at is not null and nullif(trim(o.verified_payment_reference),'') is not null and o.status<>'cancelled'
 ) then raise exception 'PURCHASE_UNVERIFIED' using errcode='55000';end if;
 select coalesce(sum(b.active_cbm),0) into used from public.konsoliss_entitlement_rights r join public.konsoliss_rights_balance b on b.right_id=r.id where r.committed_container_id=box;
 if used+new.delta_cbm>volume then raise exception 'PAID_CAPACITY_EXCEEDED' using errcode='23514';end if;
 return new;
end $$;
create trigger konsoliss_paid_capacity before insert on public.konsoliss_entitlement_movements
 for each row when (new.delta_cbm>0) execute function private.konsoliss_paid_capacity();

create function private.konsoliss_refund_window(p_paid numeric,p_capacity numeric,p_acquired timestamptz,p_fill timestamptz,p_at timestamptz)
returns text language sql immutable set search_path='' as $$
 select case
 when p_capacity is null or p_capacity<=0 or p_paid is null or p_paid<0 or p_paid>p_capacity or p_acquired is null or p_at is null or p_at<p_acquired or p_fill is null then 'review'
 when p_at>=p_fill and p_paid<p_capacity then 'missed_fill'
 when p_at>p_acquired+interval '288 hours' then 'time_closed'
 when p_paid*100>p_capacity*57 then 'fill_closed'
 else 'within_window' end
$$;
-- Evaluate each acquisition independently. The missed-fill test uses the ledger
-- as it stood at the deadline, never later releases, allocations or loaded volume.
create function public.konsoliss_booking_refund_window(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or not exists(select from public.konsoliss_booking_orders where id=p_order and customer_id=u
  and paid_at is not null and paid_cents>0 and nullif(trim(verified_payment_reference),'') is not null and status<>'cancelled')
 then raise exception 'ORDER_UNAVAILABLE' using errcode='42501';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('container',c.container_number,'until',r.acquired_at+interval '288 hours',
  'deadline',s.fill_deadline_at,'cbm',b.active_cbm,'result',private.konsoliss_refund_window(
  (select sum(m.delta_cbm) from public.konsoliss_entitlement_rights a join public.konsoliss_entitlement_movements m on m.right_id=a.id
   where a.committed_container_id=c.id and m.created_at<=least(now(),s.fill_deadline_at)),c.capacity_cbm,r.acquired_at,s.fill_deadline_at,now()))
  order by r.acquired_at,r.id)
  from public.konsoliss_entitlement_rights r join public.konsoliss_rights_balance b on b.right_id=r.id
  left join public.konsoliss_containers c on c.id=r.committed_container_id
  left join private.konsoliss_konso_schedules s on s.container_id=c.id
  where r.order_id=p_order and r.customer_id=u and b.active_cbm>0),'[]'::jsonb);
end $$;
revoke all on function private.konsoliss_refund_window(numeric,numeric,timestamptz,timestamptz,timestamptz),private.konsoliss_paid_capacity(),private.konsoliss_protect_deadline(),public.konsoliss_booking_refund_window(uuid) from public,anon,authenticated,service_role;
grant execute on function public.konsoliss_booking_refund_window(uuid) to authenticated;

-- A verified no-match finding establishes eligibility only. No ledger posting.
alter table public.konsoliss_sourcing_refund_reviews
 add column no_match_fee_cents bigint check(no_match_fee_cents>0),
 add column no_match_at timestamptz;
create function public.konsoliss_confirm_no_match(p_request uuid,p_revision integer,p_reason text)
returns bigint language plpgsql security definer set search_path='' as $$
declare r public.konsoliss_sourcing_requests%rowtype; fee bigint; review uuid; grant_amount bigint;
begin
 if not konsoliss_sourcing_private.is_staff() then raise exception 'FORBIDDEN' using errcode='42501';end if;
 select * into r from public.konsoliss_sourcing_requests where id=p_request for update;
 if not found or r.kind<>'smart' or r.status<>'quote_selected' or r.research_started_at is null
 or r.work_state not in ('researching','research_completed','refund_review')
 or coalesce(r.items->0->>'service_code','sample')='sample' or length(trim(coalesce(p_reason,''))) not between 10 and 2000
 then raise exception 'REVIEW_UNAVAILABLE' using errcode='55000';end if;
 select id,no_match_fee_cents into review,grant_amount from public.konsoliss_sourcing_refund_reviews
 where request_id=p_request and status='pending' and previous_state in ('researching','research_completed') for update;
 if grant_amount is not null then return grant_amount;end if;
 if r.revision is distinct from p_revision or (r.work_state='refund_review' and review is null) then raise exception 'STALE_REVIEW' using errcode='40001';end if;
 select o.service_usd_cents into fee from public.konsoliss_sourcing_payments p
 join public.konsoliss_sourcing_offers o on o.id=p.offer_id and o.request_id=p.request_id and o.offer_kind='service'
 where p.request_id=p_request and p.customer_id=r.customer_id and p.status='paid' and p.paid_at is not null
 and p.wallet_transaction_id is not null and p.refunded_cents=0 and o.service_usd_cents>0
 and o.service_usd_cents<=coalesce(p.effective_amount_cents,p.amount_cents) for update of p;
 if fee is null then raise exception 'RESEARCH_FEE_UNVERIFIED' using errcode='55000';end if;
 if review is null then
  insert into public.konsoliss_sourcing_refund_reviews(request_id,previous_state,reason,status,staff_id,no_match_fee_cents,no_match_at)
   values(p_request,r.work_state,trim(p_reason),'pending',auth.uid(),fee,now());
 else
  update public.konsoliss_sourcing_refund_reviews set staff_id=auth.uid(),decision_reason=trim(p_reason),no_match_fee_cents=fee,no_match_at=now() where id=review;
 end if;
 update public.konsoliss_sourcing_requests set work_state='refund_review',revision=revision+1,updated_at=now() where id=r.id;
 insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,auth.uid(),'refund_review_requested',r.revision+1);
 return fee;
end $$;
create function private.konsoliss_protect_no_match() returns trigger language plpgsql set search_path='' as $$
begin
 if old.no_match_fee_cents is not null and (new.no_match_fee_cents is distinct from old.no_match_fee_cents
  or new.status='declined' or (new.status='approved' and new.refund_cents is distinct from old.no_match_fee_cents))
 then raise exception 'FULL_RESEARCH_REFUND_REQUIRED' using errcode='55000';end if;
 return new;
end $$;
create trigger konsoliss_protect_no_match before update on public.konsoliss_sourcing_refund_reviews
 for each row execute function private.konsoliss_protect_no_match();
revoke all on function public.konsoliss_confirm_no_match(uuid,integer,text),private.konsoliss_protect_no_match() from public,anon,authenticated,service_role;
grant execute on function public.konsoliss_confirm_no_match(uuid,integer,text) to authenticated;
notify pgrst,'reload schema';
