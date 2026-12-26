-- Rejected/cancelled declarations must not reserve paid physical volume.
-- Preserve audit trail and give every retried unpaid return a new payment identity.
alter table private.konsoliss_supplier_returns drop constraint konsoliss_supplier_returns_piece_id_key;
create unique index konsoliss_supplier_returns_one_live_piece on private.konsoliss_supplier_returns(piece_id) where status<>'rejected';

create or replace function private.konsoliss_warehouse_guard_receipt() returns trigger language plpgsql set search_path='' as $$
declare cap numeric; other_volume numeric;
begin
 if new.received_at is distinct from old.received_at and new.received_at is not null then
  if not exists(select 1 from public.konsoliss_piece_carrier_records t where t.piece_id=new.id and t.status='carrier_accepted' and t.destination_verified_at is not null and t.ownership_verified_at is not null) then
   raise exception 'WAREHOUSE_ADDRESS_AND_CARRIER_CHECK_REQUIRED' using errcode='55000';
  end if;
 end if;
 if new.received_at is not null and (new.received_at is distinct from old.received_at or new.measured_cbm is distinct from old.measured_cbm or new.measured_kg is distinct from old.measured_kg) then
  perform 1 from public.konsoliss_booking_orders where id=new.order_id for update;
  cap:=private.konsoliss_active_paid_cbm(new.order_id,new.customer_id);
  select coalesce(sum(coalesce(p.measured_cbm,p.declared_cbm)),0) into other_volume from public.konsoliss_consignment_pieces p
  where p.order_id=new.order_id and p.id<>new.id and p.warehouse_returned_at is null and not exists(select 1 from public.konsoliss_piece_carrier_records t where t.piece_id=p.id and t.status='rejected');
  if cap<=0 or new.measured_cbm is null or new.measured_cbm<=0 or new.measured_cbm>68 or new.measured_kg is null or new.measured_kg<=0 or new.measured_kg>=100000 or other_volume+new.measured_cbm>cap+0.000001 then
   raise exception 'ACTIVE_PAID_CBM_INSUFFICIENT_OR_INVALID_MEASUREMENT' using errcode='55000';
  end if;
 end if;
 if new.warehouse_returned_at is distinct from old.warehouse_returned_at then
  if old.warehouse_returned_at is not null or new.warehouse_returned_at is null or not exists(select 1 from private.konsoliss_supplier_returns r where r.piece_id=new.id and r.status='released' and r.released_at=new.warehouse_returned_at) then
   raise exception 'RETURN_RELEASE_PAYMENT_REQUIRED' using errcode='55000';
  end if;
 end if;
 return new;
end $$;

create or replace function public.konsoliss_warehouse_register(p_order uuid,p_courier text,p_tracking text,p_cbm numeric,p_description text,p_category text,p_value numeric) returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); w uuid; p uuid; t text:=upper(trim(coalesce(p_tracking,''))); old record; cap numeric; committed numeric;
begin
 if actor is null then raise exception 'SIGN_IN_REQUIRED' using errcode='28000';end if;
 if t !~ '^[A-Z0-9._-]{6,90}$' or p_cbm is null or p_cbm<=0 or p_cbm>68 or p_value is null or p_value<0 or p_value>100000000 or p_category is null or p_category not in('unknown','general','electronics','battery','special') or length(trim(coalesce(p_description,''))) not between 3 and 400 then
  raise exception 'INVALID_PACKAGE_DECLARATION' using errcode='22023';end if;
 perform 1 from public.konsoliss_booking_orders where id=p_order and customer_id=actor for update;
 cap:=private.konsoliss_active_paid_cbm(p_order,actor);
 if cap<=0 then raise exception 'PAID_CBM_REQUIRED' using errcode='55000';end if;
 perform pg_advisory_xact_lock(hashtextextended('konsoliss-tracking:'||coalesce(p_courier,'')||':'||t,0));
 select r.piece_id,r.customer_id,r.order_id,pc.declared_cbm,pc.description,pc.declared_category,pc.declared_value_usd,r.status into old
 from public.konsoliss_piece_carrier_records r join public.konsoliss_consignment_pieces pc on pc.id=r.piece_id
 where r.courier_code=p_courier and upper(r.tracking_number)=t;
 if found then
  if old.status='rejected' then raise exception 'TRACKING_UNAVAILABLE' using errcode='23505';end if;
  if (old.customer_id,old.order_id,old.declared_cbm,old.description,old.declared_category,old.declared_value_usd) is distinct from (actor,p_order,p_cbm,trim(p_description),p_category,p_value) then raise exception 'TRACKING_UNAVAILABLE' using errcode='23505';end if;
  return old.piece_id;
 end if;
 select id into w from private.konsoliss_warehouses where active order by created_at desc limit 1;
 if w is null or not exists(select 1 from private.konsoliss_couriers where code=p_courier and enabled) then raise exception 'WAREHOUSE_OR_COURIER_UNAVAILABLE' using errcode='55000';end if;
 select coalesce(sum(coalesce(measured_cbm,declared_cbm)),0) into committed from public.konsoliss_consignment_pieces p0 where p0.order_id=p_order and p0.warehouse_returned_at is null and not exists(select 1 from public.konsoliss_piece_carrier_records t0 where t0.piece_id=p0.id and t0.status='rejected');
 if committed+p_cbm>cap+0.000001 then raise exception 'PAID_CBM_INSUFFICIENT' using errcode='55000';end if;
 insert into public.konsoliss_consignment_pieces(order_id,customer_id,piece_reference,description,declared_category,declared_value_usd,declared_cbm)
 values(p_order,actor,p_courier||':'||t,trim(p_description),p_category,p_value,p_cbm) returning id into p;
 insert into public.konsoliss_piece_carrier_records(piece_id,order_id,customer_id,tracking_number,courier_code,warehouse_id) values(p,p_order,actor,t,p_courier,w);
 insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload) values(actor,'warehouse.package_registered','consignment_piece',p::text,jsonb_build_object('order',p_order,'courier',p_courier,'warehouse',w,'declared_cbm',p_cbm));
 return p;
end $$;

create or replace function public.konsoliss_warehouse_request_return(p_piece uuid,p_mode text,p_destination text) returns uuid language plpgsql security definer set search_path='' as $$
declare p public.konsoliss_consignment_pieces%rowtype; r private.konsoliss_supplier_returns%rowtype;
begin
 if auth.uid() is null then raise exception 'SIGN_IN_REQUIRED' using errcode='28000';end if;
 perform pg_advisory_xact_lock(hashtextextended('konsoliss-return-owner:'||auth.uid()::text,0));
 select * into p from public.konsoliss_consignment_pieces where id=p_piece and customer_id=auth.uid() for update;
 if not found or p.received_at is null or p.warehouse_returned_at is not null or not private.konsoliss_warehouse_unallocated(p.customer_id) then raise exception 'RETURN_NOT_AVAILABLE' using errcode='55000';end if;
 if p_mode is null or p_mode not in('arranged','customer_courier') or length(trim(coalesce(p_destination,''))) not between 10 and 1000 then raise exception 'RETURN_DESTINATION_AND_MODE_REQUIRED' using errcode='22023';end if;
 select * into r from private.konsoliss_supplier_returns where piece_id=p.id and status<>'rejected';
 if found then
  if (r.mode,r.destination) is distinct from (p_mode,trim(p_destination)) then raise exception 'RETURN_ALREADY_REGISTERED' using errcode='55000';end if;
  return r.id;
 end if;
 if exists(select 1 from private.konsoliss_warehouse_piece_ops where piece_id=p.id and (verification_status='requested' or repack_status='requested')) then raise exception 'PENDING_WAREHOUSE_SERVICE' using errcode='55000';end if;
 insert into private.konsoliss_supplier_returns(piece_id,customer_id,order_id,mode,destination,measured_kg,service_cents)
 values(p.id,auth.uid(),p.order_id,p_mode,trim(p_destination),p.measured_kg,private.konsoliss_return_fee(p.measured_kg)) returning * into r;
 insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload) values(auth.uid(),'warehouse.return_requested','consignment_piece',p.id::text,jsonb_build_object('return',r.id,'service_cents',r.service_cents));
 return r.id;
end $$;

create or replace function public.konsoliss_warehouse_list(p_admin boolean default false,p_limit integer default 100,p_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); rows jsonb; orders jsonb; couriers jsonb; warehouses jsonb;
begin
 if actor is null or (p_admin and not private.konsoliss_warehouse_staff()) then raise exception 'NOT_AUTHORIZED' using errcode='42501';end if;
 if p_limit is null or p_limit<1 or p_limit>100 or p_offset is null or p_offset<0 or p_admin is null then raise exception 'INVALID_PAGINATION' using errcode='22023';end if;
 select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into rows from (
 select p.id,p.order_id,case when p_admin then p.customer_id end customer_id,p.piece_reference,p.description,p.declared_category,p.declared_cbm,p.measured_cbm,p.measured_kg,p.received_at,p.warehouse_returned_at,
 t.tracking_number,t.courier_code,c.label courier,t.status carrier_status,t.first_carrier_scan_at,t.submitted_at,
 case when p_admin then w.address end verification_address,o.length_cm,o.width_cm,o.height_cm,o.verification_status,o.repack_status,o.verified_at,o.repacked_at,
 a.state allocation_status,a.container_id, r.id return_id,r.status return_status,r.mode return_mode,r.destination return_destination,r.service_cents,r.shipping_cents,r.paid_at,r.released_at,
 case when p.received_at is not null then greatest(0,floor(extract(epoch from (coalesce(p.warehouse_returned_at,now())-p.received_at))/86400))::integer end days_in_storage,
 private.konsoliss_warehouse_unallocated(p.customer_id) as unallocated
 from public.konsoliss_consignment_pieces p
 left join public.konsoliss_piece_carrier_records t on t.piece_id=p.id
 left join private.konsoliss_couriers c on c.code=t.courier_code left join private.konsoliss_warehouses w on w.id=t.warehouse_id
 left join private.konsoliss_warehouse_piece_ops o on o.piece_id=p.id left join lateral (select * from private.konsoliss_supplier_returns rr where rr.piece_id=p.id order by (rr.status<>'rejected') desc,rr.created_at desc,rr.id desc limit 1) r on true left join private.konsoliss_warehouse_allocations a on a.piece_id=p.id
 where (p_admin or p.customer_id=actor) order by p.created_at desc,p.id limit p_limit offset p_offset
 ) x;
 if not p_admin then
 select coalesce(jsonb_agg(to_jsonb(y)),'[]'::jsonb) into orders from (
 select b.id,b.created_at,private.konsoliss_active_paid_cbm(b.id,actor) active_cbm,
 greatest(0,private.konsoliss_active_paid_cbm(b.id,actor)-coalesce((select sum(coalesce(p.measured_cbm,p.declared_cbm)) from public.konsoliss_consignment_pieces p where p.order_id=b.id and p.warehouse_returned_at is null and not exists(select 1 from public.konsoliss_piece_carrier_records t0 where t0.piece_id=p.id and t0.status='rejected')),0)) remaining_cbm
 from public.konsoliss_booking_orders b where b.customer_id=actor and private.konsoliss_active_paid_cbm(b.id,actor)>0 order by b.created_at desc
 ) y;
 else orders:='[]'::jsonb;end if;
 select coalesce(jsonb_agg(jsonb_build_object('code',code,'label',label) order by label),'[]'::jsonb) into couriers from private.konsoliss_couriers where enabled;
 -- Never disclose an address to a customer who has no active paid entitlement.
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',label,'address',address)),'[]'::jsonb) into warehouses from private.konsoliss_warehouses where active and (p_admin or jsonb_array_length(orders)>0);
 return jsonb_build_object('packages',rows,'bookings',orders,'couriers',couriers,'warehouses',warehouses);
end $$;
create function public.konsoliss_warehouse_cancel_incoming(p_piece uuid) returns void language plpgsql security definer set search_path='' as $$
declare p public.konsoliss_consignment_pieces%rowtype; t public.konsoliss_piece_carrier_records%rowtype;
begin
 if auth.uid() is null then raise exception 'SIGN_IN_REQUIRED' using errcode='28000';end if;
 select * into p from public.konsoliss_consignment_pieces where id=p_piece and customer_id=auth.uid();
 if not found then raise exception 'PACKAGE_NOT_AVAILABLE' using errcode='55000';end if;
 perform 1 from public.konsoliss_booking_orders where id=p.order_id for update;
 select * into p from public.konsoliss_consignment_pieces where id=p_piece and customer_id=auth.uid() for update;
 select * into t from public.konsoliss_piece_carrier_records where piece_id=p_piece for update;
 if p.received_at is not null or t.status is distinct from 'submitted' then raise exception 'ONLY_PENDING_INCOMING_CANCELLED' using errcode='55000';end if;
 update public.konsoliss_piece_carrier_records set status='rejected',carrier_evidence='Cancelled by customer before carrier acceptance' where piece_id=p_piece;
 insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload) values(auth.uid(),'warehouse.incoming_cancelled','consignment_piece',p.id::text,'{}');
end $$;
create function public.konsoliss_warehouse_cancel_return(p_return uuid) returns void language plpgsql security definer set search_path='' as $$
declare r private.konsoliss_supplier_returns%rowtype;
begin
 if auth.uid() is null then raise exception 'SIGN_IN_REQUIRED' using errcode='28000';end if;
 select * into r from private.konsoliss_supplier_returns where id=p_return and customer_id=auth.uid() for update;
 if not found or r.status not in('requested','quoted') or r.paid_at is not null or r.wallet_transaction_id is not null then raise exception 'ONLY_UNPAID_RETURN_CANCELLED' using errcode='55000';end if;
 update private.konsoliss_supplier_returns set status='rejected',updated_at=now() where id=r.id;
 insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload) values(auth.uid(),'warehouse.return_cancelled','consignment_piece',r.piece_id::text,jsonb_build_object('return',r.id));
end $$;
revoke all on function public.konsoliss_warehouse_cancel_incoming(uuid), public.konsoliss_warehouse_cancel_return(uuid) from public,anon,authenticated;
grant execute on function public.konsoliss_warehouse_cancel_incoming(uuid), public.konsoliss_warehouse_cancel_return(uuid) to authenticated;
