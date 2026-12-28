-- Konso is a read-only projection over the existing paid entitlement and measured cargo contracts.
-- The only new operational records are audited schedule/enquiry publication settings. No payment gates change.
create schema if not exists konsoliss_konso_internal;
revoke all on schema konsoliss_konso_internal from public,anon;
grant usage on schema konsoliss_konso_internal to authenticated;
create table if not exists private.konsoliss_konso_schedules(
 container_id uuid primary key references public.konsoliss_containers(id) on delete restrict,
 cutoff_at timestamptz,
 departure_at timestamptz,
 enquiries_published boolean not null default false,
 revision bigint not null default 1 check(revision>0),
 updated_at timestamptz not null default now(),
 updated_by uuid not null,
 check(cutoff_at is null or departure_at is null or cutoff_at<=departure_at),
 check(not enquiries_published or (cutoff_at is not null and departure_at is not null))
);
alter table private.konsoliss_konso_schedules enable row level security;
revoke all on private.konsoliss_konso_schedules from public,anon,authenticated;

create or replace function konsoliss_konso_internal.staff() returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.wantiss_admin_staff s where s.user_id=auth.uid() and s.role='super_admin' and s.status='active')
$$;
revoke all on function konsoliss_konso_internal.staff() from public,anon,authenticated;

-- Owner authorization occurs inside the non-exposed definer, and no foreign IDs or notes are returned.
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
      'cutoff_at',o.cutoff_at,'departure_at',o.departure_at,'allocated_percent',o.allocated_percent) order by o.cutoff_at,o.id)
  from (select c.id,c.container_number,r.country,r.region,r.shipping_mode,r.delivery,s.cutoff_at,s.departure_at,
   case when z.n=z.valid and z.total between 0 and 68 then round(z.total/68*100,3) else null end allocated_percent
   from private.konsoliss_konso_schedules s join public.konsoliss_containers c on c.id=s.container_id
   join public.konsoliss_booking_routes r on r.code=c.warehouse_route_code
   cross join lateral(select count(*) n,count(*)filter(where a.allocated_cbm>=0 and a.allocated_cbm<=68 and a.loaded_cbm>=0 and a.loaded_cbm<=a.allocated_cbm) valid,coalesce(sum(a.allocated_cbm),0) total
      from public.konsoliss_container_assignments a where a.container_id=c.id and a.is_current) z
   where s.enquiries_published and c.status='filling' and c.container_type='40HQ' and c.capacity_cbm=68
   and r.service_verified and r.requests_enabled and s.cutoff_at>now() and s.departure_at>=s.cutoff_at
   and z.n=z.valid and z.total<68
   order by s.cutoff_at,c.id limit 50) o
 ),'[]'::jsonb));
end $$;

create or replace function konsoliss_konso_internal.packages(p_container uuid,p_limit integer,p_offset integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result jsonb;
begin
 if actor is null then raise exception 'SIGN_IN_REQUIRED' using errcode='28000';end if;
 if p_container is null or p_limit is null or p_limit not between 1 and 30 or p_offset is null or p_offset<0 then raise exception 'INVALID_PACKAGE_PAGE' using errcode='22023';end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]'::jsonb) into result from (
  select p.id,p.piece_reference reference,p.description,a.cbm,a.state
  from private.konsoliss_warehouse_allocations a join public.konsoliss_consignment_pieces p on p.id=a.piece_id and p.customer_id=actor and p.warehouse_returned_at is null
  join public.konsoliss_booking_orders o on o.id=p.order_id and o.customer_id=actor and o.paid_at is not null and o.paid_cents>0 and nullif(trim(o.verified_payment_reference),'') is not null
  where a.customer_id=actor and a.container_id=p_container order by p.id limit p_limit offset p_offset
 ) x;
 return result;
end $$;

create or replace function konsoliss_konso_internal.admin_list() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not konsoliss_konso_internal.staff() then raise exception 'STAFF_REQUIRED' using errcode='42501';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'number',c.container_number,'status',c.status,'route',c.warehouse_route_code,
  'service_verified',coalesce(r.service_verified,false),'requests_enabled',coalesce(r.requests_enabled,false),
  'capacity_cbm',c.capacity_cbm,'allocated_cbm',case when z.n=z.valid and z.allocated between 0 and c.capacity_cbm then z.allocated else null end,
  'loaded_cbm',case when z.n=z.valid and z.allocated between 0 and c.capacity_cbm and z.loaded between 0 and z.allocated then z.loaded else null end,
  'cutoff_at',s.cutoff_at,'departure_at',s.departure_at,'enquiries_published',coalesce(s.enquiries_published,false),'revision',coalesce(s.revision,0))
  order by c.updated_at desc,c.id)
  from public.konsoliss_containers c left join public.konsoliss_booking_routes r on r.code=c.warehouse_route_code
  left join private.konsoliss_konso_schedules s on s.container_id=c.id
  cross join lateral(select count(*) n,count(*)filter(where a.allocated_cbm>=0 and a.allocated_cbm<=c.capacity_cbm and a.loaded_cbm>=0 and a.loaded_cbm<=a.allocated_cbm) valid,
   coalesce(sum(a.allocated_cbm),0) allocated,coalesce(sum(a.loaded_cbm),0) loaded from public.konsoliss_container_assignments a where a.container_id=c.id and a.is_current) z
 ),'[]'::jsonb);
end $$;

create or replace function konsoliss_konso_internal.save_schedule(p_container uuid,p_cutoff timestamptz,p_departure timestamptz,p_publish boolean,p_expected_revision bigint,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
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
end $$;

-- Public RPCs are invoker-only; auth and ownership are verified in the private implementation.
create or replace function public.konsoliss_konso_snapshot() returns jsonb language sql stable security invoker set search_path='' as $$ select konsoliss_konso_internal.snapshot() $$;
create or replace function public.konsoliss_konso_packages(p_container uuid,p_limit integer default 30,p_offset integer default 0) returns jsonb language sql stable security invoker set search_path='' as $$ select konsoliss_konso_internal.packages(p_container,p_limit,p_offset) $$;
create or replace function public.konsoliss_admin_konso_list() returns jsonb language sql stable security invoker set search_path='' as $$ select konsoliss_konso_internal.admin_list() $$;
create or replace function public.konsoliss_admin_konso_save_schedule(p_container uuid,p_cutoff timestamptz,p_departure timestamptz,p_publish boolean,p_expected_revision bigint,p_reason text) returns jsonb language sql security invoker set search_path='' as $$ select konsoliss_konso_internal.save_schedule(p_container,p_cutoff,p_departure,p_publish,p_expected_revision,p_reason) $$;
revoke all on function konsoliss_konso_internal.snapshot(),konsoliss_konso_internal.packages(uuid,integer,integer),konsoliss_konso_internal.admin_list(),konsoliss_konso_internal.save_schedule(uuid,timestamptz,timestamptz,boolean,bigint,text),public.konsoliss_konso_snapshot(),public.konsoliss_konso_packages(uuid,integer,integer),public.konsoliss_admin_konso_list(),public.konsoliss_admin_konso_save_schedule(uuid,timestamptz,timestamptz,boolean,bigint,text) from public,anon,authenticated;
grant execute on function konsoliss_konso_internal.snapshot(),konsoliss_konso_internal.packages(uuid,integer,integer),konsoliss_konso_internal.admin_list(),konsoliss_konso_internal.save_schedule(uuid,timestamptz,timestamptz,boolean,bigint,text),public.konsoliss_konso_snapshot(),public.konsoliss_konso_packages(uuid,integer,integer),public.konsoliss_admin_konso_list(),public.konsoliss_admin_konso_save_schedule(uuid,timestamptz,timestamptz,boolean,bigint,text) to authenticated;
notify pgrst,'reload schema';

-- Extend only the existing CMS whitelist; preserve concurrently added keys and all previous validation.
do $cms$
declare labels jsonb := '{"konso.title":"Konso","konso.detail":"Consolidation details","konso.active":"Active","konso.unassigned":"Unassigned","konso.completed":"Completed","konso.available":"Available consolidations","konso.space":"My space","konso.purchased":"Purchased","konso.allocated":"Allocated","konso.loaded":"Loaded","konso.awaiting":"{volume} CBM awaiting allocation","konso.bookings":"{count} booking(s)","konso.containers":"My containers","konso.past":"Past consolidations","konso.preview":"Preview data","konso.live":"Back to live","konso.showPreview":"View preview","konso.shared":"Shared space","konso.full":"Full container","konso.china":"China","konso.unknownRoute":"Route not confirmed","konso.occupancy":"Container occupancy","konso.loadedOf":"{loaded} of {capacity} CBM loaded","konso.free":"{volume} CBM free","konso.myAllocated":"My allocated","konso.myLoaded":"My loaded","konso.myLoadedSpace":"My loaded space","konso.myPackages":"My packages","konso.packages":"Packages","konso.packageCount":"{count} package(s)","konso.cutoff":"Loading cutoff","konso.departure":"Estimated departure","konso.schedule":"Loading schedule","konso.notConfirmed":"Not confirmed","konso.details":"View details","konso.bookMore":"Book more space","konso.loadItems":"Load items","konso.manageAllocation":"Manage allocation","konso.documents":"Documents","konso.requestDocuments":"Request records","konso.viewShipment":"View shipment","konso.track":"Track shipment","konso.booking":"Booking {reference}","konso.register":"Register packages","konso.review":"Review packages","konso.trackingDue":"Tracking deadline","konso.notAssigned":"Not assigned yet","konso.reconcile":"Allocation is being reconciled.","konso.empty":"No consolidations yet","konso.noOffers":"No published upcoming consolidations","konso.enquiry":"Check availability","konso.offerNotice":"Availability is confirmed by the team. An enquiry does not reserve space or charge you.","konso.committed":"Allocated capacity","konso.previewOnly":"Preview only — no request or charge","konso.noPackages":"No packages assigned to this container yet","konso.staged":"Staged","konso.physicallyLoaded":"Physically loaded","konso.more":"Load more","konso.error":"Unable to load consolidations","konso.actionRequired":"Action required","konso.support":"Booking support","konso.sampleCountryDO":"Dominican Republic","konso.sampleCountryHT":"Haiti","konso.portPAP":"Port-au-Prince","konso.portCAP":"Cap-Haïtien","konso.portCAY":"Les Cayes"}'::jsonb; fn text; marker text:='::jsonb; k text; v text; expected text[]; actual text[];'; replacement text;
begin
 select pg_get_functiondef('public.konsoliss_validate_homepage_content()'::regprocedure) into fn;
 if position('"konso.title"' in fn)>0 then raise exception 'KONSO_CMS_KEYS_ALREADY_PRESENT';end if;
 if length(fn)-length(replace(fn,marker,''))<>length(marker) then raise exception 'KONSO_CMS_VALIDATOR_CHANGED';end if;
 replacement:='::jsonb || '||quote_literal(labels::text)||'::jsonb; k text; v text; expected text[]; actual text[];';
 execute replace(fn,marker,replacement);
end $cms$;
