-- Sourcing+ lifecycle. No financial/provider activation and no shipping configuration changes.
alter table public.konsoliss_sourcing_requests
 add column work_state text not null default 'not_started' check(work_state in ('not_started','researching','sample_ordered','research_completed','purchasing','supplier_change','supplier_ordered','inbound','warehouse_received','external_dispatched','external_delivered','refund_review','closed')),
 add column research_started_at timestamptz,
 add column delivery_mode text not null default 'konsoliss' check(delivery_mode in ('konsoliss','external_china')),
 add column external_destination jsonb,
 add column external_verified_at timestamptz,
 add column fulfillment_route text references public.konsoliss_booking_routes(code),
 add column fulfillment_warehouse_id uuid references private.konsoliss_warehouses(id),
 add column supplier_order_reference text,
 add column expected_pieces integer check(expected_pieces between 1 and 100),
 add column external_tracking text,
 add constraint sourcing_destination_mode check((delivery_mode='external_china')=(external_destination is not null)),
 add constraint sourcing_internal_fulfillment check(delivery_mode='konsoliss' or (fulfillment_route is null and fulfillment_warehouse_id is null));
alter table public.konsoliss_sourcing_offers
 add column withdrawn_at timestamptz;
alter table public.konsoliss_sourcing_offers drop constraint konsoliss_sourcing_offers_offer_kind_check,drop constraint sourcing_offer_type_amounts;
alter table public.konsoliss_sourcing_offers add constraint konsoliss_sourcing_offers_offer_kind_check check(offer_kind in ('merchandise','service','sample')),
 add constraint sourcing_offer_type_amounts check(jsonb_typeof(lines)='array' and ((offer_kind='merchandise' and jsonb_array_length(lines) between 1 and 20 and items_usd_cents>0) or (offer_kind='service' and jsonb_array_length(lines)=0 and items_usd_cents=0 and domestic_usd_cents=0 and service_usd_cents>0) or (offer_kind='sample' and jsonb_array_length(lines)=1 and items_usd_cents>0 and service_usd_cents>0)));
alter table public.konsoliss_sourcing_payments add column effective_offer_id uuid references public.konsoliss_sourcing_offers(id),add column effective_amount_cents bigint check(effective_amount_cents>0),add column refunded_cents bigint not null default 0 check(refunded_cents>=0);
alter table public.konsoliss_sourcing_payments drop constraint konsoliss_sourcing_payments_status_check,drop constraint konsoliss_sourcing_payments_check,drop constraint konsoliss_sourcing_payments_check1;
alter table public.konsoliss_sourcing_payments add constraint sourcing_payment_status check(status in ('awaiting_payment','paid','cancelled','refunded','partially_refunded')),
 add constraint sourcing_payment_debit check((status in ('paid','refunded','partially_refunded'))=(wallet_transaction_id is not null)),
 add constraint sourcing_payment_refund check((status in ('refunded','partially_refunded'))=(refund_transaction_id is not null)),
 add constraint sourcing_payment_effective check((effective_offer_id is null)=(effective_amount_cents is null)),
 add constraint sourcing_refund_bound check(refunded_cents<=coalesce(effective_amount_cents,amount_cents));
-- No refunded rows exist at migration time, but keep the upgrade compatible.
update public.konsoliss_sourcing_payments set refunded_cents=amount_cents where status='refunded' and refunded_cents=0;

create table public.konsoliss_sourcing_changes(
 id uuid primary key default gen_random_uuid(),request_id uuid not null references public.konsoliss_sourcing_requests(id),
 prior_offer_id uuid not null references public.konsoliss_sourcing_offers(id),revised_offer_id uuid references public.konsoliss_sourcing_offers(id),
 reason text not null check(length(reason) between 10 and 2000),
 status text not null check(status in ('awaiting_quote','awaiting_approval','approved_pending_payment','approved','rejected','superseded')),
 old_total_cents bigint not null check(old_total_cents>0),new_total_cents bigint check(new_total_cents>0),
 delta_cents bigint generated always as (new_total_cents-old_total_cents) stored,
 wallet_transaction_id uuid unique references public.wallet_transactions(id),
 created_at timestamptz not null default now(),decided_at timestamptz,staff_id uuid not null references auth.users(id),
 check((revised_offer_id is null)=(new_total_cents is null))
);
create unique index sourcing_single_active_change on public.konsoliss_sourcing_changes(request_id) where status in ('awaiting_quote','awaiting_approval','approved_pending_payment');
create index sourcing_changes_request on public.konsoliss_sourcing_changes(request_id);
create table public.konsoliss_sourcing_refund_reviews(
 id uuid primary key default gen_random_uuid(),request_id uuid not null references public.konsoliss_sourcing_requests(id),
 previous_state text not null,reason text not null check(length(reason) between 10 and 2000),
 status text not null check(status in ('pending','approved','declined')),decision_reason text,
 refund_cents bigint check(refund_cents>=0),created_at timestamptz not null default now(),decided_at timestamptz,staff_id uuid references auth.users(id)
);
create unique index sourcing_one_refund_review on public.konsoliss_sourcing_refund_reviews(request_id) where status='pending';
create index sourcing_refund_review_request on public.konsoliss_sourcing_refund_reviews(request_id);
create table public.konsoliss_sourcing_parcel_links(
 request_id uuid not null references public.konsoliss_sourcing_requests(id),
 piece_id uuid primary key references public.konsoliss_consignment_pieces(id),
 staff_id uuid not null references auth.users(id),created_at timestamptz not null default now()
);
create index sourcing_links_request on public.konsoliss_sourcing_parcel_links(request_id);
create table public.konsoliss_sourcing_findings(
 id uuid primary key default gen_random_uuid(),request_id uuid not null references public.konsoliss_sourcing_requests(id),
 author_id uuid not null references auth.users(id),kind text not null check(kind in ('report','video')),
 remarks text not null check(length(remarks) between 10 and 2000),
 object_path text unique, status text not null default 'draft' check(status in ('draft','published','withdrawn')),
 created_at timestamptz not null default now(),published_at timestamptz,
 check((kind='video')=(object_path is not null))
);
create index sourcing_findings_request on public.konsoliss_sourcing_findings(request_id);
do $$declare t text;begin
 foreach t in array array['konsoliss_sourcing_changes','konsoliss_sourcing_refund_reviews','konsoliss_sourcing_parcel_links','konsoliss_sourcing_findings'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy sourcing_staff_read on public.%I for select to authenticated using ((select konsoliss_sourcing_private.is_staff()))',t);
  execute format('create policy sourcing_owner_read on public.%I for select to authenticated using (%s exists(select 1 from public.konsoliss_sourcing_requests r where r.id=request_id and r.customer_id=(select auth.uid())))',t,case when t='konsoliss_sourcing_findings' then 'status=''published'' and' else '' end);
 end loop;
end $$;

-- Private evidence; owners never receive direct Storage SELECT or write rights.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('konsoliss-sourcing-findings','konsoliss-sourcing-findings',false,6291456,array['video/mp4']);
create function konsoliss_sourcing_private.video_access(p_path text,p_write boolean) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare rid uuid;
begin
 if not konsoliss_sourcing_private.is_staff() or p_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.mp4$' then return false;end if;
 begin rid=split_part(p_path,'/',1)::uuid; exception when invalid_text_representation then return false;end;
 return exists(select 1 from public.konsoliss_sourcing_requests r join public.konsoliss_sourcing_payments p on p.request_id=r.id where r.id=rid and r.kind='smart' and p.status='paid' and (not p_write or r.work_state in ('researching','sample_ordered')));
end $$;
revoke all on function konsoliss_sourcing_private.video_access(text,boolean) from public,anon,authenticated;
grant execute on function konsoliss_sourcing_private.video_access(text,boolean) to authenticated;
create policy sourcing_findings_staff_upload on storage.objects for insert to authenticated with check(bucket_id='konsoliss-sourcing-findings' and konsoliss_sourcing_private.video_access(name,true));
create policy sourcing_findings_staff_read on storage.objects for select to authenticated using(bucket_id='konsoliss-sourcing-findings' and konsoliss_sourcing_private.video_access(name,false));
create policy sourcing_findings_staff_delete_unendorsed on storage.objects for delete to authenticated using(bucket_id='konsoliss-sourcing-findings' and konsoliss_sourcing_private.video_access(name,false) and not exists(select 1 from public.konsoliss_sourcing_findings f where f.object_path=name and f.status in ('published','withdrawn')));

-- Customer destination is immutable within a request, including idempotent retries.
create function konsoliss_sourcing_private.submit_v2(p_key uuid,p_kind text,p_items jsonb,p_destination text,p_notes text,p_delivery_mode text,p_external jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=(select auth.uid()); r public.konsoliss_sourcing_requests%rowtype; old_id uuid; result jsonb; normalized jsonb;
begin
 if uid is null or p_key is null then raise exception 'SIGN_IN_REQUIRED' using errcode='42501';end if;
 if p_delivery_mode not in ('konsoliss','external_china') or p_delivery_mode is null then raise exception 'INVALID_DESTINATION' using errcode='22023';end if;
 if p_delivery_mode='external_china' then
  if p_kind<>'buy' or jsonb_typeof(p_external) is distinct from 'object' or exists(select 1 from jsonb_object_keys(p_external) k where k not in ('name','phone','province','city','address','customer_code'))
  or length(trim(coalesce(p_external->>'name',''))) not between 2 and 100 or length(trim(coalesce(p_external->>'phone',''))) not between 6 and 40
  or length(trim(coalesce(p_external->>'province',''))) not between 2 and 100 or length(trim(coalesce(p_external->>'city',''))) not between 2 and 100
  or length(trim(coalesce(p_external->>'address',''))) not between 10 and 500 or length(trim(coalesce(p_external->>'customer_code','')))>100
  then raise exception 'COMPLETE_CHINA_WAREHOUSE_ADDRESS' using errcode='22023';end if;
  normalized=jsonb_build_object('name',trim(p_external->>'name'),'phone',trim(p_external->>'phone'),'province',trim(p_external->>'province'),'city',trim(p_external->>'city'),'address',trim(p_external->>'address'),'customer_code',trim(coalesce(p_external->>'customer_code','')));
 elsif p_external is not null then raise exception 'INVALID_DESTINATION' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||':sourcing-submit',0));
 select id into old_id from public.konsoliss_sourcing_requests where customer_id=uid and operation_key=p_key;
 result=konsoliss_sourcing_private.submit(p_key,p_kind,p_items,p_destination,p_notes);
 select * into strict r from public.konsoliss_sourcing_requests where id=(result->>'id')::uuid for update;
 if old_id is not null then
  if r.delivery_mode<>p_delivery_mode or r.external_destination is distinct from normalized then raise exception 'RETRY_DESTINATION_CHANGED' using errcode='22023';end if;
 else
  update public.konsoliss_sourcing_requests set delivery_mode=p_delivery_mode,external_destination=normalized where id=r.id returning * into r;
 end if;
 return to_jsonb(r);
end $$;
create function public.konsoliss_sourcing_submit_v2(p_key uuid,p_kind text,p_items jsonb,p_destination text,p_notes text,p_delivery_mode text,p_external jsonb) returns jsonb language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.submit_v2(p_key,p_kind,p_items,p_destination,p_notes,p_delivery_mode,p_external)$$;

create function konsoliss_sourcing_private.fulfillment_ready(p_request uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select case when r.delivery_mode='external_china' then r.external_verified_at is not null
 else exists(select 1 from public.konsoliss_booking_routes b where b.code=r.fulfillment_route and b.service_verified and b.requests_enabled)
 and exists(select 1 from private.konsoliss_warehouses w where w.id=r.fulfillment_warehouse_id and w.active) end from public.konsoliss_sourcing_requests r where r.id=p_request),false)
$$;
-- The route and address are chosen only from existing configuration. No route is activated here.
create function konsoliss_sourcing_private.fulfillment_options() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not konsoliss_sourcing_private.is_staff() then raise exception 'FORBIDDEN' using errcode='42501';end if;
 return jsonb_build_object('routes',coalesce((select jsonb_agg(jsonb_build_object('code',code,'country',country,'region',region,'mode',shipping_mode,'delivery',delivery) order by code) from public.konsoliss_booking_routes where service_verified and requests_enabled),'[]'::jsonb),'warehouses',coalesce((select jsonb_agg(jsonb_build_object('id',id,'label',label) order by label) from private.konsoliss_warehouses where active),'[]'::jsonb));
end $$;
create function public.konsoliss_sourcing_fulfillment_options() returns jsonb language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.fulfillment_options()$$;
create function konsoliss_sourcing_private.set_fulfillment(p_request uuid,p_revision integer,p_route text,p_warehouse uuid,p_note text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.konsoliss_sourcing_requests%rowtype; uid uuid:=(select auth.uid());
begin
 if not konsoliss_sourcing_private.is_staff() then raise exception 'FORBIDDEN' using errcode='42501';end if;
 select * into r from public.konsoliss_sourcing_requests where id=p_request for update;
 if not found or r.kind<>'buy' or r.revision is distinct from p_revision or r.work_state<>'not_started' or r.status not in ('submitted','in_review','needs_information','quoted','quote_selected') or exists(select 1 from public.konsoliss_sourcing_payments where request_id=r.id and status='paid') or length(trim(coalesce(p_note,''))) not between 10 and 2000 then raise exception 'FULFILLMENT_NOT_EDITABLE' using errcode='55000';end if;
 if r.delivery_mode='external_china' then
  if p_route is not null or p_warehouse is not null then raise exception 'EXTERNAL_NOT_KONSOLISS' using errcode='22023';end if;
  update public.konsoliss_sourcing_requests set external_verified_at=now(),revision=revision+1,updated_at=now() where id=r.id returning * into r;
 else
  if not exists(select 1 from public.konsoliss_booking_routes where code=p_route and service_verified and requests_enabled) or not exists(select 1 from private.konsoliss_warehouses where id=p_warehouse and active) then raise exception 'VERIFIED_ROUTE_REQUIRED' using errcode='55000';end if;
  update public.konsoliss_sourcing_requests set fulfillment_route=p_route,fulfillment_warehouse_id=p_warehouse,revision=revision+1,updated_at=now() where id=r.id returning * into r;
 end if;
 insert into public.konsoliss_sourcing_messages(request_id,sender_id,sender_kind,operation_key,body) values(r.id,uid,'staff',gen_random_uuid(),trim(p_note));
 insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,uid,'fulfillment_verified',r.revision);
 return to_jsonb(r);
end $$;
create function public.konsoliss_sourcing_set_fulfillment(p_request uuid,p_revision integer,p_route text,p_warehouse uuid,p_note text) returns jsonb language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.set_fulfillment(p_request,p_revision,p_route,p_warehouse,p_note)$$;

-- Only actually paid requests advance. Research notes, sample supplier reference, and evidence are recorded.
create function konsoliss_sourcing_private.work(p_request uuid,p_revision integer,p_action text,p_note text,p_reference text,p_count integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.konsoliss_sourcing_requests%rowtype; p public.konsoliss_sourcing_payments%rowtype; uid uuid:=(select auth.uid()); next_state text; sample boolean; approved public.konsoliss_sourcing_offers%rowtype;
begin
 if not konsoliss_sourcing_private.is_staff() then raise exception 'FORBIDDEN' using errcode='42501';end if;
 select * into r from public.konsoliss_sourcing_requests where id=p_request for update;
 if not found or r.revision is distinct from p_revision or r.status<>'quote_selected' or length(trim(coalesce(p_note,''))) not between 10 and 2000 then raise exception 'REQUEST_CHANGED' using errcode='40001';end if;
 select * into p from public.konsoliss_sourcing_payments where request_id=r.id for update;
 if not found or p.status<>'paid' or coalesce(p.effective_offer_id,p.offer_id) is distinct from r.selected_offer_id then raise exception 'PAYMENT_REQUIRED' using errcode='55000';end if;
 select * into strict approved from public.konsoliss_sourcing_offers where id=r.selected_offer_id and request_id=r.id;
 if approved.withdrawn_at is not null or exists(select 1 from public.konsoliss_sourcing_changes where request_id=r.id and status in ('awaiting_quote','awaiting_approval','approved_pending_payment')) or exists(select 1 from public.konsoliss_sourcing_refund_reviews where request_id=r.id and status='pending') then raise exception 'CUSTOMER_DECISION_PENDING' using errcode='55000';end if;
 sample=r.kind='smart' and r.items->0->>'service_code'='sample';
 if p_action='start_research' and r.kind='smart' and r.work_state='not_started' then next_state='researching';
 elsif p_action='order_sample' and sample and approved.offer_kind='sample' and approved.expires_at>now() and r.work_state='researching' and length(trim(coalesce(p_reference,''))) between 3 and 250 then next_state='sample_ordered';
 elsif p_action='finish_research' and r.kind='smart' and ((not sample and r.work_state='researching') or (sample and r.work_state='sample_ordered' and exists(select 1 from public.konsoliss_sourcing_findings where request_id=r.id and status='published' and kind='video'))) and exists(select 1 from public.konsoliss_sourcing_findings where request_id=r.id and status='published' and kind='report') then next_state='research_completed';
 elsif p_action='start_purchase' and r.kind='buy' and r.work_state='not_started' and approved.expires_at>now() and konsoliss_sourcing_private.fulfillment_ready(r.id) then next_state='purchasing';
 elsif p_action='supplier_ordered' and r.kind='buy' and r.work_state='purchasing' and konsoliss_sourcing_private.fulfillment_ready(r.id) and length(trim(coalesce(p_reference,''))) between 3 and 250 and p_count between 1 and 100 then next_state='supplier_ordered';
 elsif p_action='external_dispatch' and r.kind='buy' and r.delivery_mode='external_china' and r.work_state='supplier_ordered' and r.external_verified_at is not null and length(trim(coalesce(p_reference,''))) between 6 and 250 then next_state='external_dispatched';
 elsif p_action='external_received' and r.delivery_mode='external_china' and r.work_state='external_dispatched' and length(trim(coalesce(p_reference,''))) between 3 and 250 then next_state='external_delivered';
 elsif p_action='complete_handoff' and r.delivery_mode='konsoliss' and r.work_state in ('supplier_ordered','inbound') and r.expected_pieces=(select count(*) from public.konsoliss_sourcing_parcel_links where request_id=r.id)
  and not exists(select 1 from public.konsoliss_sourcing_parcel_links l join public.konsoliss_consignment_pieces c on c.id=l.piece_id join public.konsoliss_booking_orders b on b.id=c.order_id join public.konsoliss_booking_quotes q on q.id=b.quote_id left join public.konsoliss_piece_carrier_records k on k.piece_id=c.id where l.request_id=r.id and (c.customer_id<>r.customer_id or b.customer_id<>r.customer_id or q.route_code is distinct from r.fulfillment_route or c.received_at is null or c.verified_by is null or c.cbm_reserved_only or c.warehouse_returned_at is not null or k.warehouse_id is distinct from r.fulfillment_warehouse_id))
  then next_state='warehouse_received';
 else raise exception 'WORK_ACTION_NOT_AVAILABLE' using errcode='55000';end if;
 update public.konsoliss_sourcing_requests set work_state=next_state,revision=revision+1,updated_at=now(),research_started_at=case when p_action='start_research' then now() else research_started_at end,
 supplier_order_reference=case when p_action in ('order_sample','supplier_ordered') then trim(p_reference) else supplier_order_reference end,
 expected_pieces=case when p_action='supplier_ordered' then p_count else expected_pieces end,
 external_tracking=case when p_action='external_dispatch' then trim(p_reference) else external_tracking end where id=r.id returning * into r;
 insert into public.konsoliss_sourcing_messages(request_id,sender_id,sender_kind,operation_key,body) values(r.id,uid,'staff',gen_random_uuid(),trim(p_note)||case when p_action='external_received' then ' · '||trim(p_reference) else '' end);
 insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,uid,p_action,r.revision);
 return to_jsonb(r);
end $$;
create function public.konsoliss_sourcing_work(p_request uuid,p_revision integer,p_action text,p_note text,p_reference text,p_count integer) returns jsonb language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.work(p_request,p_revision,p_action,p_note,p_reference,p_count)$$;

create function konsoliss_sourcing_private.link_piece(p_request uuid,p_revision integer,p_piece uuid,p_note text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.konsoliss_sourcing_requests%rowtype; uid uuid:=(select auth.uid());
begin
 if not konsoliss_sourcing_private.is_staff() then raise exception 'FORBIDDEN' using errcode='42501';end if;
 select * into r from public.konsoliss_sourcing_requests where id=p_request for update;
 if not found or r.revision is distinct from p_revision or r.kind<>'buy' or r.delivery_mode<>'konsoliss' or r.work_state not in ('supplier_ordered','inbound') or length(trim(coalesce(p_note,''))) not between 10 and 2000 or not exists(select 1 from public.konsoliss_sourcing_payments where request_id=r.id and status='paid') then raise exception 'HANDOFF_NOT_AVAILABLE' using errcode='55000';end if;
 if (select count(*) from public.konsoliss_sourcing_parcel_links where request_id=r.id)>=r.expected_pieces then raise exception 'MANIFEST_FULL' using errcode='55000';end if;
 if not exists(select 1 from public.konsoliss_consignment_pieces c join public.konsoliss_booking_orders b on b.id=c.order_id join public.konsoliss_booking_quotes q on q.id=b.quote_id join public.konsoliss_piece_carrier_records k on k.piece_id=c.id where c.id=p_piece and c.customer_id=r.customer_id and c.parent_piece_id is null and not c.cbm_reserved_only and c.warehouse_returned_at is null and b.customer_id=r.customer_id and b.status in ('reserved','fulfilling','ready','completed') and q.route_code=r.fulfillment_route and k.customer_id=r.customer_id and k.warehouse_id=r.fulfillment_warehouse_id and k.destination_verified_at is not null and k.ownership_verified_at is not null and k.status='carrier_accepted') then raise exception 'MATCHING_VERIFIED_PIECE_REQUIRED' using errcode='55000';end if;
 insert into public.konsoliss_sourcing_parcel_links(request_id,piece_id,staff_id) values(r.id,p_piece,uid);
 update public.konsoliss_sourcing_requests set work_state='inbound',revision=revision+1,updated_at=now() where id=r.id returning * into r;
 insert into public.konsoliss_sourcing_messages(request_id,sender_id,sender_kind,operation_key,body) values(r.id,uid,'staff',gen_random_uuid(),trim(p_note));
 insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,uid,'piece_linked',r.revision);
 return to_jsonb(r);
end $$;
create function public.konsoliss_sourcing_link_piece(p_request uuid,p_revision integer,p_piece uuid,p_note text) returns jsonb language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.link_piece(p_request,p_revision,p_piece,p_note)$$;

create function konsoliss_sourcing_private.finding(p_request uuid,p_revision integer,p_kind text,p_remarks text,p_path text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.konsoliss_sourcing_requests%rowtype; f public.konsoliss_sourcing_findings%rowtype; uid uuid:=(select auth.uid());
begin
 if not konsoliss_sourcing_private.is_staff() then raise exception 'FORBIDDEN' using errcode='42501';end if;
 select * into r from public.konsoliss_sourcing_requests where id=p_request for update;
 if not found or r.revision is distinct from p_revision or r.kind<>'smart' or r.work_state not in ('researching','sample_ordered') or not exists(select 1 from public.konsoliss_sourcing_payments where request_id=r.id and status='paid') or p_kind not in ('report','video') or length(trim(coalesce(p_remarks,''))) not between 10 and 2000 then raise exception 'FINDING_NOT_AVAILABLE' using errcode='55000';end if;
 if (select count(*) from public.konsoliss_sourcing_findings where request_id=r.id)>=40 then raise exception 'FINDING_LIMIT' using errcode='54000';end if;
 if p_kind='video' and r.items->0->>'service_code'='sample' and r.work_state<>'sample_ordered' then raise exception 'SAMPLE_ORDER_REQUIRED' using errcode='55000';end if;
 if p_kind='video' and (p_path is null or p_path !~ ('^'||r.id::text||'/[0-9a-f-]{36}\.mp4$') or not exists(select 1 from storage.objects where bucket_id='konsoliss-sourcing-findings' and name=p_path and (metadata->>'size')::bigint between 1 and 6291456 and metadata->>'mimetype'='video/mp4')) then raise exception 'VALID_PRIVATE_VIDEO_REQUIRED' using errcode='22023';end if;
 if p_kind='report' and p_path is not null then raise exception 'INVALID_REPORT' using errcode='22023';end if;
 insert into public.konsoliss_sourcing_findings(request_id,author_id,kind,remarks,object_path) values(r.id,uid,p_kind,trim(p_remarks),p_path) returning * into f;
 update public.konsoliss_sourcing_requests set revision=revision+1,updated_at=now() where id=r.id returning * into r;
 insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,uid,'finding_drafted',r.revision);
 return to_jsonb(f);
end $$;
create function public.konsoliss_sourcing_finding(p_request uuid,p_revision integer,p_kind text,p_remarks text,p_path text) returns jsonb language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.finding(p_request,p_revision,p_kind,p_remarks,p_path)$$;
create function konsoliss_sourcing_private.endorse_finding(p_request uuid,p_revision integer,p_finding uuid,p_action text,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.konsoliss_sourcing_requests%rowtype; f public.konsoliss_sourcing_findings%rowtype; uid uuid:=(select auth.uid());
begin
 if not konsoliss_sourcing_private.is_staff() then raise exception 'FORBIDDEN' using errcode='42501';end if;
 select * into r from public.konsoliss_sourcing_requests where id=p_request for update;
 if not found or r.revision is distinct from p_revision or r.kind<>'smart' or length(trim(coalesce(p_reason,''))) not between 10 and 2000 then raise exception 'REQUEST_CHANGED' using errcode='40001';end if;
 select * into f from public.konsoliss_sourcing_findings where id=p_finding and request_id=r.id for update;
 if not found then raise exception 'FINDING_UNAVAILABLE' using errcode='22023';end if;
 if p_action='publish' and f.status='draft' and r.work_state in ('researching','sample_ordered') and (f.kind='report' or r.items->0->>'service_code'<>'sample' or r.work_state='sample_ordered') and exists(select 1 from public.konsoliss_sourcing_payments where request_id=r.id and status='paid') and (f.kind='report' or exists(select 1 from storage.objects where bucket_id='konsoliss-sourcing-findings' and name=f.object_path)) then
  update public.konsoliss_sourcing_findings set status='published',published_at=now() where id=f.id returning * into f;
 elsif p_action='withdraw' and f.status in ('draft','published') then update public.konsoliss_sourcing_findings set status='withdrawn' where id=f.id returning * into f;
 else raise exception 'FINDING_ACTION_NOT_AVAILABLE' using errcode='55000';end if;
 update public.konsoliss_sourcing_requests set revision=revision+1,updated_at=now() where id=r.id returning * into r;
 insert into public.konsoliss_sourcing_messages(request_id,sender_id,sender_kind,operation_key,body) values(r.id,uid,'staff',gen_random_uuid(),trim(p_reason));
 insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,uid,'finding_'||p_action,r.revision);
 return to_jsonb(f);
end $$;
create function public.konsoliss_sourcing_endorse_finding(p_request uuid,p_revision integer,p_finding uuid,p_action text,p_reason text) returns jsonb language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.endorse_finding(p_request,p_revision,p_finding,p_action,p_reason)$$;

-- Defense against broader storage grants: this bucket cannot be read directly by customers.
create policy sourcing_findings_restrict_read on storage.objects as restrictive for select to authenticated using(bucket_id<>'konsoliss-sourcing-findings' or konsoliss_sourcing_private.video_access(name,false));
create policy sourcing_findings_restrict_insert on storage.objects as restrictive for insert to authenticated with check(bucket_id<>'konsoliss-sourcing-findings' or konsoliss_sourcing_private.video_access(name,true));
create policy sourcing_findings_restrict_update on storage.objects as restrictive for update to authenticated using(bucket_id<>'konsoliss-sourcing-findings') with check(bucket_id<>'konsoliss-sourcing-findings');
create policy sourcing_findings_restrict_delete on storage.objects as restrictive for delete to authenticated using(bucket_id<>'konsoliss-sourcing-findings' or (konsoliss_sourcing_private.video_access(name,false) and not exists(select 1 from public.konsoliss_sourcing_findings f where f.object_path=name and f.status in ('published','withdrawn'))));
create policy sourcing_findings_no_anon on storage.objects as restrictive for all to anon using(bucket_id<>'konsoliss-sourcing-findings') with check(bucket_id<>'konsoliss-sourcing-findings');

-- Wallet entries use the same USD ledger and account lock. No user/staff may call the helper.
create function konsoliss_sourcing_private.wallet_delta(p_user uuid,p_request uuid,p_amount bigint,p_action text,p_meta jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare tx uuid;
begin
 if p_amount is null or p_amount=0 or abs(p_amount)>1100000000 or p_action not in ('quote_adjustment','refund') or (p_action='refund' and p_amount<0) then raise exception 'INVALID_WALLET_ADJUSTMENT' using errcode='22023';end if;
 perform private.lock_wallet_account_access(p_user);
 if p_amount<0 then
  if not coalesce((select wallet_enabled from public.konsoliss_sourcing_pricing where id=true),false) then raise exception 'SOURCING_PAYMENTS_DISABLED' using errcode='55000';end if;
  if private.wallet_account_access(p_user)<>'active' then raise exception 'WALLET_NOT_ACTIVE' using errcode='42501';end if;
 end if;
 update public.wallets set balance=balance+p_amount::numeric/100,updated_at=now() where user_id=p_user and balance::text not in ('NaN','Infinity','-Infinity') and balance+p_amount::numeric/100>=0;
 if not found then raise exception 'WALLET_UNAVAILABLE_OR_INSUFFICIENT' using errcode='55000';end if;
 insert into public.wallet_transactions(user_id,amount,wallet_amount,wallet_currency,status,description,feature_name,activity_type,direction,reference_id,metadata)
 values(p_user,abs(p_amount)::numeric/100,abs(p_amount)::numeric/100,'USD','completed',case when p_action='refund' then 'Konsoliss sourcing refund' else 'Konsoliss sourcing quotation adjustment' end,'Konsoliss','konsoliss_sourcing_'||p_action,case when p_amount>0 then 'credit' else 'debit' end,p_request::text,coalesce(p_meta,'{}'::jsonb)) returning id into tx;
 return tx;
end $$;
revoke all on function konsoliss_sourcing_private.wallet_delta(uuid,uuid,bigint,text,jsonb) from public,anon,authenticated;

create function konsoliss_sourcing_private.close_refund(p_request uuid,p_cents bigint,p_reason text,p_review uuid) returns void
language plpgsql security definer set search_path='' as $$
declare r public.konsoliss_sourcing_requests%rowtype; p public.konsoliss_sourcing_payments%rowtype; total bigint; tx uuid; uid uuid:=(select auth.uid());
begin
 select * into strict r from public.konsoliss_sourcing_requests where id=p_request for update;
 select * into strict p from public.konsoliss_sourcing_payments where request_id=r.id for update;
 total=coalesce(p.effective_amount_cents,p.amount_cents);
 if p.status<>'paid' or p_cents is null or p_cents not between 1 and total or p.refunded_cents<>0 then raise exception 'REFUND_NOT_AVAILABLE' using errcode='55000';end if;
 tx=konsoliss_sourcing_private.wallet_delta(r.customer_id,r.id,p_cents,'refund',jsonb_build_object('review_id',p_review,'reason',p_reason,'original_payment',p.wallet_transaction_id));
 update public.konsoliss_sourcing_payments set status=case when p_cents=total then 'refunded' else 'partially_refunded' end,refunded_cents=p_cents,refund_transaction_id=tx,refunded_at=now() where request_id=r.id;
 update public.konsoliss_sourcing_changes set status='superseded',decided_at=now() where request_id=r.id and status in ('awaiting_quote','awaiting_approval','approved_pending_payment');
 update public.konsoliss_sourcing_requests set status='cancelled',work_state='closed',revision=revision+1,updated_at=now() where id=r.id returning * into r;
 insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,uid,'wallet_refunded',r.revision);
end $$;
revoke all on function konsoliss_sourcing_private.close_refund(uuid,bigint,text,uuid) from public,anon,authenticated;

create function konsoliss_sourcing_private.request_refund(p_request uuid,p_revision integer,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.konsoliss_sourcing_requests%rowtype; p public.konsoliss_sourcing_payments%rowtype; uid uuid:=(select auth.uid()); review uuid;
begin
 select * into r from public.konsoliss_sourcing_requests where id=p_request and customer_id=uid for update;
 if not found then raise exception 'FORBIDDEN' using errcode='42501';end if;
 if r.revision is distinct from p_revision or r.status<>'quote_selected' or r.work_state in ('refund_review','closed') or length(trim(coalesce(p_reason,''))) not between 10 and 2000 then raise exception 'REFUND_NOT_AVAILABLE' using errcode='55000';end if;
 select * into p from public.konsoliss_sourcing_payments where request_id=r.id for update;
 if not found or p.status<>'paid' then raise exception 'REFUND_NOT_AVAILABLE' using errcode='55000';end if;
 if r.kind='smart' and r.research_started_at is null and r.work_state='not_started' then
  -- Full refund before research begins; atomic with the work-state lock.
  perform konsoliss_sourcing_private.close_refund(r.id,coalesce(p.effective_amount_cents,p.amount_cents),trim(p_reason),null);
 else
  insert into public.konsoliss_sourcing_refund_reviews(request_id,previous_state,reason,status) values(r.id,r.work_state,trim(p_reason),'pending') returning id into review;
  update public.konsoliss_sourcing_requests set work_state='refund_review',revision=revision+1,updated_at=now() where id=r.id returning * into r;
  insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,uid,'refund_review_requested',r.revision);
 end if;
 select * into strict r from public.konsoliss_sourcing_requests where id=p_request;
 return to_jsonb(r);
end $$;
create function public.konsoliss_sourcing_request_refund(p_request uuid,p_revision integer,p_reason text) returns jsonb language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.request_refund(p_request,p_revision,p_reason)$$;

create function konsoliss_sourcing_private.resolve_refund(p_request uuid,p_revision integer,p_review uuid,p_cents bigint,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.konsoliss_sourcing_requests%rowtype; rv public.konsoliss_sourcing_refund_reviews%rowtype; p public.konsoliss_sourcing_payments%rowtype; uid uuid:=(select auth.uid());
begin
 if not konsoliss_sourcing_private.is_staff() then raise exception 'FORBIDDEN' using errcode='42501';end if;
 select * into r from public.konsoliss_sourcing_requests where id=p_request for update;
 if not found or r.revision is distinct from p_revision or r.work_state<>'refund_review' or length(trim(coalesce(p_reason,''))) not between 10 and 2000 then raise exception 'REQUEST_CHANGED' using errcode='40001';end if;
 select * into rv from public.konsoliss_sourcing_refund_reviews where id=p_review and request_id=r.id and status='pending' for update;
 if not found then raise exception 'REVIEW_UNAVAILABLE' using errcode='55000';end if;
 select * into strict p from public.konsoliss_sourcing_payments where request_id=r.id for update;
 if p.status<>'paid' or p_cents is null or p_cents not between 0 and coalesce(p.effective_amount_cents,p.amount_cents) then raise exception 'REFUND_AMOUNT_INVALID' using errcode='22023';end if;
 update public.konsoliss_sourcing_refund_reviews set status=case when p_cents>0 then 'approved' else 'declined' end,decision_reason=trim(p_reason),refund_cents=p_cents,decided_at=now(),staff_id=uid where id=rv.id;
 if p_cents>0 then perform konsoliss_sourcing_private.close_refund(r.id,p_cents,trim(p_reason),rv.id);
 else update public.konsoliss_sourcing_requests set work_state=rv.previous_state,revision=revision+1,updated_at=now() where id=r.id;end if;
 select * into strict r from public.konsoliss_sourcing_requests where id=p_request;
 insert into public.konsoliss_sourcing_messages(request_id,sender_id,sender_kind,operation_key,body) values(r.id,uid,'staff',gen_random_uuid(),trim(p_reason));
 insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,uid,'refund_review_resolved',r.revision);
 return to_jsonb(r);
end $$;
create function public.konsoliss_sourcing_resolve_refund(p_request uuid,p_revision integer,p_review uuid,p_cents bigint,p_reason text) returns jsonb language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.resolve_refund(p_request,p_revision,p_review,p_cents,p_reason)$$;

-- A supplier price/availability change withdraws stale offers and blocks purchase immediately.
create function konsoliss_sourcing_private.hold_supplier(p_request uuid,p_revision integer,p_note text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.konsoliss_sourcing_requests%rowtype; p public.konsoliss_sourcing_payments%rowtype; ch public.konsoliss_sourcing_changes%rowtype; uid uuid:=(select auth.uid());
begin
 if not konsoliss_sourcing_private.is_staff() then raise exception 'FORBIDDEN' using errcode='42501';end if;
 select * into r from public.konsoliss_sourcing_requests where id=p_request for update;
 if not found or r.revision is distinct from p_revision or r.work_state not in ('not_started','purchasing','supplier_change','researching') or r.status not in ('quoted','quote_selected') or (r.kind<>'buy' and r.items->0->>'service_code' is distinct from 'sample') or r.supplier_order_reference is not null or length(trim(coalesce(p_note,''))) not between 10 and 2000 then raise exception 'HOLD_NOT_AVAILABLE' using errcode='55000';end if;
 update public.konsoliss_sourcing_offers set withdrawn_at=now() where request_id=r.id and withdrawn_at is null;
 if r.status='quoted' then
  update public.konsoliss_sourcing_requests set status='in_review',revision=revision+1,updated_at=now() where id=r.id returning * into r;
 else
  select * into p from public.konsoliss_sourcing_payments where request_id=r.id for update;
  if not found or p.status not in ('awaiting_payment','paid') or coalesce(p.effective_offer_id,p.offer_id) is distinct from r.selected_offer_id then raise exception 'PAYMENT_UNAVAILABLE' using errcode='55000';end if;
  update public.konsoliss_sourcing_changes set status='superseded',decided_at=now() where request_id=r.id and status in ('awaiting_quote','awaiting_approval','approved_pending_payment');
  insert into public.konsoliss_sourcing_changes(request_id,prior_offer_id,reason,status,old_total_cents,staff_id)
   values(r.id,r.selected_offer_id,trim(p_note),'awaiting_quote',coalesce(p.effective_amount_cents,p.amount_cents),uid);
  update public.konsoliss_sourcing_requests set work_state='supplier_change',revision=revision+1,updated_at=now() where id=r.id returning * into r;
 end if;
 insert into public.konsoliss_sourcing_messages(request_id,sender_id,sender_kind,operation_key,body) values(r.id,uid,'staff',gen_random_uuid(),trim(p_note));
 insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,uid,'supplier_change_hold',r.revision);
 return to_jsonb(r);
end $$;
create function public.konsoliss_sourcing_hold_supplier(p_request uuid,p_revision integer,p_note text) returns jsonb language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.hold_supplier(p_request,p_revision,p_note)$$;

create function konsoliss_sourcing_private.apply_change(p_request uuid,p_change uuid) returns void language plpgsql security definer set search_path='' as $$
declare r public.konsoliss_sourcing_requests%rowtype; c public.konsoliss_sourcing_changes%rowtype; p public.konsoliss_sourcing_payments%rowtype; o public.konsoliss_sourcing_offers%rowtype; tx uuid; uid uuid:=(select auth.uid());
begin
 select * into strict r from public.konsoliss_sourcing_requests where id=p_request for update;
 select * into strict c from public.konsoliss_sourcing_changes where id=p_change and request_id=r.id for update;
 select * into strict p from public.konsoliss_sourcing_payments where request_id=r.id for update;
 select * into strict o from public.konsoliss_sourcing_offers where id=c.revised_offer_id and request_id=r.id;
 if uid is distinct from r.customer_id or r.work_state<>'supplier_change' or c.status not in ('awaiting_approval','approved_pending_payment') or p.status not in ('awaiting_payment','paid') or r.selected_offer_id is distinct from c.prior_offer_id or coalesce(p.effective_offer_id,p.offer_id) is distinct from c.prior_offer_id or coalesce(p.effective_amount_cents,p.amount_cents) is distinct from c.old_total_cents or o.withdrawn_at is not null or o.expires_at<=now() or o.total_usd_cents is distinct from c.new_total_cents then raise exception 'CHANGE_NOT_PAYABLE' using errcode='55000';end if;
 if p.status='paid' then
  if c.delta_cents<>0 then
   if c.status<>'approved_pending_payment' or not coalesce((select wallet_enabled from public.konsoliss_sourcing_pricing where id=true),false) then raise exception 'SOURCING_PAYMENTS_DISABLED' using errcode='55000';end if;
   tx=konsoliss_sourcing_private.wallet_delta(r.customer_id,r.id,-c.delta_cents,'quote_adjustment',jsonb_build_object('change_id',c.id,'prior_offer',c.prior_offer_id,'new_offer',c.revised_offer_id));
  end if;
  update public.konsoliss_sourcing_payments set effective_offer_id=o.id,effective_amount_cents=o.total_usd_cents where request_id=r.id;
 else
  update public.konsoliss_sourcing_payments set offer_id=o.id,amount_cents=o.total_usd_cents where request_id=r.id;
 end if;
 update public.konsoliss_sourcing_changes set status='approved',wallet_transaction_id=tx,decided_at=now() where id=c.id;
 update public.konsoliss_sourcing_requests set selected_offer_id=o.id,work_state=case when r.research_started_at is not null then 'researching' else 'not_started' end,revision=revision+1,updated_at=now() where id=r.id returning * into r;
 insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,uid,'supplier_change_approved',r.revision);
end $$;
revoke all on function konsoliss_sourcing_private.apply_change(uuid,uuid) from public,anon,authenticated;

create function konsoliss_sourcing_private.decide_change(p_request uuid,p_revision integer,p_change uuid,p_action text) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=(select auth.uid()); r public.konsoliss_sourcing_requests%rowtype; c public.konsoliss_sourcing_changes%rowtype; p public.konsoliss_sourcing_payments%rowtype; o public.konsoliss_sourcing_offers%rowtype;
begin
 select * into r from public.konsoliss_sourcing_requests where id=p_request and customer_id=uid for update;
 if not found then raise exception 'FORBIDDEN' using errcode='42501';end if;
 if r.revision is distinct from p_revision or r.work_state<>'supplier_change' then raise exception 'REQUEST_CHANGED' using errcode='40001';end if;
 select * into c from public.konsoliss_sourcing_changes where id=p_change and request_id=r.id for update;
 if not found or c.status not in ('awaiting_quote','awaiting_approval','approved_pending_payment') then raise exception 'CHANGE_UNAVAILABLE' using errcode='55000';end if;
 select * into strict p from public.konsoliss_sourcing_payments where request_id=r.id for update;
 if p.status not in ('awaiting_payment','paid') then raise exception 'PAYMENT_UNAVAILABLE' using errcode='55000';end if;
 if p_action='reject' then
  update public.konsoliss_sourcing_changes set status='rejected',decided_at=now() where id=c.id;
  if p.status='awaiting_payment' then
   update public.konsoliss_sourcing_payments set status='cancelled' where request_id=r.id;
   update public.konsoliss_sourcing_requests set status='cancelled',work_state='closed',revision=revision+1,updated_at=now() where id=r.id returning * into r;
  else
   -- Research after start or supplier commitment requires staff assessment, never hidden refund assumptions.
   insert into public.konsoliss_sourcing_refund_reviews(request_id,previous_state,reason,status) values(r.id,'supplier_change','Customer rejected supplier change; review amounts already spent.','pending');
   update public.konsoliss_sourcing_requests set work_state='refund_review',revision=revision+1,updated_at=now() where id=r.id returning * into r;
  end if;
  insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,uid,'supplier_change_rejected',r.revision);
 elsif p_action='approve' and c.status='awaiting_approval' then
  select * into o from public.konsoliss_sourcing_offers where id=c.revised_offer_id and request_id=r.id and expires_at>now() and withdrawn_at is null;
  if not found then raise exception 'QUOTE_EXPIRED' using errcode='55000';end if;
  if p.status='paid' and c.delta_cents<>0 then
   update public.konsoliss_sourcing_changes set status='approved_pending_payment',decided_at=now() where id=c.id;
   update public.konsoliss_sourcing_requests set revision=revision+1,updated_at=now() where id=r.id returning * into r;
   insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,uid,'supplier_change_pending_adjustment',r.revision);
  else perform konsoliss_sourcing_private.apply_change(r.id,c.id);end if;
 elsif p_action='settle' and c.status='approved_pending_payment' then
  perform konsoliss_sourcing_private.apply_change(r.id,c.id);
 else raise exception 'CHANGE_NOT_AVAILABLE' using errcode='55000';end if;
 select * into strict r from public.konsoliss_sourcing_requests where id=p_request;
 return to_jsonb(r);
end $$;
create function public.konsoliss_sourcing_decide_change(p_request uuid,p_revision integer,p_change uuid,p_action text) returns jsonb language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.decide_change(p_request,p_revision,p_change,p_action)$$;

-- Reuse the established quote validation for sample quotes and revisions; old immutable quotes are withdrawn, not deleted.
create or replace function konsoliss_sourcing_private.offer(p_request uuid,p_revision integer,p_title text,p_lines jsonb,p_domestic integer,p_fee integer,p_fx text,p_verification text,p_expiry timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=(select auth.uid()); r public.konsoliss_sourcing_requests%rowtype; o public.konsoliss_sourcing_offers%rowtype;
 line jsonb; idx integer; qty integer; cents integer; total bigint:=0; seen integer[]:='{}'; pricing public.konsoliss_sourcing_pricing%rowtype; normalized jsonb:='[]'; is_sample boolean; is_change boolean;
begin
 if not konsoliss_sourcing_private.is_staff() then raise exception 'Active Super Admin required' using errcode='42501';end if;
 select * into r from public.konsoliss_sourcing_requests where id=p_request for update;
 if not found then raise exception 'Request unavailable' using errcode='P0002';end if;
 is_sample=r.kind='smart' and r.items->0->>'service_code'='sample';
 is_change=r.status='quote_selected' and r.work_state='supplier_change' and exists(select 1 from public.konsoliss_sourcing_changes where request_id=r.id and status='awaiting_quote');
 if r.items->0 ? 'service_code' and not is_sample then raise exception 'Use service quotation' using errcode='22023';end if;
 if r.revision is distinct from p_revision or (not is_change and r.status not in ('submitted','in_review','needs_information','quoted')) then raise exception 'Refresh current request' using errcode='40001';end if;
 if length(trim(coalesce(p_title,''))) not between 1 and 160 or jsonb_typeof(p_lines) is distinct from 'array'
 or jsonb_array_length(p_lines)<>jsonb_array_length(r.items)
 or p_domestic is null or p_domestic not between 0 and 100000000 or p_fee is null or p_fee not between 0 and 100000000 or (is_sample and p_fee<=0)
 or length(trim(coalesce(p_fx,''))) not between 5 and 500 or length(trim(coalesce(p_verification,''))) not between 10 and 2000
 or p_expiry is null or p_expiry<=now() or p_expiry>now()+interval '30 days' then raise exception 'Complete verified quotation required' using errcode='22023';end if;
 if (select count(*) from public.konsoliss_sourcing_offers where request_id=r.id)>=20 then raise exception 'Offer limit reached' using errcode='54000';end if;
 for line in select value from jsonb_array_elements(p_lines) loop
  if jsonb_typeof(line) is distinct from 'object' or exists(select 1 from jsonb_object_keys(line) k where k not in ('index','title','supplier_url','sku','quantity','source_price','usd_cents'))
  or coalesce(line->>'index','') !~ '^[0-9]{1,2}$' or coalesce(line->>'quantity','') !~ '^[0-9]{1,5}$'
  or coalesce(line->>'usd_cents','') !~ '^[0-9]{1,9}$'
  or length(trim(coalesce(line->>'title',''))) not between 1 and 160
  or length(trim(coalesce(line->>'supplier_url',''))) not between 1 and 2000
  or (line->>'supplier_url') !~ '^https://[^[:space:]]+$'
  or length(trim(coalesce(line->>'sku',''))) not between 1 and 500
  or length(trim(coalesce(line->>'source_price',''))) not between 1 and 160
  then raise exception 'Exact source, variant, quantity and reviewed total required' using errcode='22023';end if;
  idx=(line->>'index')::integer;qty=(line->>'quantity')::integer;cents=(line->>'usd_cents')::integer;
  if idx<0 or idx>=jsonb_array_length(r.items) or idx=any(seen) or qty not between 1 and 10000 or ((not is_sample or r.items->idx->>'quantity' is not null) and qty is distinct from (r.items->idx->>'quantity')::integer) or cents<=0 then raise exception 'Quote must cover each requested quantity exactly once' using errcode='22023';end if;
  seen=array_append(seen,idx);total=total+cents;
  normalized=normalized||jsonb_build_array(jsonb_build_object('index',idx,'title',trim(line->>'title'),'supplier_url',trim(line->>'supplier_url'),'sku',trim(line->>'sku'),'quantity',qty,'source_price',trim(line->>'source_price'),'usd_cents',cents));
 end loop;
 if total not between 1 and 1000000000 then raise exception 'Invalid quotation total' using errcode='22023';end if;
 select * into strict pricing from public.konsoliss_sourcing_pricing where id=true;
 if r.kind='buy' then p_fee:=greatest(pricing.minimum_cents,round(total::numeric*pricing.commission_bps/10000)::integer); end if;
 insert into public.konsoliss_sourcing_offers(request_id,staff_id,title,lines,items_usd_cents,domestic_usd_cents,service_usd_cents,fx_note,verification_note,expires_at,pricing_revision,offer_kind)
 values(r.id,uid,trim(p_title),normalized,total::integer,p_domestic,p_fee,trim(p_fx),trim(p_verification),p_expiry,pricing.revision,case when is_sample then 'sample' else 'merchandise' end) returning * into o;
 if is_change then
  update public.konsoliss_sourcing_changes set revised_offer_id=o.id,new_total_cents=o.total_usd_cents,status='awaiting_approval' where request_id=r.id and status='awaiting_quote';
 end if;
 update public.konsoliss_sourcing_requests set status=case when is_change then status else 'quoted' end,revision=revision+1,updated_at=now() where id=r.id returning * into r;
 insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,uid,'offer_created',r.revision);
 return to_jsonb(o);
end $$;
create or replace function konsoliss_sourcing_private.transition(p_request uuid,p_revision integer,p_action text,p_offer uuid,p_note text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=(select auth.uid()); r public.konsoliss_sourcing_requests%rowtype; staff boolean:=konsoliss_sourcing_private.is_staff(); next_status text;
begin
 select * into r from public.konsoliss_sourcing_requests where id=p_request and (customer_id=uid or staff) for update;
 if not found then raise exception 'Request unavailable' using errcode='42501';end if;
 if r.revision is distinct from p_revision then raise exception 'Refresh current request' using errcode='40001';end if;
 if p_action='select_offer' and r.customer_id=uid and r.status='quoted' and exists(select 1 from public.konsoliss_sourcing_offers where id=p_offer and request_id=r.id and expires_at>now() and withdrawn_at is null) then next_status='quote_selected';
 elsif p_action='cancel' and r.customer_id=uid and not exists(select 1 from public.konsoliss_sourcing_payments where request_id=r.id and status='paid') and r.status in ('submitted','in_review','needs_information','quoted','quote_selected') then next_status='cancelled';
 elsif staff and r.status in ('submitted','in_review','needs_information','quoted') and p_action in ('review','need_info','decline') and length(trim(coalesce(p_note,''))) between 10 and 2000 then
  next_status=case p_action when 'review' then 'in_review' when 'need_info' then 'needs_information' else 'declined' end;
  insert into public.konsoliss_sourcing_messages(request_id,sender_id,sender_kind,operation_key,body) values(r.id,uid,'staff',gen_random_uuid(),trim(p_note));
 else raise exception 'Action not available' using errcode='55000';end if;
 update public.konsoliss_sourcing_requests set status=next_status,work_state=case when next_status='cancelled' then 'closed' else work_state end,revision=revision+1,updated_at=now(),selected_offer_id=case when next_status='quote_selected' then p_offer else selected_offer_id end where id=r.id returning * into r;
 if p_action='select_offer' then
  insert into public.konsoliss_sourcing_payments(request_id,offer_id,customer_id,amount_cents,status)
  select r.id,o.id,uid,o.total_usd_cents,'awaiting_payment' from public.konsoliss_sourcing_offers o where o.id=p_offer;
 elsif p_action='cancel' then
  update public.konsoliss_sourcing_payments set status='cancelled' where request_id=r.id and status='awaiting_payment';
  update public.konsoliss_sourcing_changes set status='superseded',decided_at=now() where request_id=r.id and status in ('awaiting_quote','awaiting_approval','approved_pending_payment');
 end if;
 insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,uid,p_action,r.revision);
 return to_jsonb(r);
end $$;
create or replace function konsoliss_sourcing_private.pay_wallet(p_request uuid,p_offer uuid,p_amount bigint) returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=(select auth.uid()); r public.konsoliss_sourcing_requests%rowtype; p public.konsoliss_sourcing_payments%rowtype; o public.konsoliss_sourcing_offers%rowtype; tx uuid;
begin
 if uid is null then raise exception 'SIGN_IN_REQUIRED' using errcode='42501';end if;
 select * into r from public.konsoliss_sourcing_requests where id=p_request and customer_id=uid for update;
 if not found then raise exception 'FORBIDDEN' using errcode='42501';end if;
 select * into p from public.konsoliss_sourcing_payments where request_id=r.id for update;
 if not found or p.offer_id is distinct from p_offer or p.amount_cents is distinct from p_amount or p.amount_cents<=0 then raise exception 'QUOTE_CHANGED' using errcode='40001';end if;
 if p.status='paid' then return p.wallet_transaction_id;end if;
 if not coalesce((select wallet_enabled from public.konsoliss_sourcing_pricing where id=true),false) then raise exception 'SOURCING_PAYMENTS_DISABLED' using errcode='55000';end if;
 select * into o from public.konsoliss_sourcing_offers where id=p.offer_id and request_id=r.id;
 if r.status<>'quote_selected' or r.selected_offer_id is distinct from o.id or p.status<>'awaiting_payment' or r.work_state<>'not_started' or o.withdrawn_at is not null or o.expires_at<=now() or o.total_usd_cents is distinct from p.amount_cents or (r.kind='buy' and (o.offer_kind<>'merchandise' or o.pricing_revision is null)) or (r.kind='smart' and ((r.items->0->>'service_code'='sample' and o.offer_kind<>'sample') or (r.items->0->>'service_code' is distinct from 'sample' and o.offer_kind<>'service'))) or (r.kind='buy' and not konsoliss_sourcing_private.fulfillment_ready(r.id)) then raise exception 'QUOTE_NOT_PAYABLE' using errcode='55000';end if;
 perform private.lock_wallet_account_access(uid);
 if private.wallet_account_access(uid)<>'active' then raise exception 'WALLET_NOT_ACTIVE' using errcode='42501';end if;
 update public.wallets set balance=balance-p.amount_cents::numeric/100,updated_at=now() where user_id=uid and balance::text not in ('NaN','Infinity','-Infinity') and balance>=p.amount_cents::numeric/100;
 if not found then raise exception 'INSUFFICIENT_WALLET_BALANCE' using errcode='55000';end if;
 insert into public.wallet_transactions(user_id,amount,wallet_amount,wallet_currency,status,description,feature_name,activity_type,direction,reference_id,metadata)
 values(uid,p.amount_cents::numeric/100,p.amount_cents::numeric/100,'USD','completed','Konsoliss sourcing payment','Konsoliss','konsoliss_sourcing_payment','debit',r.id::text,jsonb_build_object('offer_id',o.id,'offer_kind',o.offer_kind)) returning id into tx;
 update public.konsoliss_sourcing_payments set status='paid',wallet_transaction_id=tx,paid_at=now() where request_id=r.id;
 insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,uid,'wallet_paid',r.revision);
 return tx;
end $$;
create or replace function konsoliss_sourcing_private.service_offer(p_request uuid,p_revision integer,p_title text,p_fee integer,p_scope text,p_expiry timestamptz) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=(select auth.uid()); r public.konsoliss_sourcing_requests%rowtype; o public.konsoliss_sourcing_offers%rowtype;
begin
 if not konsoliss_sourcing_private.is_staff() then raise exception 'FORBIDDEN' using errcode='42501';end if;
 select * into r from public.konsoliss_sourcing_requests where id=p_request for update;
 if not found or r.kind<>'smart' or not (r.items->0 ? 'service_code') or r.items->0->>'service_code'='sample' or r.revision is distinct from p_revision or r.status not in ('submitted','in_review','needs_information','quoted') then raise exception 'REQUEST_CHANGED' using errcode='40001';end if;
 if length(trim(coalesce(p_title,''))) not between 1 and 160 or p_fee is null or p_fee not between 1 and 100000000 or length(trim(coalesce(p_scope,''))) not between 10 and 2000 or p_expiry is null or p_expiry<=now() or p_expiry>now()+interval '30 days' then raise exception 'INVALID_SERVICE_QUOTE' using errcode='22023';end if;
 if (select count(*) from public.konsoliss_sourcing_offers where request_id=r.id)>=20 then raise exception 'OFFER_LIMIT' using errcode='54000';end if;
 insert into public.konsoliss_sourcing_offers(request_id,staff_id,title,lines,items_usd_cents,domestic_usd_cents,service_usd_cents,fx_note,verification_note,expires_at,offer_kind)
 values(r.id,uid,trim(p_title),'[]',0,0,p_fee,'',trim(p_scope),p_expiry,'service') returning * into o;
 update public.konsoliss_sourcing_requests set status='quoted',revision=revision+1,updated_at=now() where id=r.id returning * into r;
 insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,uid,'service_offer_created',r.revision);
 return to_jsonb(o);
end $$;
create function konsoliss_sourcing_private.piece_options(p_request uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r public.konsoliss_sourcing_requests%rowtype;
begin
 if not konsoliss_sourcing_private.is_staff() then raise exception 'FORBIDDEN' using errcode='42501';end if;
 select * into r from public.konsoliss_sourcing_requests where id=p_request;
 if not found or r.kind<>'buy' or r.delivery_mode<>'konsoliss' then raise exception 'REQUEST_UNAVAILABLE' using errcode='22023';end if;
 return coalesce((select jsonb_agg(to_jsonb(z)) from (select c.id,c.piece_reference,c.received_at,k.tracking_number from public.konsoliss_consignment_pieces c join public.konsoliss_booking_orders b on b.id=c.order_id join public.konsoliss_booking_quotes q on q.id=b.quote_id join public.konsoliss_piece_carrier_records k on k.piece_id=c.id where c.customer_id=r.customer_id and c.parent_piece_id is null and not c.cbm_reserved_only and c.warehouse_returned_at is null and b.customer_id=r.customer_id and b.status in ('reserved','fulfilling','ready','completed') and q.route_code=r.fulfillment_route and k.customer_id=r.customer_id and k.warehouse_id=r.fulfillment_warehouse_id and k.destination_verified_at is not null and k.ownership_verified_at is not null and k.status='carrier_accepted' and not exists(select 1 from public.konsoliss_sourcing_parcel_links where piece_id=c.id) order by c.created_at desc limit 100) z),'[]'::jsonb);
end $$;
create function public.konsoliss_sourcing_piece_options(p_request uuid) returns jsonb language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.piece_options(p_request)$$;
revoke all on function konsoliss_sourcing_private.fulfillment_ready(uuid) from public,anon,authenticated;
-- Expose only the checked invoker wrappers and their narrow private implementations.
do $$declare entry text; nm text; sig text;begin
 foreach entry in array array[
 'submit_v2(uuid,text,jsonb,text,text,text,jsonb)','fulfillment_options()','set_fulfillment(uuid,integer,text,uuid,text)',
 'work(uuid,integer,text,text,text,integer)','link_piece(uuid,integer,uuid,text)','piece_options(uuid)',
 'finding(uuid,integer,text,text,text)','endorse_finding(uuid,integer,uuid,text,text)',
 'request_refund(uuid,integer,text)','resolve_refund(uuid,integer,uuid,bigint,text)','hold_supplier(uuid,integer,text)','decide_change(uuid,integer,uuid,text)'
 ] loop
  nm=split_part(entry,'(',1);sig=substring(entry from position('(' in entry));
  execute 'revoke all on function konsoliss_sourcing_private.'||entry||' from public,anon,authenticated';
  execute 'grant execute on function konsoliss_sourcing_private.'||entry||' to authenticated';
  execute 'revoke all on function public.konsoliss_sourcing_'||nm||sig||' from public,anon,authenticated';
  execute 'grant execute on function public.konsoliss_sourcing_'||nm||sig||' to authenticated';
 end loop;
end $$;
-- Conservative extraction reservation. These are proposed cost ceilings, not active authorization.
create table public.konsoliss_sourcing_lookup_policy(
 id boolean primary key default true check(id), revision integer not null default 1,
 free_daily integer not null check(free_daily between 0 and 20), daily_budget_microusd bigint not null check(daily_budget_microusd between 0 and 100000000),
 monthly_budget_microusd bigint not null check(monthly_budget_microusd between 0 and 1000000000),
 per_run_microusd integer not null check(per_run_microusd between 1000 and 50000),cache_hours integer not null check(cache_hours between 1 and 24),
 extra_lookup_fee_cents integer not null default 0 check(extra_lookup_fee_cents between 0 and 10000),updated_at timestamptz not null default now()
);
insert into public.konsoliss_sourcing_lookup_policy(id,free_daily,daily_budget_microusd,monthly_budget_microusd,per_run_microusd,cache_hours) values(true,3,1000000,15000000,50000,6);
alter table public.konsoliss_sourcing_lookup_policy enable row level security;
revoke all on public.konsoliss_sourcing_lookup_policy from public,anon,authenticated;
grant select on public.konsoliss_sourcing_lookup_policy to authenticated;
create policy sourcing_lookup_policy_staff on public.konsoliss_sourcing_lookup_policy for select to authenticated using((select konsoliss_sourcing_private.is_staff()));
create table private.konsoliss_sourcing_lookup_policy_audit(id bigint generated always as identity primary key,actor uuid not null,reason text not null,before_state jsonb not null,after_state jsonb not null,created_at timestamptz not null default now());
create table private.konsoliss_sourcing_lookup_jobs(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users(id),platform text not null check(platform in ('taobao','1688')),
 source_product_id text not null check(source_product_id~'^[0-9]{1,32}$'),status text not null check(status in ('reserved','running','succeeded','failed','uncertain')),
 cap_microusd integer not null check(cap_microusd between 1000 and 50000),actual_microusd bigint check(actual_microusd>=0),
 policy_revision integer not null,provider_run_id text unique,provider_build_id text,lease_until timestamptz,created_at timestamptz not null default now(),
 completed_at timestamptz, outcome text
);
create index sourcing_lookup_owner_time on private.konsoliss_sourcing_lookup_jobs(owner_id,created_at desc);
create index sourcing_lookup_source_time on private.konsoliss_sourcing_lookup_jobs(platform,source_product_id,created_at desc);
create index sourcing_lookup_time on private.konsoliss_sourcing_lookup_jobs(created_at);
create unique index sourcing_one_inflight_lookup on private.konsoliss_sourcing_lookup_jobs(platform,source_product_id) where status in ('reserved','running');
create table private.konsoliss_sourcing_lookup_cache(
 platform text not null,source_product_id text not null,snapshot jsonb not null,job_id uuid not null references private.konsoliss_sourcing_lookup_jobs(id),retrieved_at timestamptz not null,expires_at timestamptz not null,primary key(platform,source_product_id)
);
alter table private.konsoliss_sourcing_lookup_jobs enable row level security;
alter table private.konsoliss_sourcing_lookup_cache enable row level security;
alter table private.konsoliss_sourcing_lookup_policy_audit enable row level security;
revoke all on private.konsoliss_sourcing_lookup_jobs,private.konsoliss_sourcing_lookup_cache,private.konsoliss_sourcing_lookup_policy_audit from public,anon,authenticated;
create function konsoliss_sourcing_private.lookup_policy(p_revision integer,p_free integer,p_day bigint,p_month bigint,p_run integer,p_cache integer,p_extra integer,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.konsoliss_sourcing_lookup_policy%rowtype;b public.konsoliss_sourcing_lookup_policy%rowtype;
begin
 if not konsoliss_sourcing_private.is_staff() then raise exception 'FORBIDDEN' using errcode='42501';end if;
 if length(trim(coalesce(p_reason,''))) not between 10 and 500 or p_free is null or p_free not between 0 and 20 or p_day is null or p_day not between 0 and 100000000 or p_month is null or p_month not between 0 and 1000000000 or p_run is null or p_run not between 1000 and 50000 or p_cache is null or p_cache not between 1 and 24 or p_extra is null or p_extra not between 0 and 10000 then raise exception 'INVALID_POLICY' using errcode='22023';end if;
 select * into strict a from public.konsoliss_sourcing_lookup_policy where id=true for update;
 if a.revision is distinct from p_revision then raise exception 'POLICY_CHANGED' using errcode='40001';end if;
 update public.konsoliss_sourcing_lookup_policy set free_daily=p_free,daily_budget_microusd=p_day,monthly_budget_microusd=p_month,per_run_microusd=p_run,cache_hours=p_cache,extra_lookup_fee_cents=p_extra,revision=revision+1,updated_at=now() where id=true returning * into b;
 insert into private.konsoliss_sourcing_lookup_policy_audit(actor,reason,before_state,after_state) values(auth.uid(),trim(p_reason),to_jsonb(a),to_jsonb(b));
 return to_jsonb(b);
end $$;
create function public.konsoliss_sourcing_lookup_policy(p_revision integer,p_free integer,p_day bigint,p_month bigint,p_run integer,p_cache integer,p_extra integer,p_reason text) returns jsonb language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.lookup_policy(p_revision,p_free,p_day,p_month,p_run,p_cache,p_extra,p_reason)$$;
revoke all on function konsoliss_sourcing_private.lookup_policy(integer,integer,bigint,bigint,integer,integer,integer,text) from public,anon,authenticated;
grant execute on function konsoliss_sourcing_private.lookup_policy(integer,integer,bigint,bigint,integer,integer,integer,text) to authenticated;
revoke all on function public.konsoliss_sourcing_lookup_policy(integer,integer,bigint,bigint,integer,integer,integer,text) from public,anon,authenticated;
grant execute on function public.konsoliss_sourcing_lookup_policy(integer,integer,bigint,bigint,integer,integer,integer,text) to authenticated;

-- Caller identity is provided ONLY by the trusted edge service after Auth verification. Per-source and budget reservation are atomic.
create function konsoliss_sourcing_private.lookup_claim(p_user uuid,p_platform text,p_source text) returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg public.konsoliss_sourcing_lookup_policy%rowtype;j private.konsoliss_sourcing_lookup_jobs%rowtype;cached private.konsoliss_sourcing_lookup_cache%rowtype; daily bigint; monthly bigint; user_count integer;
begin
 if p_user is null or p_platform is null or p_platform not in ('taobao','1688') or p_source is null or p_source!~'^[0-9]{1,32}$' or not exists(select 1 from auth.users where id=p_user) then raise exception 'INVALID_LOOKUP' using errcode='22023';end if;
 -- Configuration row is a small global mutex so parallel customers cannot overspend.
 select * into strict cfg from public.konsoliss_sourcing_lookup_policy where id=true for update;
 select * into cached from private.konsoliss_sourcing_lookup_cache where platform=p_platform and source_product_id=p_source and expires_at>now() and retrieved_at>now()-make_interval(hours=>cfg.cache_hours);
 if found then return jsonb_build_object('action','cached','snapshot',cached.snapshot,'retrieved_at',cached.retrieved_at);end if;
 if not coalesce((select extraction_enabled from public.konsoliss_sourcing_pricing where id=true),false) then return jsonb_build_object('action','manual','reason','disabled');end if;
 select * into j from private.konsoliss_sourcing_lookup_jobs where platform=p_platform and source_product_id=p_source and status in ('reserved','running') order by created_at desc limit 1 for update;
 if found then
  if j.status='reserved' and j.created_at<now()-interval '3 minutes' then
   update private.konsoliss_sourcing_lookup_jobs set status='uncertain',outcome='dispatch_uncertain',completed_at=now() where id=j.id;
   return jsonb_build_object('action','manual','reason','uncertain');
  elsif j.status='running' and j.created_at<now()-interval '10 minutes' then
   update private.konsoliss_sourcing_lookup_jobs set status='uncertain',outcome='poll_timeout',completed_at=now() where id=j.id;
   return jsonb_build_object('action','manual','reason','uncertain');
  elsif j.status='running' and coalesce(j.lease_until,'-infinity'::timestamptz)<now() then
   update private.konsoliss_sourcing_lookup_jobs set lease_until=now()+interval '30 seconds' where id=j.id;
   return jsonb_build_object('action','poll','job',j.id,'run',j.provider_run_id,'build',j.provider_build_id,'cap',j.cap_microusd);
  else return jsonb_build_object('action','pending');end if;
 end if;
 -- A failed/uncertain source cannot trigger repeated paid requests during the cache window.
 if exists(select 1 from private.konsoliss_sourcing_lookup_jobs where platform=p_platform and source_product_id=p_source and status in ('failed','uncertain') and created_at>now()-make_interval(hours=>cfg.cache_hours)) then return jsonb_build_object('action','manual','reason','recent_failure');end if;
 select count(*) into user_count from private.konsoliss_sourcing_lookup_jobs where owner_id=p_user and created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
 if user_count>=cfg.free_daily then return jsonb_build_object('action','manual','reason','user_limit','extra_fee_cents',cfg.extra_lookup_fee_cents);end if;
 select coalesce(sum(greatest(cap_microusd,coalesce(actual_microusd,0))),0) into daily from private.konsoliss_sourcing_lookup_jobs where created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
 select coalesce(sum(greatest(cap_microusd,coalesce(actual_microusd,0))),0) into monthly from private.konsoliss_sourcing_lookup_jobs where created_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC';
 -- No refund of unused reservation to the budget: ambiguous provider costs cannot be spent again.
 if daily+cfg.per_run_microusd>cfg.daily_budget_microusd or monthly+cfg.per_run_microusd>cfg.monthly_budget_microusd then return jsonb_build_object('action','manual','reason','budget_limit');end if;
 insert into private.konsoliss_sourcing_lookup_jobs(owner_id,platform,source_product_id,status,cap_microusd,policy_revision)
 values(p_user,p_platform,p_source,'reserved',cfg.per_run_microusd,cfg.revision) returning * into j;
 return jsonb_build_object('action','dispatch','job',j.id,'cap',j.cap_microusd);
end $$;
create function public.konsoliss_sourcing_lookup_claim(p_user uuid,p_platform text,p_source text) returns jsonb language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.lookup_claim(p_user,p_platform,p_source)$$;
create function konsoliss_sourcing_private.lookup_record(p_job uuid,p_run text,p_build text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_run is null or p_build is null or p_run!~'^[A-Za-z0-9]{8,64}$' or p_build!~'^[A-Za-z0-9]{8,64}$' then raise exception 'INVALID_RUN' using errcode='22023';end if;
 update private.konsoliss_sourcing_lookup_jobs set status='running',provider_run_id=p_run,provider_build_id=p_build,lease_until=now()+interval '5 seconds' where id=p_job and status='reserved' and provider_run_id is null;
 return found;
end $$;
create function public.konsoliss_sourcing_lookup_record(p_job uuid,p_run text,p_build text) returns boolean language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.lookup_record(p_job,p_run,p_build)$$;
create function konsoliss_sourcing_private.lookup_finish(p_job uuid,p_run text,p_status text,p_actual bigint,p_snapshot jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare j private.konsoliss_sourcing_lookup_jobs%rowtype;cfg public.konsoliss_sourcing_lookup_policy%rowtype;
begin
 select * into j from private.konsoliss_sourcing_lookup_jobs where id=p_job for update;
 if not found or j.status not in ('reserved','running') or j.provider_run_id is distinct from p_run or p_status is null or p_status not in ('succeeded','failed','uncertain') then return false;end if;
 if p_actual is not null and p_actual>j.cap_microusd then p_status='uncertain';end if;
 if p_status='succeeded' then
  if j.status<>'running' or p_actual is null or p_actual<0 or p_actual>j.cap_microusd or jsonb_typeof(p_snapshot) is distinct from 'object' or p_snapshot->>'platform' is distinct from j.platform or p_snapshot->>'source_product_id' is distinct from j.source_product_id or octet_length(p_snapshot::text)>1900000 then raise exception 'INVALID_SNAPSHOT' using errcode='22023';end if;
  select * into strict cfg from public.konsoliss_sourcing_lookup_policy where id=true;
  insert into private.konsoliss_sourcing_lookup_cache(platform,source_product_id,snapshot,job_id,retrieved_at,expires_at) values(j.platform,j.source_product_id,p_snapshot,j.id,now(),now()+make_interval(hours=>cfg.cache_hours))
  on conflict(platform,source_product_id) do update set snapshot=excluded.snapshot,job_id=excluded.job_id,retrieved_at=excluded.retrieved_at,expires_at=excluded.expires_at;
 end if;
 if p_actual is not null and p_actual>j.cap_microusd then
  -- An over-cap run means provider protection changed. Stop new dispatches until operator review.
  update public.konsoliss_sourcing_pricing set extraction_enabled=false where id=true;
  p_status='uncertain';
 end if;
 update private.konsoliss_sourcing_lookup_jobs set status=p_status,actual_microusd=p_actual,completed_at=now(),outcome=p_status where id=j.id;
 return true;
end $$;
create function public.konsoliss_sourcing_lookup_finish(p_job uuid,p_run text,p_status text,p_actual bigint,p_snapshot jsonb) returns boolean language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.lookup_finish(p_job,p_run,p_status,p_actual,p_snapshot)$$;
-- Use request-by-request rechecks before the irreversible spend, not a client-supplied provider ID.
create function konsoliss_sourcing_private.lookup_can_dispatch(p_job uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from private.konsoliss_sourcing_lookup_jobs j join public.konsoliss_sourcing_pricing p on p.id=true join public.konsoliss_sourcing_lookup_policy c on c.id=true where j.id=p_job and j.status='reserved' and j.created_at>now()-interval '30 seconds' and p.extraction_enabled and c.revision=j.policy_revision)
$$;
create function public.konsoliss_sourcing_lookup_can_dispatch(p_job uuid) returns boolean language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.lookup_can_dispatch(p_job)$$;
grant usage on schema konsoliss_sourcing_private to service_role;
do $$declare entry text; nm text; sig text;begin
 foreach entry in array array['lookup_claim(uuid,text,text)','lookup_record(uuid,text,text)','lookup_finish(uuid,text,text,bigint,jsonb)','lookup_can_dispatch(uuid)'] loop
  nm=split_part(entry,'(',1);sig=substring(entry from position('(' in entry));
  execute 'revoke all on function konsoliss_sourcing_private.'||entry||' from public,anon,authenticated';
  execute 'grant execute on function konsoliss_sourcing_private.'||entry||' to service_role';
  execute 'revoke all on function public.konsoliss_sourcing_'||nm||sig||' from public,anon,authenticated';
  execute 'grant execute on function public.konsoliss_sourcing_'||nm||sig||' to service_role';
 end loop;
end $$;
-- Add all Sourcing+ subpage CMS labels, preserving the existing CMS schema and artwork slots.
CREATE OR REPLACE FUNCTION public.konsoliss_validate_homepage_content()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare required_labels jsonb := '{"home.brand":"Konsoliss","home.load.heading":"My current load","home.available":"available","home.otherCargo":"Other cargo","home.yourSpace":"Your space","home.free":"Free","home.book.title":"Book Space","home.book.subtitle":"Reserve container capacity","home.load.title":"Load Items","home.load.subtitle":"Move warehouse goods","home.calc.title":"CBM Calculator","home.calc.subtitle":"Calculate your package volume","home.warehouse.title":"Warehouse","home.packages.title":"My Packages","home.packages.subtitle":"Incoming and received packages","home.shipments.title":"My Shipments","home.shipments.subtitle":"Track bookings and cargo progress","a11y.myPackages":"Open my packages","a11y.myShipments":"Open my shipments","home.consolidated.title":"Consolidated","home.sourcing.title":"Sourcing+","home.sourcing.subtitle":"Find products, compare prices, get them delivered","home.how.heading":"How consolidation works","home.how.1.title":"Book Space","home.how.1.body":"Reserve the CBM you need for your shipment.\nStarting from 0.02 CBM","home.how.2.title":"Inbound to warehouse","home.how.2.body":"Buy on WANTISS, \npaste a product link \nfor us to purchase,\nor ship external items \nto our warehouse.","home.how.3.title":"Items processing","home.how.3.body":"We verify incoming items \nand optimize packaging \nwhen needed","home.how.4.title":"Load items","home.how.4.body":"Allocate items \nto your reserved space","home.how.5.title":"Container departs","home.how.5.body":"Your orders are shipped \nand delivered to you \nor ready for pickup \nat a designated location","book.heading":"Book Space","calc.heading":"CBM calculator","calc.instructions":"Enter size in cm","calc.length":"Length","calc.width":"Width","calc.height":"Height","calc.quantity":"Quantity","nav.home":"Home","nav.warehouse":"Warehouse","nav.consolidated":"Konso","nav.sourcing":"Sourcing+","nav.hub":"Hub","common.back":"Back","common.close":"Close","common.cancel":"Cancel","common.retry":"Retry","common.send":"Send request","common.sending":"Sending…","status.loading":"Loading container…","status.unassigned":"No active load","status.unavailable":"Container unavailable","status.preparing":"Preparing your load","status.filling":"Filling","status.filled":"Filled","status.departed":"Departed","status.arrived":"Arrived","home.noAssignment":"No container assigned","home.filled":"{percent} filled","home.loadedInbound":"Loaded {loaded} · Inbound {inbound} CBM","home.loading":"Loading your container…","home.noAccountContainer":"No container assigned to your account","home.measurementsUnavailable":"Verified container measurements are not available yet","load.loaded":"Loaded","load.inbound":"Inbound","load.notAllocated":"Not allocated","load.breakdown":"My space breakdown","load.reserved":"Space purchased","load.sent":"Goods sent","load.physical":"Physically loaded in container","load.inboundDetail":"Inbound to container (not yet physically loaded)","load.allocated":"Loaded + inbound","load.warehouseTransit":"At warehouse or still in transit","load.notSent":"Purchased space not yet sent","load.notCommitted":"Space not yet loaded or inbound","load.explanation":"Loaded and inbound count toward your purchased space. Goods still at the warehouse or in transit do not count as loaded or inbound to the container.","warehouse.amount":"{volume} CBM sent, not yet allocated","warehouse.empty":"No goods sent yet","warehouse.unavailable":"Warehouse volume not yet recorded","container.detailsUnavailable":"Load details unavailable","container.choose":"Choose container","container.count":"{count} assigned container(s)","book.capacity":"Container capacity: {capacity} CBM. Live free space must be confirmed before booking.","book.unavailable":"Booking is unavailable until a verified quote, capacity reservation and payment service are configured. No reservation or payment has been made.","calc.estimate":"Estimated volume: {volume} CBM","calc.disclaimer":"Volume estimate only. Physical fit also depends on orientation, weight, stacking and handling. Pricing requires a verified quote.","calc.invalid":"Enter positive dimensions and a whole-number quantity.","menu.home":"Home","menu.messages":"Messages","menu.notifications":"Notifications","menu.wallet":"Wallet","menu.saved":"Saved","menu.orders":"My Orders","menu.activity":"Recent Activity","menu.help":"Help Center","menu.feedback":"Feedback","menu.business":"Business Space","menu.dark":"Dark Mode","menu.unreadUnavailable":"Unread counts unavailable · Retry","panel.warehouse":"Warehouse cargo","panel.load":"Cargo handling","panel.sourcing":"Sourcing request","panel.hub":"Konsoliss Hub","panel.orders":"Shipment history","panel.loadInfo":"Cargo handling is verified by warehouse staff. Review your recorded quantities or send the team a handling request.","panel.sourcingInfo":"Send the team your product links and requirements. A support ticket does not place an order or charge your account.","panel.ordersInfo":"Shipment-level history is not available here yet. Your assigned containers and verified cargo quantities are shown on the homepage.","support.heading":"Konsoliss support","support.feedback":"Konsoliss feedback","support.subject":"Subject","support.message":"Message","support.sent":"Request received: {ticket}","support.error":"Your request could not be confirmed. Your message is preserved. Please retry.","support.required":"Enter a subject and message.","support.contact":"Contact the team","support.info":"Include the relevant container number and cargo details. Never send passwords or payment credentials.","theme.error":"Your theme preference could not be saved. Please try again.","canvas.current":"My current loaded space","canvas.free":"{volume} CBM free","canvas.ceiling":"Ceiling {height} m","lifecycle.filling.title":"Container filling","lifecycle.filling.description":"Your container is currently accepting and loading cargo. You can follow its progress while space is available.","lifecycle.filled.title":"Container filled","lifecycle.filled.description":"Loading for this container is complete and no more cargo can be added. It is being prepared for departure.","lifecycle.departed.title":"Container departed","lifecycle.departed.description":"Your container has left its departure location and is on the way to its destination. You can follow its shipment progress here.","lifecycle.arrived.title":"Container arrived","lifecycle.arrived.description":"Your container has reached its destination. Individual packages may still need customs processing, delivery, or pickup.","a11y.back":"Back","a11y.chooseContainer":"Choose container","a11y.openContainers":"Open your assigned containers","a11y.loadDetails":"My current load details","a11y.progress":"Show other progress bar","a11y.progressHint":"Toggle between cargo loading and container allocation","a11y.consolidated":"Choose consolidated container","a11y.quickMenu":"Open Konsoliss quick menu","a11y.closeDetails":"Close current load details","a11y.closeBreakdown":"Close load breakdown","a11y.closeList":"Close container list","a11y.closeSelector":"Close container selector","a11y.selectContainer":"Select container {number}","a11y.explainContainer":"Explain status of {number}","a11y.dismissStatus":"Dismiss container status explanation","a11y.statusExplanation":"Container status explanation","a11y.closeStatus":"Close container status explanation","a11y.closeMenu":"Close Konsoliss menu","lifecycle.hint":"This notice closes automatically. Tap the container status anytime to read it again.","load.nothingSent":"Nothing sent","load.labelCreated":"Label created","load.warehouseInbound":"Inbound to warehouse • {volume} CBM","load.atWarehouse":"{volume} CBM at warehouse","load.inboundWarehousePart":"{volume} CBM inbound to warehouse","load.notSentVolume":"{volume} CBM not sent","load.allocatedNotLoaded":"{volume} CBM allocated • Not loaded","load.loadedVolume":"{volume} CBM loaded","load.inboundVolume":"{volume} CBM inbound","load.unassignedVolume":"{volume} CBM unassigned","load.remainingVolume":"{volume} CBM remaining","load.unusedVolume":"{volume} CBM unused","load.split":"Split into {count} containers","load.preparingShipment":"Preparing shipment","load.incident":"Incident under review","load.expired":"Reservation expired","load.awaitingCustoms":"Arrived • Awaiting customs clearance","load.illustration":"Illustration · not a real container","load.loading":"Loading…","load.unavailable":"Data unavailable","deadline.reminder":"Send goods and upload tracking","deadline.reached":"Deadline reached","deadline.days":"{days}d ","deadline.clock":"{hours}h {minutes}m {seconds}s left","deadline.clockDays":"{days}{hours}h {minutes}m {seconds}s left","container.notAssigned":"Not assigned yet","container.unassignedCaption":"Not assigned to a container yet: {volume} CBM","canvas.reservedHere":"{volume} CBM reserved here · not loaded yet","canvas.preview":"{label} {volume} CBM","a11y.unassigned":"Show unassigned purchased space","calc.front":"Front","calc.side":"Side","calc.top":"Top","calc.replay":"↻ Replay","calc.unpack":"Unpack view","calc.packed":"Packed view","calc.human":"♙ Human scale","calc.itemsShown":"items shown","calc.itemsPlaced":"items placed","calc.itemsFit":"items fit","calc.occupied":"occupied","calc.unoccupied":"unoccupied","calc.select":"Select products","calc.shipment":"In this shipment","calc.clear":"Clear","calc.addProducts":"+ Add products","calc.catalog":"Product catalog","calc.done":"Done","calc.search":"Search all products","calc.ownProduct":"Add your own product","calc.productName":"Product name","calc.upright":"Keep upright","calc.fragile":"Fragile · nothing on top","calc.addShipment":"Add to shipment","calc.customCapacity":"Custom capacity (CBM)","calc.apply":"Apply","calc.advanced":"Advanced packing options","calc.fill":"Fill my space with as many as fit","calc.protect":"Protective packing (estimated clearance)","calc.master":"Consolidate into master cartons when filling large spaces","calc.carton":"CBM calculator · your carton dimensions","calc.estimatedVolume":"Estimated volume","calc.showCartons":"Show these cartons in 3D","calc.containerShare":"Container share","calc.references":"Measurement references","calc.howFit":"How fit is calculated","calc.loading":"Loading 3D catalog…","calc.loadError":"Unable to load calculator.","calc.estimated":"estimated","calc.boxEstimated":"box estimated","calc.reference":"reference","calc.undo":"Undo","calc.max":"Max","calc.removeAll":"Remove all","calc.custom":"Custom","calc.auto":"Auto","calc.compact":"Compact","calc.flat":"Flat","calc.tall":"Tall","calc.percentOccupied":"{percent}% occupied","calc.placedOf":"{placed} of {total}","calc.shipmentOne":"{count} item","calc.shipmentMany":"{count} items","calc.fitLeft":"{fit} fit · {left} left out","calc.fitRequested":"{fit} fit ({requested} requested)","calc.allPlaced":"all {count} placed","calc.catalogOne":"{count} product · estimated unless referenced","calc.catalogMany":"{count} products · estimated unless referenced","calc.added":"{count} added","calc.clearToDemo":"Clear your shipment before viewing mixed products.","calc.findingFit":"Finding a fitting space…","calc.useCapacity":"Use {volume} CBM","calc.noFit":"No fitting space found","calc.cleared":"Shipment cleared.","calc.noMatching":"No matching products. Add your own dimensions below.","calc.adjustFit":"Some requested items are already unplaced. Adjust the shipment first.","calc.quantityLimit":"Quantity limit reached.","calc.invalidCapacity":"Choose a capacity from 0.02 to 68 CBM.","calc.invalidDimensions":"Enter valid external dimensions in cm.","calc.batteryNotice":"Items with lithium batteries need battery declarations and may need separate handling.","calc.restrictedNotice":"Perfume, batteries and other restricted cargo need approval; they may ship separately.","calc.vehicleNotice":"Vehicle and large cargo dimensions exclude freight crates. Special handling is required.","calc.masterNoFit":"Some products do not fit master cartons. Disable master cartons to model them individually.","calc.assetFallback":"Some detailed assets could not be decoded; representative geometric models remain available.","calc.masterFallback":"Master cartons cannot accommodate this shipment; individual packing shown.","calc.fillLimit":"Fill capped at 400 items; more may fit.","calc.padding":"Padding is included in occupied volume.","calc.clearance":"Unoccupied volume includes clearance and gaps.","calc.measurementNote":"Dimensions, weights and stacking limits are representative estimates unless a measurement source is listed. Check the actual external carton dimensions.","calc.fitNote":"Packing uses external envelopes, support and stacking rules. Auto tests different proportions without changing CBM. Gaps may not be usable; compression and nesting are not assumed.","calc.warehouseNote":"Final warehouse measurements, carrier acceptance and booking rules apply.","calc.preset_mini":"Mixed products","calc.preset_clothing":"Clothing","calc.preset_baby":"Baby care","calc.preset_personal":"Personal care","calc.preset_home":"Household","calc.preset_tech":"Tech & electronics","calc.preset_beauty":"Beauty & fashion","calc.preset_toys":"Toys & gifts","calc.preset_tools":"Tools & hardware","calc.preset_school":"School supplies","calc.preset_sport":"Sports","calc.preset_auto":"Vehicle & parts","calc.preset_power":"Solar & power","calc.preset_business":"Business merchandise","calc.preset_style":"Clothing & accessories","calc.preset_sports":"Sports & outdoors","calc.category_All":"All","calc.category_Technology":"Technology","calc.category_Toys":"Toys","calc.category_Beauty":"Beauty","calc.category_Tools":"Tools","calc.category_Fashion":"Fashion","calc.category_Home":"Home","calc.category_Other":"Other","calc.category_Baby":"Baby","calc.category_Personal_care":"Personal care","calc.category_Vehicles":"Vehicles","calc.category_Auto_parts":"Auto parts","calc.category_Power_batteries":"Power & batteries","calc.category_Sports":"Sports","calc.category_School_office":"School & office","calc.category_My_products":"My products","calc.category_My_carton":"My carton","calc.weight":"Est. {weight} kg","calc.shareInline":"{percent}% of 68 CBM","calc.shareDetails":"Selected volume is {percent}% of the 68 CBM operational container capacity.","calc.spaceSummary":"{volume} CBM = {litres} · {shape} shape · {dims}","calc.requested":"requested","calc.leftOut":"left out","calc.chosenShape":"chosen shape","calc.utilization":"utilization","calc.estimatedGoodsWeight":"estimated goods weight","calc.reviewFit":"Review fit","calc.placedStatus":"Placed","calc.capacity":"capacity","calc.masterSummary":"{cartons} master cartons (60 × 40 × 40 cm), {count} products each.","calc.unplacedOne":"{count} requested item not placed","calc.unplacedMany":"{count} requested items not placed","calc.noAdditionalFit":"No additional {product} fits in the tested arrangement.","calc.addedWithoutRemoving":"{count} added without removing your other products.","calc.removed":"{product} removed.","calc.quantityLimitCount":"Quantity limit: {count} requested items.","calc.updateFailed":"Could not update packing. Your selection is preserved.","calc.measurementSource":"Measurement source","calc.assetSource":"3D visual: {name} · {author} · {license} · adapted for scale","calc.humanSource":"Human reference","calc.humanReference":"1.70 m reference","calc.moreOptions":"More options for {product}","calc.fillRemaining":"Fill remaining space with {product}","calc.removeProduct":"Remove {product}","calc.removeOne":"Remove one {product}","calc.addOne":"Add one {product}","calc.quantityOf":"Quantity of {product}","calc.addProduct":"Add {product}","calc.ownProductName":"My product","calc.tipWeight":"{weight} kg est.","calc.noItemsOnTop":"no items on top","calc.batteryHandling":"battery handling","calc.visualCredits":"Photographic material maps: Poly Haven (CC0). Some package artwork is illustrative. Thumbnails use the same product or package visual as the packing scene. Visual source models are scaled to representative freight envelopes; model appearance does not verify freight dimensions.","sourcing.flow.lookupPending":"Checking the supplier. Tap refresh to check the same request.","sourcing.flow.lookupEstimate":"Supplier information is indicative. The agent will verify the chosen variant, quantity and actual price before quoting.","sourcing.flow.adjustment":"Adjustment","sourcing.flow.revisionConfirmed":"Your revised quotation is approved. No additional charge or refund has been processed.","sourcing.flow.adjustmentDisabled":"The adjustment is not processed yet. No additional funds have moved.","sourcing.flow.checkoutPayment":"Payment preference","sourcing.flow.checkoutConfirmation":"Confirmation","sourcing.flow.reviewStep":"Review","sourcing.flow.paymentStep":"Payment preference","sourcing.flow.confirmationStep":"Confirmation","sourcing.flow.walletPreference":"Wantiss Wallet","sourcing.flow.cardPreference":"Bank card","sourcing.flow.paymentPreference":"Preferred payment method","sourcing.flow.preferenceOnly":"Preference only · not enabled","sourcing.flow.confirmSelection":"Confirm selection","sourcing.flow.confirmationTitle":"Quotation confirmed","sourcing.flow.confirmationNotice":"Your quotation is selected. No funds have moved and no supplier order has been placed.","sourcing.flow.returnToRequest":"Return to request","sourcing.flow.checkoutUnavailable":"No valid unpaid quotation to confirm.","sourcing.flow.deliveryReview":"Delivery arrangement","sourcing.flow.externalChina":"Another warehouse in China","sourcing.flow.konsolissWarehouse":"Konsoliss warehouse","sourcing.flow.shippingSeparate":"International freight and other warehouse services are separate.","sourcing.flow.externalVerify":"The agent must verify this China warehouse address before purchasing.","sourcing.flow.warehouseReview":"The team will confirm an available warehouse and route before purchasing.","sourcing.flow.recipientName":"Recipient / warehouse name","sourcing.flow.recipientPhone":"China contact phone","sourcing.flow.province":"Province","sourcing.flow.city":"City","sourcing.flow.fullAddress":"Full warehouse address","sourcing.flow.warehouseCode":"Warehouse customer code (optional)","sourcing.flow.sampleNotice":"We can arrange a sample, inspect it, and share findings and a private viewing-only video. Sample, delivery and service fees will be quoted first.","sourcing.flow.sampleQuote":"Sample quotation","sourcing.flow.findings":"Inspection & findings","sourcing.flow.video":"Inspection video","sourcing.flow.watch":"Watch video","sourcing.flow.videoNotice":"Private viewing only. Saving and sharing are not provided.","sourcing.flow.noFindings":"No endorsed findings yet.","sourcing.flow.supplierChange":"Supplier change","sourcing.flow.oldQuote":"Previous quotation","sourcing.flow.newQuote":"Revised quotation","sourcing.flow.approveRevision":"Approve revised quotation","sourcing.flow.rejectRevision":"Reject revision","sourcing.flow.changeNotice":"No supplier purchase may continue until you approve the revision. Approval does not make a payment.","sourcing.flow.refund":"Request refund","sourcing.flow.refundReason":"Reason for refund","sourcing.flow.refundPolicy":"Smart Sourcing: full refund before research begins; after work starts, the agent reviews completed work and recoverable costs. Purchase refunds require review.","sourcing.flow.refundPending":"Refund under review","sourcing.flow.partialRefund":"Partially refunded","sourcing.flow.tracking":"Shipment progress","sourcing.flow.trackingReference":"Tracking reference","sourcing.flow.warehouseVerified":"Warehouse address verified","sourcing.flow.status.not_started":"Not started","sourcing.flow.status.researching":"Research in progress","sourcing.flow.status.sample_ordered":"Sample ordered","sourcing.flow.status.research_completed":"Research completed","sourcing.flow.status.purchasing":"Purchasing","sourcing.flow.status.supplier_change":"Awaiting supplier-change decision","sourcing.flow.status.supplier_ordered":"Supplier order placed","sourcing.flow.status.inbound":"Inbound to warehouse","sourcing.flow.status.warehouse_received":"Warehouse received","sourcing.flow.status.external_dispatched":"Sent to China warehouse","sourcing.flow.status.external_delivered":"Delivered to China warehouse","sourcing.flow.status.refund_review":"Refund under review","sourcing.flow.status.closed":"Closed","sourcing.flow.withdrawn":"Withdrawn","sourcing.flow.helpWith":"What do you need help with?","sourcing.flow.service.find_product":"Find a product","sourcing.flow.service.find_supplier":"Find a supplier","sourcing.flow.service.negotiate":"Negotiate price / MOQ","sourcing.flow.service.check_supplier":"Check a supplier","sourcing.flow.service.manufacturer":"Find a manufacturer","sourcing.flow.service.sample":"Request samples","sourcing.flow.service.private_label":"Custom manufacturing / private label","sourcing.flow.smartSubject":"Product or supplier","sourcing.flow.smartRequirements":"Describe your requirements","sourcing.flow.optionalQty":"Expected quantity (optional)","sourcing.flow.optionalReference":"Reference link (optional)","sourcing.flow.smartNotice":"Requests are free. Approve and pay the service quote before research starts.","sourcing.flow.smartRequired":"Enter the subject, requirements (at least 10 characters) and a valid quantity if provided.","sourcing.flow.pasteLink":"Paste product link","sourcing.flow.continue":"Continue","sourcing.flow.linkRequired":"Paste a product link or use manual purchase.","sourcing.flow.purchaseRequests":"My purchase requests","sourcing.flow.smartRequests":"My sourcing requests","sourcing.flow.needSourcing":"Need help finding a product? Smart sourcing","sourcing.flow.serviceQuote":"Service quotation","sourcing.flow.purchaseRequired":"Enter a product name, a valid quantity and a seller reference or photo.","sourcing.flow.awaitingPayment":"Awaiting payment","sourcing.flow.paid":"Paid","sourcing.flow.refunded":"Refunded","sourcing.flow.payWallet":"Pay with Wantiss Wallet","sourcing.flow.payConfirm":"Confirm wallet payment?","sourcing.flow.lookupManual":"The team will verify this product link before quoting.","sourcing.flow.payDisabled":"Payment is not available yet. No charge has been made.","sourcing.flow.assistant":"Shopping assistant","sourcing.flow.search":"Paste product link or keywords","sourcing.flow.searchAction":"Find product","sourcing.flow.platforms":"Marketplaces","sourcing.flow.all":"All","sourcing.flow.guide":"Shopping guide","sourcing.flow.share":"How to share a product","sourcing.flow.copyLink":"Copy the product link from its share menu, then paste it in Shopping assistant.","sourcing.flow.manual":"Manual purchase","sourcing.flow.custom":"Custom sourcing","sourcing.flow.photo":"Reference photo","sourcing.flow.addPhoto":"Add photo","sourcing.flow.removePhoto":"Remove photo","sourcing.flow.photoNotice":"Your photo is sent privately to the sourcing team for review.","sourcing.flow.requestInfo":"The team will verify the supplier, options and costs before sending a quotation.","sourcing.flow.lookupInfo":"Supplier lookup is handled by our team. Send a link or describe the item.","sourcing.flow.platformInfo":"Links from 1688, Taobao, Tmall or other sellers can be submitted for review.","sourcing.flow.cart":"Purchasing cart","sourcing.flow.requests":"My requests","sourcing.flow.title":"Product name","sourcing.flow.source":"Product link or seller details","sourcing.flow.spec":"Options / specifications","sourcing.flow.qty":"Quantity","sourcing.flow.budget":"Budget per unit (optional)","sourcing.flow.destination":"Destination","sourcing.flow.notes":"Additional instructions","sourcing.flow.add":"Add to request","sourcing.flow.addAnother":"Add another item","sourcing.flow.remove":"Remove","sourcing.flow.submit":"Submit request","sourcing.flow.pending":"Pending verification","sourcing.flow.none":"No requests yet","sourcing.flow.emptyCart":"No items in your request","sourcing.flow.results":"Supplier offers","sourcing.flow.compare":"Compare offers","sourcing.flow.product":"Product details","sourcing.flow.quote":"Purchase quotation","sourcing.flow.requestDetails":"Request details","sourcing.flow.messages":"Sourcing agent","sourcing.flow.message":"Your message","sourcing.flow.send":"Send","sourcing.flow.staff":"Agent","sourcing.flow.you":"You","sourcing.flow.noOffers":"Your team has not returned a verified quotation yet.","sourcing.flow.items":"Items","sourcing.flow.domestic":"Domestic delivery","sourcing.flow.service":"Service fee","sourcing.flow.total":"Quotation total","sourcing.flow.sourcePrice":"Supplier price","sourcing.flow.fx":"Exchange rate / basis","sourcing.flow.validUntil":"Valid until","sourcing.flow.select":"Select quotation","sourcing.flow.selected":"Quotation selected","sourcing.flow.selectionNotice":"Selecting a quote records your choice only. It does not pay, reserve stock or place an order.","sourcing.flow.cargo":"Cargo space","sourcing.flow.cargoNotice":"International freight is separate. Use Book Space to arrange your eligible cargo booking. Packed dimensions are confirmed later.","sourcing.flow.book":"Book Space","sourcing.flow.calculator":"CBM calculator","sourcing.flow.checkout":"Checkout","sourcing.flow.paymentUnavailable":"Purchasing payment is not available yet. No charge has been made.","sourcing.flow.policies":"Service fees & policies","sourcing.flow.feesInfo":"Item cost, domestic delivery and the sourcing fee are confirmed in your quotation. International freight and warehouse services follow Konsoliss booking and warehouse terms.","sourcing.flow.status.submitted":"Submitted","sourcing.flow.status.in_review":"Under review","sourcing.flow.status.needs_information":"More information needed","sourcing.flow.status.quoted":"Quotation available","sourcing.flow.status.quote_selected":"Quotation selected","sourcing.flow.status.declined":"Declined","sourcing.flow.status.cancelled":"Cancelled","sourcing.flow.cancel":"Cancel request","sourcing.flow.confirmCancel":"Cancel this request?","sourcing.flow.required":"Enter a product name and a whole quantity from 1 to 10,000.","sourcing.flow.error":"Unable to complete. Check your connection and retry.","sourcing.flow.refresh":"Refresh","sourcing.flow.loading":"Loading…","sourcing.flow.signin":"Sign in to send or view your requests.","sourcing.flow.guide1":"Find an item or send a reference photo.","sourcing.flow.guide2":"Specify the real options and quantities.","sourcing.flow.guide3":"Receive and compare verified supplier quotations.","sourcing.flow.guide4":"Select your quotation and arrange cargo space.","sourcing.flow.guide5":"Follow warehouse and shipment progress through Konsoliss when the goods are purchased.","sourcing.flow.expired":"Expired","sourcing.flow.preview":"Content preview only","sourcing.heading":"Sourcing+","sourcing.smart.title":"Smart sourcing","sourcing.smart.description":"We handle the searching so you get the best choice","sourcing.smart.benefit1":"Search top suppliers","sourcing.smart.benefit2":"Compare supplier prices and offers","sourcing.smart.benefit3":"Receive recommendations based on your preferences","sourcing.buy.title":"Buy for me","sourcing.buy.description":"Submit a product link and we’ll take care of the buying","sourcing.buy.benefit1":"Personalized shopping","sourcing.buy.benefit2":"Purchase assistance","sourcing.buy.benefit3":"Transparent quotations","sourcing.buy.benefit4":"Warehouse care"}'::jsonb; k text; v text; expected text[]; actual text[];
begin
 if new.content_key<>'konsoliss.content' then return new;end if;
 if new.locale is null or new.locale not in ('en','fr','ht','es','zh-Hans') or new.payload->>'v' is distinct from '2'
 or jsonb_typeof(new.payload->'labels') is distinct from 'object'
 or jsonb_typeof(new.payload->'reviewed') is distinct from 'array'
 or jsonb_typeof(new.payload->'images') is distinct from 'object'
 then raise exception 'Invalid Konsoliss homepage schema or locale' using errcode='22023';end if;
 if exists(select 1 from jsonb_object_keys(new.payload) as x(key) where key not in ('v','labels','reviewed','images'))
 or exists(select 1 from jsonb_object_keys(new.payload->'labels') as x(key) where not required_labels ? key)
 then raise exception 'Homepage content cannot contain operational fields or unknown labels' using errcode='22023';end if;
 if exists(select 1 from jsonb_each(new.payload->'labels') as x(key,value) where jsonb_typeof(value)<>'string' or length(value#>>'{}')>4000) then raise exception 'Labels must be text up to 4000 characters' using errcode='22023';end if;
 for k,v in select key,value from jsonb_each_text(new.payload->'images') loop
  if not k=any(array['how.1','how.2','how.3','how.4','how.5','nav.home','nav.warehouse','nav.consolidated','nav.sourcing','nav.hub','menu.logo','sourcing.smart.artwork','sourcing.buy.artwork']) or v !~ '^konsoliss\.[a-zA-Z0-9._-]+$' then raise exception 'Invalid image slot or asset key' using errcode='22023';end if;
  if new.status='published' and not exists(select 1 from public.wantiss_cms_assets a where a.asset_key=v and a.status='published' and a.content_type like 'image/%') then raise exception 'Publish referenced image assets first' using errcode='22023';end if;
 end loop;
 if new.status='published' then
  for k,v in select key,value from jsonb_each_text(required_labels) loop
   if jsonb_typeof(new.payload->'labels'->k) is distinct from 'string' or length(trim(new.payload->'labels'->>k)) not between 1 and 4000 or not (new.payload->'reviewed') ? k then
    raise exception 'Konsoliss text % needs translation review',k using errcode='22023';
   end if;
   select coalesce(array_agg(m[1] order by m[1]),array[]::text[]) into expected from regexp_matches(v,'\{([a-zA-Z][a-zA-Z0-9]*)\}','g') as m;
   select coalesce(array_agg(m[1] order by m[1]),array[]::text[]) into actual from regexp_matches(new.payload->'labels'->>k,'\{([a-zA-Z][a-zA-Z0-9]*)\}','g') as m;
   if actual<>expected then raise exception 'Preserve placeholders in %',k using errcode='22023';end if;
  end loop;
 end if;
 return new;
end $function$

;
