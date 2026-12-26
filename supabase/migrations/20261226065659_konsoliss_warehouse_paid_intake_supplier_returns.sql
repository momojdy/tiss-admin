-- Konsoliss warehouse Section C: paid intake, carrier address confirmation, physical service records,
-- and wallet-funded supplier return authorization. No bookings, payments or parcel fixtures are inserted.
create table private.konsoliss_warehouses (
 id uuid primary key default gen_random_uuid(), label text not null, address text not null,
 active boolean not null default true, created_at timestamptz not null default now(),
 check(length(trim(label)) between 2 and 100),check(length(trim(address)) between 12 and 1000)
);
alter table private.konsoliss_warehouses enable row level security;
revoke all on private.konsoliss_warehouses from public,anon,authenticated;
create table private.konsoliss_couriers (
 code text primary key, label text not null, enabled boolean not null default true
);
alter table private.konsoliss_couriers enable row level security;
revoke all on private.konsoliss_couriers from public,anon,authenticated;
insert into private.konsoliss_couriers(code,label) values
 ('sf','SF Express'),('yto','Yuan Tong'),('zto','Zhong Tong'),('yunda','Yun Da'),('sto','Shen Tong'),('jd','JD Logistics'),('ems','EMS'),('china_post','China Post'),('jtexpress','J&T Express');

alter table public.konsoliss_piece_carrier_records
 add column courier_code text references private.konsoliss_couriers(code),
 add column warehouse_id uuid references private.konsoliss_warehouses(id),
 add column destination_verified_at timestamptz,
 add column ownership_verified_at timestamptz;
create unique index konsoliss_registered_carrier_tracking_unique on public.konsoliss_piece_carrier_records(courier_code,upper(tracking_number)) where courier_code is not null;
alter table public.konsoliss_consignment_pieces add column warehouse_returned_at timestamptz;

create table private.konsoliss_warehouse_piece_ops (
 piece_id uuid primary key references public.konsoliss_consignment_pieces(id),
 length_cm numeric, width_cm numeric,height_cm numeric,
 verified_at timestamptz, repacked_at timestamptz,
 verification_status text not null default 'not_requested' check(verification_status in('not_requested','requested','completed')),
 repack_status text not null default 'not_requested' check(repack_status in('not_requested','requested','completed')),
 updated_at timestamptz not null default now()
);
alter table private.konsoliss_warehouse_piece_ops enable row level security;
revoke all on private.konsoliss_warehouse_piece_ops from public,anon,authenticated;
create table private.konsoliss_supplier_returns (
 id uuid primary key default gen_random_uuid(),
 piece_id uuid not null unique references public.konsoliss_consignment_pieces(id),
 customer_id uuid not null references auth.users(id),
 order_id uuid not null references public.konsoliss_booking_orders(id),
 mode text not null check(mode in('arranged','customer_courier')),
 destination text not null check(length(trim(destination)) between 10 and 1000),
 status text not null default 'requested' check(status in('requested','quoted','paid','released','rejected')),
 measured_kg numeric not null check(measured_kg>0 and measured_kg<100000),
 service_cents integer not null check(service_cents>=500),
 shipping_cents integer check(shipping_cents>=0 and shipping_cents<=10000000),
 shipping_evidence text, wallet_transaction_id uuid unique references public.wallet_transactions(id),
 paid_at timestamptz, released_at timestamptz, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(status not in('quoted','paid','released') or (shipping_cents is not null and length(trim(coalesce(shipping_evidence,'')))>=10)),
 check(status not in('paid','released') or (paid_at is not null and wallet_transaction_id is not null)),
 check(status<>'released' or released_at is not null)
);
alter table private.konsoliss_supplier_returns enable row level security;
revoke all on private.konsoliss_supplier_returns from public,anon,authenticated;

create function private.konsoliss_warehouse_staff() returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.wantiss_admin_staff where user_id=auth.uid() and role='super_admin' and status='active')
$$;
create function private.konsoliss_return_fee(p_kg numeric) returns integer language plpgsql immutable set search_path='' as $$
begin
 if p_kg is null or p_kg<=0 or p_kg>=100000 or p_kg::text in('NaN','Infinity','-Infinity') then raise exception 'INVALID_MEASURED_WEIGHT' using errcode='22023'; end if;
 return (500+ceil(greatest(p_kg-30,0)*15))::integer;
end $$;
create function private.konsoliss_active_paid_cbm(p_order uuid,p_user uuid) returns numeric language sql stable set search_path='' as $$
 select coalesce(sum(r.active_cbm),0)
 from public.konsoliss_booking_orders o join public.konsoliss_rights_balance r on r.order_id=o.id and r.customer_id=o.customer_id
 where o.id=p_order and o.customer_id=p_user and o.status in('reserved','held','fulfilling')
 and o.paid_at is not null and o.paid_cents>0 and length(trim(coalesce(o.verified_payment_reference,'')))>0
 and r.active_cbm>0 and r.active_cbm<=r.purchased_cbm and r.active_cbm<'Infinity'::numeric
$$;
create function private.konsoliss_warehouse_guard_tracking() returns trigger language plpgsql set search_path='' as $$
begin
 if new.courier_code is null or new.warehouse_id is null then raise exception 'REGISTER_THROUGH_WAREHOUSE_CARRIER_FORM' using errcode='55000';end if;
 if TG_OP='INSERT' and (not exists(select 1 from private.konsoliss_couriers where code=new.courier_code and enabled) or not exists(select 1 from private.konsoliss_warehouses where id=new.warehouse_id and active)) then
  raise exception 'WAREHOUSE_OR_COURIER_UNAVAILABLE' using errcode='55000';
 end if;
 if TG_OP='INSERT' and private.konsoliss_active_paid_cbm(new.order_id,new.customer_id)<=0 then raise exception 'PAID_CBM_REQUIRED' using errcode='55000';end if;
 if TG_OP='UPDATE' and (new.piece_id,new.customer_id,new.order_id,new.tracking_number,new.courier_code,new.warehouse_id) is distinct from (old.piece_id,old.customer_id,old.order_id,old.tracking_number,old.courier_code,old.warehouse_id) then
  raise exception 'CARRIER_IDENTITY_IMMUTABLE' using errcode='55000';end if;
 if new.status='carrier_accepted' and (new.destination_verified_at is null or new.ownership_verified_at is null or private.konsoliss_active_paid_cbm(new.order_id,new.customer_id)<=0) then
  raise exception 'PAID_CBM_ADDRESS_AND_OWNERSHIP_CHECK_REQUIRED' using errcode='55000';
 end if;
 return new;
end $$;
create trigger konsoliss_warehouse_guard_tracking before insert or update on public.konsoliss_piece_carrier_records for each row execute function private.konsoliss_warehouse_guard_tracking();

create function private.konsoliss_warehouse_guard_receipt() returns trigger language plpgsql set search_path='' as $$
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
  where p.order_id=new.order_id and p.id<>new.id and p.warehouse_returned_at is null;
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
create trigger konsoliss_warehouse_guard_receipt before update on public.konsoliss_consignment_pieces for each row execute function private.konsoliss_warehouse_guard_receipt();

create function public.konsoliss_warehouse_configure(p_label text,p_address text,p_reason text) returns uuid language plpgsql security definer set search_path='' as $$
declare id_new uuid;
begin
 if not private.konsoliss_warehouse_staff() then raise exception 'STAFF_REQUIRED' using errcode='42501';end if;
 if length(trim(coalesce(p_reason,'')))<10 then raise exception 'AUDIT_REASON_REQUIRED' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('konsoliss-warehouse-config',0));
 update private.konsoliss_warehouses set active=false where active;
 insert into private.konsoliss_warehouses(label,address) values(trim(p_label),trim(p_address)) returning id into id_new;
 insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload) values(auth.uid(),'warehouse.address_published','warehouse',id_new::text,jsonb_build_object('reason',p_reason));
 return id_new;
end $$;
create function public.konsoliss_warehouse_register(p_order uuid,p_courier text,p_tracking text,p_cbm numeric,p_description text,p_category text,p_value numeric) returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); w uuid; p uuid; t text:=upper(trim(coalesce(p_tracking,''))); old record; cap numeric; committed numeric;
begin
 if actor is null then raise exception 'SIGN_IN_REQUIRED' using errcode='28000';end if;
 if t !~ '^[A-Z0-9._-]{6,90}$' or p_cbm is null or p_cbm<=0 or p_cbm>68 or p_value is null or p_value<0 or p_value>100000000 or p_category is null or p_category not in('unknown','general','electronics','battery','special') or length(trim(coalesce(p_description,''))) not between 3 and 400 then
  raise exception 'INVALID_PACKAGE_DECLARATION' using errcode='22023';end if;
 perform 1 from public.konsoliss_booking_orders where id=p_order and customer_id=actor for update;
 cap:=private.konsoliss_active_paid_cbm(p_order,actor);
 if cap<=0 then raise exception 'PAID_CBM_REQUIRED' using errcode='55000';end if;
 perform pg_advisory_xact_lock(hashtextextended('konsoliss-tracking:'||coalesce(p_courier,'')||':'||t,0));
 select r.piece_id,r.customer_id,r.order_id,pc.declared_cbm,pc.description,pc.declared_category,pc.declared_value_usd into old
 from public.konsoliss_piece_carrier_records r join public.konsoliss_consignment_pieces pc on pc.id=r.piece_id
 where r.courier_code=p_courier and upper(r.tracking_number)=t;
 if found then
  if (old.customer_id,old.order_id,old.declared_cbm,old.description,old.declared_category,old.declared_value_usd) is distinct from (actor,p_order,p_cbm,trim(p_description),p_category,p_value) then raise exception 'TRACKING_UNAVAILABLE' using errcode='23505';end if;
  return old.piece_id;
 end if;
 select id into w from private.konsoliss_warehouses where active order by created_at desc limit 1;
 if w is null or not exists(select 1 from private.konsoliss_couriers where code=p_courier and enabled) then raise exception 'WAREHOUSE_OR_COURIER_UNAVAILABLE' using errcode='55000';end if;
 select coalesce(sum(coalesce(measured_cbm,declared_cbm)),0) into committed from public.konsoliss_consignment_pieces where order_id=p_order and warehouse_returned_at is null;
 if committed+p_cbm>cap+0.000001 then raise exception 'PAID_CBM_INSUFFICIENT' using errcode='55000';end if;
 insert into public.konsoliss_consignment_pieces(order_id,customer_id,piece_reference,description,declared_category,declared_value_usd,declared_cbm)
 values(p_order,actor,p_courier||':'||t,trim(p_description),p_category,p_value,p_cbm) returning id into p;
 insert into public.konsoliss_piece_carrier_records(piece_id,order_id,customer_id,tracking_number,courier_code,warehouse_id) values(p,p_order,actor,t,p_courier,w);
 insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload) values(actor,'warehouse.package_registered','consignment_piece',p::text,jsonb_build_object('order',p_order,'courier',p_courier,'warehouse',w,'declared_cbm',p_cbm));
 return p;
end $$;

create function public.konsoliss_warehouse_verify_carrier(p_piece uuid,p_match boolean,p_first_scan timestamptz,p_evidence text) returns void language plpgsql security definer set search_path='' as $$
declare t public.konsoliss_piece_carrier_records%rowtype;
begin
 if not private.konsoliss_warehouse_staff() then raise exception 'STAFF_REQUIRED' using errcode='42501';end if;
 if p_match is null or length(trim(coalesce(p_evidence,'')))<10 or (p_match and (p_first_scan is null or p_first_scan>now())) then raise exception 'REAL_ADDRESS_OWNER_AND_SCAN_EVIDENCE_REQUIRED' using errcode='22023';end if;
 select * into t from public.konsoliss_piece_carrier_records where piece_id=p_piece for update;
 if not found or t.status<>'submitted' then raise exception 'PENDING_TRACKING_REQUIRED' using errcode='55000';end if;
 update public.konsoliss_piece_carrier_records set status=case when p_match then 'carrier_accepted' else 'rejected' end,
 first_carrier_scan_at=case when p_match then p_first_scan end,carrier_evidence=case when p_match then 'Address, recipient and carrier scan verified' else 'Carrier or destination verification rejected' end,accepted_by=auth.uid(),
 destination_verified_at=case when p_match then now() end,ownership_verified_at=case when p_match then now() end where piece_id=p_piece;
 insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload) values(auth.uid(),'warehouse.carrier_review','consignment_piece',p_piece::text,jsonb_build_object('match',p_match,'evidence',p_evidence));
end $$;

create function private.konsoliss_warehouse_unallocated(p_customer uuid) returns boolean language sql stable set search_path='' as $$
 select not exists(select 1 from public.konsoliss_container_assignments a where a.user_id=p_customer and a.is_current
 and (a.allocated_cbm is null or a.loaded_cbm is null or a.allocated_cbm>0 or a.loaded_cbm>0))
$$;
create function public.konsoliss_warehouse_receive(p_piece uuid,p_reference text,p_length numeric,p_width numeric,p_height numeric,p_kg numeric) returns void language plpgsql security definer set search_path='' as $$
declare v numeric;
begin
 if not private.konsoliss_warehouse_staff() then raise exception 'STAFF_REQUIRED' using errcode='42501';end if;
 if p_length is null or p_width is null or p_height is null or least(p_length,p_width,p_height)<=0 or greatest(p_length,p_width,p_height)>=10000 or p_kg is null or p_kg<=0 or p_kg>=100000 then raise exception 'VALID_MEASUREMENTS_REQUIRED' using errcode='22023';end if;
 v:=round(p_length*p_width*p_height/1000000,6);
 perform public.konsoliss_admin_receive_piece(p_piece,trim(p_reference),v,p_kg,now());
 insert into private.konsoliss_warehouse_piece_ops(piece_id,length_cm,width_cm,height_cm) values(p_piece,p_length,p_width,p_height)
 on conflict(piece_id) do nothing;
end $$;
create function public.konsoliss_warehouse_request_service(p_piece uuid,p_kind text) returns void language plpgsql security definer set search_path='' as $$
declare p public.konsoliss_consignment_pieces%rowtype;
begin
 if auth.uid() is null then raise exception 'SIGN_IN_REQUIRED' using errcode='28000';end if;
 select * into p from public.konsoliss_consignment_pieces where id=p_piece and customer_id=auth.uid() for update;
 if not found or p.received_at is null or p.warehouse_returned_at is not null or not private.konsoliss_warehouse_unallocated(p.customer_id) or exists(select 1 from private.konsoliss_supplier_returns where piece_id=p.id and status not in('released','rejected')) then raise exception 'PACKAGE_NOT_AVAILABLE' using errcode='55000';end if;
 insert into private.konsoliss_warehouse_piece_ops(piece_id) values(p.id) on conflict do nothing;
 if p_kind='verify' then
  update private.konsoliss_warehouse_piece_ops set verification_status='requested',updated_at=now() where piece_id=p.id and verification_status='not_requested';
 elsif p_kind='repack' then
  update private.konsoliss_warehouse_piece_ops set repack_status='requested',updated_at=now() where piece_id=p.id and repack_status='not_requested';
 else raise exception 'INVALID_SERVICE' using errcode='22023';end if;
 if found then insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload) values(auth.uid(),'warehouse.service_requested','consignment_piece',p.id::text,jsonb_build_object('service',p_kind));end if;
end $$;
create function public.konsoliss_warehouse_complete_service(p_piece uuid,p_kind text,p_evidence text,p_length numeric default null,p_width numeric default null,p_height numeric default null,p_kg numeric default null) returns void language plpgsql security definer set search_path='' as $$
declare p public.konsoliss_consignment_pieces%rowtype; o private.konsoliss_warehouse_piece_ops%rowtype; v numeric;
begin
 if not private.konsoliss_warehouse_staff() then raise exception 'STAFF_REQUIRED' using errcode='42501';end if;
 if length(trim(coalesce(p_evidence,'')))<10 then raise exception 'EVIDENCE_REQUIRED' using errcode='22023';end if;
 select * into p from public.konsoliss_consignment_pieces where id=p_piece for update;
 if not found or p.received_at is null or p.warehouse_returned_at is not null or not private.konsoliss_warehouse_unallocated(p.customer_id) or exists(select 1 from private.konsoliss_supplier_returns where piece_id=p.id and status not in('released','rejected')) then raise exception 'PACKAGE_NOT_AVAILABLE' using errcode='55000';end if;
 select * into o from private.konsoliss_warehouse_piece_ops where piece_id=p.id for update;
 if p_kind='verify' and o.verification_status='requested' then
  update private.konsoliss_warehouse_piece_ops set verification_status='completed',verified_at=now(),updated_at=now() where piece_id=p.id;
 elsif p_kind='repack' and o.repack_status='requested' then
  if p_length is null or p_width is null or p_height is null or least(p_length,p_width,p_height)<=0 or greatest(p_length,p_width,p_height)>=10000 or p_kg is null or p_kg<=0 or p_kg>=100000 then raise exception 'VALID_MEASUREMENTS_REQUIRED' using errcode='22023';end if;
  v:=round(p_length*p_width*p_height/1000000,6);
  update public.konsoliss_consignment_pieces set measured_cbm=v,measured_kg=p_kg where id=p.id;
  update public.konsoliss_booking_orders set received_cbm=(select coalesce(sum(measured_cbm),0) from public.konsoliss_consignment_pieces where order_id=p.order_id and received_at is not null and warehouse_returned_at is null) where id=p.order_id;
  update private.konsoliss_warehouse_piece_ops set repack_status='completed',repacked_at=now(),length_cm=p_length,width_cm=p_width,height_cm=p_height,updated_at=now() where piece_id=p.id;
 else raise exception 'SERVICE_NOT_PENDING' using errcode='55000';end if;
 insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload) values(auth.uid(),'warehouse.service_completed','consignment_piece',p.id::text,jsonb_build_object('service',p_kind,'evidence',p_evidence,'before_cbm',p.measured_cbm,'before_kg',p.measured_kg,'before_dimensions',jsonb_build_array(o.length_cm,o.width_cm,o.height_cm),'after_cbm',v,'after_kg',p_kg));
end $$;

create function public.konsoliss_warehouse_request_return(p_piece uuid,p_mode text,p_destination text) returns uuid language plpgsql security definer set search_path='' as $$
declare p public.konsoliss_consignment_pieces%rowtype; r private.konsoliss_supplier_returns%rowtype;
begin
 if auth.uid() is null then raise exception 'SIGN_IN_REQUIRED' using errcode='28000';end if;
 perform pg_advisory_xact_lock(hashtextextended('konsoliss-return-owner:'||auth.uid()::text,0));
 select * into p from public.konsoliss_consignment_pieces where id=p_piece and customer_id=auth.uid() for update;
 if not found or p.received_at is null or p.warehouse_returned_at is not null or not private.konsoliss_warehouse_unallocated(p.customer_id) then raise exception 'RETURN_NOT_AVAILABLE' using errcode='55000';end if;
 if p_mode is null or p_mode not in('arranged','customer_courier') or length(trim(coalesce(p_destination,''))) not between 10 and 1000 then raise exception 'RETURN_DESTINATION_AND_MODE_REQUIRED' using errcode='22023';end if;
 select * into r from private.konsoliss_supplier_returns where piece_id=p.id;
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
create function public.konsoliss_warehouse_quote_return(p_return uuid,p_shipping_cents integer,p_evidence text) returns void language plpgsql security definer set search_path='' as $$
declare r private.konsoliss_supplier_returns%rowtype;
begin
 if not private.konsoliss_warehouse_staff() then raise exception 'STAFF_REQUIRED' using errcode='42501';end if;
 select * into r from private.konsoliss_supplier_returns where id=p_return for update;
 if not found or r.status not in('requested','quoted') then raise exception 'RETURN_NOT_QUOTABLE' using errcode='55000';end if;
 if p_shipping_cents is null or p_shipping_cents<0 or p_shipping_cents>10000000 or (r.mode='customer_courier' and p_shipping_cents<>0) or (r.mode='arranged' and p_shipping_cents<=0) or length(trim(coalesce(p_evidence,'')))<10 then raise exception 'SHIPPING_COST_OR_PREPAID_COURIER_EVIDENCE_REQUIRED' using errcode='22023';end if;
 update private.konsoliss_supplier_returns set status='quoted',shipping_cents=p_shipping_cents,shipping_evidence=trim(p_evidence),updated_at=now() where id=r.id;
 insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload) values(auth.uid(),'warehouse.return_quoted','consignment_piece',r.piece_id::text,jsonb_build_object('return',r.id,'shipping_cents',p_shipping_cents,'evidence',p_evidence));
end $$;
create function public.konsoliss_warehouse_pay_return(p_return uuid,p_expected_cents integer) returns uuid language plpgsql security definer set search_path='' as $$
declare r private.konsoliss_supplier_returns%rowtype; p public.konsoliss_consignment_pieces%rowtype; tx uuid; total integer;
begin
 if auth.uid() is null then raise exception 'SIGN_IN_REQUIRED' using errcode='28000';end if;
 select * into r from private.konsoliss_supplier_returns where id=p_return and customer_id=auth.uid() for update;
 if not found then raise exception 'RETURN_NOT_FOUND' using errcode='P0002';end if;
 total:=r.service_cents+r.shipping_cents;
 if p_expected_cents is null or total is null or p_expected_cents<>total then raise exception 'RETURN_PRICE_CHANGED' using errcode='40001';end if;
 if r.status in('paid','released') then return r.wallet_transaction_id;end if;
 if r.status<>'quoted' then raise exception 'RETURN_NOT_QUOTED' using errcode='55000';end if;
 select * into p from public.konsoliss_consignment_pieces where id=r.piece_id for update;
 if p.warehouse_returned_at is not null or p.measured_kg is distinct from r.measured_kg or r.service_cents<>private.konsoliss_return_fee(p.measured_kg) or not private.konsoliss_warehouse_unallocated(p.customer_id) then raise exception 'RETURN_PACKAGE_CHANGED' using errcode='55000';end if;
 perform private.lock_wallet_account_access(auth.uid());
 if private.wallet_account_access(auth.uid())<>'active' then raise exception 'WALLET_NOT_ACTIVE' using errcode='42501';end if;
 update public.wallets set balance=balance-total::numeric/100,updated_at=now() where user_id=auth.uid() and balance::text not in('NaN','Infinity','-Infinity') and balance>=total::numeric/100;
 if not found then raise exception 'INSUFFICIENT_WALLET_BALANCE' using errcode='55000';end if;
 insert into public.wallet_transactions(user_id,amount,wallet_amount,wallet_currency,status,description,feature_name,activity_type,direction,reference_id,metadata)
 values(auth.uid(),total::numeric/100,total::numeric/100,'USD','completed','Konsoliss supplier return','Konsoliss','konsoliss_supplier_return','debit',r.id::text,jsonb_build_object('return_id',r.id,'service_cents',r.service_cents,'shipping_cents',r.shipping_cents)) returning id into tx;
 update private.konsoliss_supplier_returns set status='paid',wallet_transaction_id=tx,paid_at=now(),updated_at=now() where id=r.id;
 insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload) values(auth.uid(),'warehouse.return_paid','consignment_piece',r.piece_id::text,jsonb_build_object('return',r.id,'wallet_tx',tx,'amount_cents',total));
 return tx;
end $$;
create function public.konsoliss_warehouse_release_return(p_return uuid,p_evidence text) returns void language plpgsql security definer set search_path='' as $$
declare r private.konsoliss_supplier_returns%rowtype; p public.konsoliss_consignment_pieces%rowtype; ts timestamptz:=now();
begin
 if not private.konsoliss_warehouse_staff() then raise exception 'STAFF_REQUIRED' using errcode='42501';end if;
 if length(trim(coalesce(p_evidence,'')))<15 then raise exception 'VERIFIED_COURIER_HANDOVER_EVIDENCE_REQUIRED' using errcode='22023';end if;
 select * into r from private.konsoliss_supplier_returns where id=p_return for update;
 if not found or r.status<>'paid' or not exists(select 1 from public.wallet_transactions t where t.id=r.wallet_transaction_id and t.user_id=r.customer_id and t.reference_id=r.id::text and t.activity_type='konsoliss_supplier_return' and t.status='completed' and t.direction='debit' and t.wallet_currency='USD' and t.wallet_amount=(r.service_cents+r.shipping_cents)::numeric/100) then raise exception 'RETURN_SERVICE_AND_SHIPPING_PAYMENT_REQUIRED' using errcode='55000';end if;
 select * into p from public.konsoliss_consignment_pieces where id=r.piece_id for update;
 if not found or p.received_at is null or p.warehouse_returned_at is not null or p.measured_kg is distinct from r.measured_kg or not private.konsoliss_warehouse_unallocated(p.customer_id) then raise exception 'RETURN_PACKAGE_NOT_RELEASABLE' using errcode='55000';end if;
 update private.konsoliss_supplier_returns set status='released',released_at=ts,updated_at=ts where id=r.id;
 update public.konsoliss_consignment_pieces set warehouse_returned_at=ts where id=p.id;
 update public.konsoliss_booking_orders set received_cbm=(select coalesce(sum(measured_cbm),0) from public.konsoliss_consignment_pieces where order_id=p.order_id and received_at is not null and warehouse_returned_at is null) where id=p.order_id;
 insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload) values(auth.uid(),'warehouse.return_released','consignment_piece',p.id::text,jsonb_build_object('return',r.id,'wallet_tx',r.wallet_transaction_id,'handover_evidence',p_evidence));
end $$;

-- Piece-specific allocations, tied to a real assigned route-compatible filling container.
alter table public.konsoliss_containers add column warehouse_route_code text references public.konsoliss_booking_routes(code);
create table private.konsoliss_warehouse_allocations (
 piece_id uuid primary key references public.konsoliss_consignment_pieces(id),
 container_id uuid not null references public.konsoliss_containers(id),
 customer_id uuid not null references auth.users(id),
 cbm numeric not null check(cbm>0 and cbm<=68),
 state text not null check(state in('staged','loaded')),
 staged_at timestamptz not null default now(),loaded_at timestamptz,
 check(state<>'loaded' or loaded_at is not null)
);
alter table private.konsoliss_warehouse_allocations enable row level security;
revoke all on private.konsoliss_warehouse_allocations from public,anon,authenticated;
create function public.konsoliss_warehouse_container_route(p_container uuid,p_route text,p_evidence text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not private.konsoliss_warehouse_staff() then raise exception 'STAFF_REQUIRED' using errcode='42501';end if;
 if length(trim(coalesce(p_evidence,'')))<15 or not exists(select 1 from public.konsoliss_booking_routes where code=p_route and service_verified) then raise exception 'VERIFIED_ROUTE_AND_EVIDENCE_REQUIRED' using errcode='55000';end if;
 update public.konsoliss_containers set warehouse_route_code=p_route,updated_at=now() where id=p_container and status='filling' and (warehouse_route_code is null or warehouse_route_code=p_route);
 if not found then raise exception 'CONTAINER_ROUTE_UNAVAILABLE' using errcode='55000';end if;
 insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload) values(auth.uid(),'warehouse.container_route','container',p_container::text,jsonb_build_object('route',p_route,'evidence',p_evidence));
end $$;
create function public.konsoliss_warehouse_customs_review(p_piece uuid,p_status text,p_document text) returns void language plpgsql security definer set search_path='' as $$
declare p public.konsoliss_consignment_pieces%rowtype; v integer;
begin
 if not private.konsoliss_warehouse_staff() then raise exception 'STAFF_REQUIRED' using errcode='42501';end if;
 if p_status is null or p_status not in('approved','held','rejected') or length(trim(coalesce(p_document,'')))<15 then raise exception 'DOCUMENTED_REVIEW_REQUIRED' using errcode='22023';end if;
 select * into p from public.konsoliss_consignment_pieces where id=p_piece for update;
 if not found or p.received_at is null or p.warehouse_returned_at is not null or exists(select 1 from private.konsoliss_warehouse_allocations where piece_id=p.id) then raise exception 'PACKAGE_NOT_REVIEWABLE' using errcode='55000';end if;
 select coalesce(max(decision_version),0)+1 into v from public.konsoliss_cargo_customs_decisions where piece_id=p.id;
 insert into public.konsoliss_cargo_customs_decisions(piece_id,decision_version,status,additional_cents,document_reference,notes,reviewer_id)
 values(p.id,v,p_status,0,trim(p_document),'No extra charge recorded; separately payable adjustments must be resolved before allocation.',auth.uid());
 insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload) values(auth.uid(),'warehouse.customs_review','consignment_piece',p.id::text,jsonb_build_object('decision',p_status,'document',p_document));
end $$;
create function public.konsoliss_warehouse_allocate(p_piece uuid,p_container uuid,p_action text,p_evidence text) returns void language plpgsql security definer set search_path='' as $$
declare p public.konsoliss_consignment_pieces%rowtype;c public.konsoliss_containers%rowtype;a public.konsoliss_container_assignments%rowtype;old private.konsoliss_warehouse_allocations%rowtype;route text;v_alloc numeric;v_load numeric;v_status text;v_add integer;
begin
 if not private.konsoliss_warehouse_staff() then raise exception 'STAFF_REQUIRED' using errcode='42501';end if;
 if p_action is null or p_action not in('stage','load') or length(trim(coalesce(p_evidence,'')))<15 then raise exception 'SCAN_EVIDENCE_REQUIRED' using errcode='22023';end if;
 select * into p from public.konsoliss_consignment_pieces where id=p_piece for update;
 if not found or p.received_at is null or p.warehouse_returned_at is not null or p.measured_cbm is null then raise exception 'PACKAGE_NOT_AVAILABLE' using errcode='55000';end if;
 perform pg_advisory_xact_lock(hashtextextended('konsoliss-return-owner:'||p.customer_id::text,0));
 perform 1 from public.konsoliss_booking_orders where id=p.order_id for update;
 if private.konsoliss_active_paid_cbm(p.order_id,p.customer_id)<=0 then raise exception 'PAID_CBM_REQUIRED' using errcode='55000';end if;
 if exists(select 1 from private.konsoliss_supplier_returns where customer_id=p.customer_id and status in('requested','quoted','paid')) or exists(select 1 from private.konsoliss_warehouse_piece_ops where piece_id=p.id and (verification_status='requested' or repack_status='requested')) then raise exception 'OPEN_WAREHOUSE_SERVICE' using errcode='55000';end if;
 select status,additional_cents into v_status,v_add from public.konsoliss_cargo_customs_decisions where piece_id=p.id order by decision_version desc limit 1;
 if v_status is distinct from 'approved' or v_add is distinct from 0 then raise exception 'APPROVED_CUSTOMS_REVIEW_REQUIRED' using errcode='55000';end if;
 select q.route_code into route from public.konsoliss_booking_orders b join public.konsoliss_booking_quotes q on b.quote_id=q.id where b.id=p.order_id;
 select * into c from public.konsoliss_containers where id=p_container and status='filling' for update;
 if not found or c.warehouse_route_code is distinct from route or not exists(select 1 from public.konsoliss_booking_routes where code=route and service_verified) then raise exception 'ROUTE_COMPATIBLE_FILLING_CONTAINER_REQUIRED' using errcode='55000';end if;
 select * into a from public.konsoliss_container_assignments where container_id=c.id and user_id=p.customer_id and is_current for update;
 if not found then raise exception 'CUSTOMER_CONTAINER_ASSIGNMENT_REQUIRED' using errcode='55000';end if;
 select * into old from private.konsoliss_warehouse_allocations where piece_id=p.id for update;
 if found and old.container_id<>c.id then raise exception 'PIECE_ALREADY_ALLOCATED' using errcode='55000';end if;
 if p_action='stage' then
  if old.piece_id is not null then raise exception 'ALREADY_STAGED' using errcode='55000';end if;
  insert into private.konsoliss_warehouse_allocations(piece_id,container_id,customer_id,cbm,state) values(p.id,c.id,p.customer_id,p.measured_cbm,'staged');
 else
  if old.piece_id is null or old.state<>'staged' then raise exception 'STAGED_PIECE_REQUIRED' using errcode='55000';end if;
  update private.konsoliss_warehouse_allocations set state='loaded',loaded_at=now() where piece_id=p.id;
 end if;
 select coalesce(sum(cbm),0),coalesce(sum(cbm) filter(where state='loaded'),0) into v_alloc,v_load from private.konsoliss_warehouse_allocations where customer_id=p.customer_id and container_id=c.id;
 update public.konsoliss_container_assignments set allocated_cbm=v_alloc,loaded_cbm=v_load where id=a.id;
 insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload) values(auth.uid(),'warehouse.'||p_action,'consignment_piece',p.id::text,jsonb_build_object('container',c.id,'evidence',p_evidence,'cbm',p.measured_cbm));
end $$;

-- Returns and warehouse services must be unavailable for any actual staged or loaded parcel.
create or replace function private.konsoliss_warehouse_unallocated(p_customer uuid) returns boolean language sql stable set search_path='' as $$
 select not exists(select 1 from private.konsoliss_warehouse_allocations where customer_id=p_customer)
 and not exists(select 1 from public.konsoliss_container_assignments a where a.user_id=p_customer and a.is_current
 and (a.allocated_cbm is null or a.loaded_cbm is null or a.allocated_cbm>0 or a.loaded_cbm>0))
$$;
-- Customer/Admin projections deliberately exclude operational evidence and staff IDs for customers.
create function public.konsoliss_warehouse_list(p_admin boolean default false,p_limit integer default 100,p_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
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
 left join private.konsoliss_warehouse_piece_ops o on o.piece_id=p.id left join private.konsoliss_supplier_returns r on r.piece_id=p.id left join private.konsoliss_warehouse_allocations a on a.piece_id=p.id
 where (p_admin or p.customer_id=actor) order by p.created_at desc,p.id limit p_limit offset p_offset
 ) x;
 if not p_admin then
 select coalesce(jsonb_agg(to_jsonb(y)),'[]'::jsonb) into orders from (
 select b.id,b.created_at,private.konsoliss_active_paid_cbm(b.id,actor) active_cbm,
 greatest(0,private.konsoliss_active_paid_cbm(b.id,actor)-coalesce((select sum(coalesce(p.measured_cbm,p.declared_cbm)) from public.konsoliss_consignment_pieces p where p.order_id=b.id and p.warehouse_returned_at is null),0)) remaining_cbm
 from public.konsoliss_booking_orders b where b.customer_id=actor and private.konsoliss_active_paid_cbm(b.id,actor)>0 order by b.created_at desc
 ) y;
 else orders:='[]'::jsonb;end if;
 select coalesce(jsonb_agg(jsonb_build_object('code',code,'label',label) order by label),'[]'::jsonb) into couriers from private.konsoliss_couriers where enabled;
 -- Never disclose an address to a customer who has no active paid entitlement.
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',label,'address',address)),'[]'::jsonb) into warehouses from private.konsoliss_warehouses where active and (p_admin or jsonb_array_length(orders)>0);
 return jsonb_build_object('packages',rows,'bookings',orders,'couriers',couriers,'warehouses',warehouses);
end $$;

-- Do not permit legacy tracking/receipt RPCs to omit the new carrier/address controls.
revoke execute on function public.konsoliss_customer_submit_piece_tracking(uuid,text) from public,anon,authenticated;
revoke execute on function public.konsoliss_admin_verify_piece_tracking(uuid,timestamptz,text) from public,anon,authenticated;
revoke execute on function public.konsoliss_admin_receive_piece(uuid,text,numeric,numeric,timestamptz) from public,anon,authenticated;
-- All new callable functions check ownership or live staff status and are not callable anonymously.
do $$ declare f record;begin
 for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'konsoliss_warehouse_%'
 loop execute format('revoke all on function %s from public,anon,authenticated',f.sig);execute format('grant execute on function %s to authenticated',f.sig);end loop;
 for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and (p.proname like 'konsoliss_warehouse_%' or p.proname in('konsoliss_return_fee','konsoliss_active_paid_cbm'))
 loop execute format('revoke all on function %s from public,anon,authenticated',f.sig);end loop;
end $$;
CREATE OR REPLACE FUNCTION private.konsoliss_home_facts(p_customer uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
 v_reserved numeric:=0;v_sent numeric:=0;v_received numeric:=0;v_loaded numeric:=0;v_allocated numeric:=0;
 v_transit numeric:=0;v_covered numeric:=0;v_due timestamptz;v_paid_count bigint;v_unknown bigint;v_members bigint;
 v_invalid boolean;v_label boolean;v_expired boolean;v_ambiguous boolean;v_incident boolean;v_prepare boolean;
 v_kind text;v_status text;v_r numeric;v_s numeric;
begin
 -- A quote or a submitted tracking label alone creates neither space nor sent cargo.
 with paid as (
  select o.id from public.konsoliss_booking_orders o
  where o.customer_id=p_customer and o.status in ('reserved','held','fulfilling','ready')
    and o.paid_at is not null and length(trim(coalesce(o.verified_payment_reference,'')))>0
 ), rights as (
  select r.order_id,count(*) n,count(*) filter(where r.active_cbm>0) positive,
    sum(r.active_cbm) active,min(r.tracking_due_at) filter(where r.active_cbm>0) deadline,
    bool_or(r.active_cbm<0 or r.active_cbm>r.purchased_cbm or r.active_cbm is null or r.active_cbm>='Infinity'::numeric) invalid
  from public.konsoliss_rights_balance r join paid o on o.id=r.order_id
  where r.customer_id=p_customer group by r.order_id
 ), evidence as (
  select p.order_id,p.declared_cbm,p.measured_cbm,
   p.received_at is not null and p.receipt_identity is not null and p.verified_by is not null
    and p.measured_cbm>0 and p.measured_cbm<'Infinity'::numeric and p.measured_kg>0 and p.measured_kg<'Infinity'::numeric as received,
   t.status='carrier_accepted' and t.first_carrier_scan_at is not null and t.carrier_evidence is not null and t.accepted_by is not null and t.destination_verified_at is not null and t.ownership_verified_at is not null as dispatched,
   t.status='submitted' as label,
   (p.parent_piece_id is not null or p.declared_cbm<=0 or p.declared_cbm>='Infinity'::numeric
    or (p.received_at is not null and (p.receipt_identity is null or p.verified_by is null or p.measured_cbm is null or p.measured_kg is null
       or p.measured_cbm<=0 or p.measured_cbm>='Infinity'::numeric or p.measured_kg<=0 or p.measured_kg>='Infinity'::numeric))) as invalid
  from public.konsoliss_consignment_pieces p join paid o on o.id=p.order_id
  left join public.konsoliss_piece_carrier_records t on t.piece_id=p.id and t.order_id=p.order_id and t.customer_id=p.customer_id
  where p.customer_id=p_customer and p.warehouse_returned_at is null
 ), cargo as (
  select order_id,sum(case when received then measured_cbm when dispatched then declared_cbm else 0 end) sent,
    sum(case when received then measured_cbm else 0 end) received,
    sum(case when not received and dispatched then declared_cbm else 0 end) transit,
    sum(case when received or dispatched then declared_cbm else 0 end) covered,
    bool_or(label) label,bool_or(invalid) invalid
  from evidence group by order_id
 )
 select count(*),coalesce(sum(r.active),0),coalesce(sum(c.sent),0),coalesce(sum(c.received),0),
  coalesce(sum(c.transit),0),coalesce(sum(c.covered),0),
  coalesce(bool_or(r.n is null or r.invalid or coalesce(c.invalid,false) or (r.active=0 and coalesce(c.sent,0)>0)),false),
  coalesce(bool_or(c.label and r.active>0),false),
  min(r.deadline) filter(where r.n=1 and r.positive=1 and coalesce(c.covered,0)<r.active),
  coalesce(bool_or(r.n>1 and coalesce(c.covered,0)<r.active),false)
 into v_paid_count,v_reserved,v_sent,v_received,v_transit,v_covered,v_invalid,v_label,v_due,v_ambiguous
 from paid o left join rights r on r.order_id=o.id left join cargo c on c.order_id=o.id;

 select count(*),count(*) filter(where a.loaded_cbm is null or a.allocated_cbm is null),
  coalesce(sum(a.loaded_cbm) filter(where a.loaded_cbm is not null and a.allocated_cbm is not null),0),
  coalesce(sum(a.allocated_cbm) filter(where a.loaded_cbm is not null and a.allocated_cbm is not null),0)
 into v_members,v_unknown,v_loaded,v_allocated
 from public.konsoliss_container_assignments a where a.user_id=p_customer and a.is_current;

 select exists(select 1 from public.konsoliss_entitlement_movements m
  join public.konsoliss_entitlement_rights r on r.id=m.right_id and r.order_id=m.order_id
  join public.konsoliss_booking_orders o on o.id=r.order_id and o.customer_id=r.customer_id
  where r.customer_id=p_customer and m.reason='expired' and m.delta_cbm<0 and o.paid_at is not null
    and length(trim(coalesce(o.verified_payment_reference,'')))>0)
 into v_expired;
 -- Operational fulfillment identities and costs are NEVER returned to the customer.
 select exists(select 1 from public.konsoliss_partner_fulfillment_cases f join public.konsoliss_booking_orders o on o.id=f.order_id
   where o.customer_id=p_customer and o.paid_at is not null and o.verified_payment_reference is not null
   and o.status in ('reserved','held','fulfilling','ready') and f.status='incident'),
  exists(select 1 from public.konsoliss_partner_fulfillment_cases f join public.konsoliss_booking_orders o on o.id=f.order_id
   where o.customer_id=p_customer and o.paid_at is not null and o.verified_payment_reference is not null
   and o.status in ('reserved','held','fulfilling','ready') and f.status in ('accepted_by_carrier','custody_transferred')
   and f.quote_verified and f.approved_by is not null)
 into v_incident,v_prepare;

 -- Explicit exact CBM limits precede rounding for the existing three-decimal read model.
 if v_invalid or v_reserved<0 or v_reserved>9999999.999 or v_sent<0 or v_sent>9999999.999
    or v_loaded<0 or v_allocated<v_loaded or v_allocated>v_reserved or v_allocated>v_sent
    or v_allocated>v_received or (v_reserved=0 and v_members>0) then
  return jsonb_build_object('kind','unavailable');
 end if;
 if v_paid_count=0 and not v_expired then return jsonb_build_object('kind','unrecorded');end if;
 if v_reserved=0 and v_sent=0 and v_members=0 and not v_expired then return jsonb_build_object('kind','unrecorded');end if;
 v_kind:='recorded';v_r:=round(v_reserved,3);v_s:=round(v_sent,3);
 if v_reserved>0 and v_r=0 then return jsonb_build_object('kind','unavailable');end if;
 v_status:=case
  when v_incident then 'incident_review'
  when v_reserved=0 and v_sent=0 and v_expired then 'expired'
  when v_prepare and v_loaded=0 then 'preparing'
  when v_allocated>0 then null
  when v_received>0 and v_transit>0 then 'warehouse_and_transit'
  when v_received>0 then 'warehouse'
  when v_transit>0 then 'inbound_warehouse'
  when v_label then 'label_created'
  when v_reserved>0 then 'nothing_sent'
  else null end;
 return jsonb_build_object('kind',v_kind,'status_code',v_status,
  'tracking_due_at',case when not v_ambiguous then v_due else null end,
  'unknown_measurements',v_unknown,
  'reserved_exact',v_reserved,'sent_exact',v_sent,'received_exact',v_received,
  'progress',jsonb_build_object('reserved_cbm',v_r,'sent_cbm',v_s,'loaded_cbm',v_loaded,
   'inbound_to_container_cbm',v_allocated-v_loaded,'allocated_cbm',v_allocated,
   'at_warehouse_or_in_transit_cbm',greatest(0,v_s-v_allocated),
   'reserved_not_sent_cbm',greatest(0,v_r-v_s),'not_allocated_cbm',greatest(0,v_r-v_allocated),
   'allocated_percent',case when v_r>0 then round(v_allocated/v_r*100,2) else 0 end),
  'warehouse_cbm',round(v_received,3),'transit_cbm',round(v_transit,3));
end $function$
;
-- Serialized account-level guard: until piece-to-container allocations exist, never allow
-- positive aggregate loading for an account with an unresolved supplier return.
create function private.konsoliss_warehouse_guard_assignment_return() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then
  if exists(select 1 from private.konsoliss_warehouse_allocations where customer_id=old.user_id and container_id=old.container_id) then raise exception 'PHYSICAL_PACKAGE_ALLOCATION_IMMUTABLE' using errcode='55000';end if;
  return old;
 end if;
 if tg_op='UPDATE' and not new.is_current and exists(select 1 from private.konsoliss_warehouse_allocations where customer_id=old.user_id and container_id=old.container_id) then raise exception 'PHYSICAL_PACKAGE_ALLOCATION_IMMUTABLE' using errcode='55000';end if;
 if new.is_current and exists(select 1 from public.konsoliss_consignment_pieces p where p.customer_id=new.user_id) then
  if coalesce(new.allocated_cbm,0)<>(select coalesce(sum(a.cbm),0) from private.konsoliss_warehouse_allocations a where a.customer_id=new.user_id and a.container_id=new.container_id) or coalesce(new.loaded_cbm,0)<>(select coalesce(sum(a.cbm),0) from private.konsoliss_warehouse_allocations a where a.customer_id=new.user_id and a.container_id=new.container_id and state='loaded') then
   raise exception 'PIECE_SCAN_TOTALS_REQUIRED' using errcode='55000';
  end if;
 end if;
 if new.is_current and (coalesce(new.allocated_cbm,0)>0 or coalesce(new.loaded_cbm,0)>0) then
  perform pg_advisory_xact_lock(hashtextextended('konsoliss-return-owner:'||new.user_id::text,0));
  if exists(select 1 from private.konsoliss_supplier_returns where customer_id=new.user_id and status in('requested','quoted','paid')) then
   raise exception 'UNRESOLVED_SUPPLIER_RETURN' using errcode='55000';
  end if;
 end if;
 return new;
end $$;
create trigger konsoliss_warehouse_guard_assignment_return before insert or update or delete on public.konsoliss_container_assignments for each row execute function private.konsoliss_warehouse_guard_assignment_return();
revoke all on function private.konsoliss_warehouse_guard_assignment_return() from public,anon,authenticated;
-- Legacy declaration UI will navigate to the complete carrier form instead.
revoke execute on function public.konsoliss_customer_declare_piece(uuid,text,text,text,numeric,numeric) from public,anon,authenticated;
