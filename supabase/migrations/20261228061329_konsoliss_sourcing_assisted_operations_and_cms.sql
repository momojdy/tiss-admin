-- Sourcing+ assisted sourcing and buying requests. No automatic supplier spend, payment or booking mutation.
create schema if not exists konsoliss_sourcing_private;
revoke all on schema konsoliss_sourcing_private from public,anon;
grant usage on schema konsoliss_sourcing_private to authenticated;

create function konsoliss_sourcing_private.is_staff() returns boolean
language sql stable security definer set search_path='' as $$
 select (select auth.uid()) is not null and exists(select 1 from public.wantiss_admin_staff
 where user_id=(select auth.uid()) and role='super_admin' and status='active')
$$;
revoke all on function konsoliss_sourcing_private.is_staff() from public,anon;
grant execute on function konsoliss_sourcing_private.is_staff() to authenticated;

create table public.konsoliss_sourcing_requests (
 id uuid primary key default gen_random_uuid(),
 customer_id uuid not null references auth.users(id) on delete cascade,
 operation_key uuid not null,
 kind text not null check(kind in ('smart','buy')),
 items jsonb not null check(jsonb_typeof(items)='array' and jsonb_array_length(items) between 1 and 20),
 destination text not null default '',
 notes text not null default '',
 status text not null default 'submitted' check(status in ('submitted','in_review','needs_information','quoted','quote_selected','declined','cancelled')),
 revision integer not null default 1,
 selected_offer_id uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(customer_id,operation_key)
);
create index konsoliss_sourcing_customer_created on public.konsoliss_sourcing_requests(customer_id,created_at desc);
create index konsoliss_sourcing_queue on public.konsoliss_sourcing_requests(status,updated_at desc);
create table public.konsoliss_sourcing_offers (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references public.konsoliss_sourcing_requests(id) on delete cascade,
 staff_id uuid not null references auth.users(id),
 title text not null check(length(title) between 1 and 160),
 lines jsonb not null check(jsonb_typeof(lines)='array' and jsonb_array_length(lines) between 1 and 20),
 items_usd_cents integer not null check(items_usd_cents>0),
 domestic_usd_cents integer not null check(domestic_usd_cents>=0),
 service_usd_cents integer not null check(service_usd_cents>=0),
 total_usd_cents bigint generated always as (items_usd_cents::bigint+domestic_usd_cents+service_usd_cents) stored,
 fx_note text not null,
 verification_note text not null,
 expires_at timestamptz not null,
 created_at timestamptz not null default now()
);
create index konsoliss_sourcing_offer_request on public.konsoliss_sourcing_offers(request_id,created_at);
alter table public.konsoliss_sourcing_requests add constraint konsoliss_sourcing_selected_offer_fk foreign key(selected_offer_id) references public.konsoliss_sourcing_offers(id);
create table public.konsoliss_sourcing_messages (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references public.konsoliss_sourcing_requests(id) on delete cascade,
 sender_id uuid not null references auth.users(id),
 sender_kind text not null check(sender_kind in ('customer','staff')),
 operation_key uuid not null,
 body text not null check(length(body) between 1 and 2000),
 created_at timestamptz not null default now(),
 unique(sender_id,operation_key)
);
create index konsoliss_sourcing_message_request on public.konsoliss_sourcing_messages(request_id,created_at);
create table public.konsoliss_sourcing_events (
 id uuid primary key default gen_random_uuid(), request_id uuid not null references public.konsoliss_sourcing_requests(id) on delete cascade,
 actor_id uuid not null references auth.users(id), action text not null, revision integer not null,
 created_at timestamptz not null default now()
);
create index konsoliss_sourcing_event_request on public.konsoliss_sourcing_events(request_id,created_at);
alter table public.konsoliss_sourcing_requests enable row level security;
alter table public.konsoliss_sourcing_offers enable row level security;
alter table public.konsoliss_sourcing_messages enable row level security;
alter table public.konsoliss_sourcing_events enable row level security;
revoke all on public.konsoliss_sourcing_requests,public.konsoliss_sourcing_offers,public.konsoliss_sourcing_messages,public.konsoliss_sourcing_events from public,anon,authenticated;
grant select on public.konsoliss_sourcing_requests,public.konsoliss_sourcing_offers,public.konsoliss_sourcing_messages,public.konsoliss_sourcing_events to authenticated;
create policy sourcing_request_read on public.konsoliss_sourcing_requests for select to authenticated using(customer_id=(select auth.uid()) or (select konsoliss_sourcing_private.is_staff()));
create policy sourcing_offer_read on public.konsoliss_sourcing_offers for select to authenticated using(exists(select 1 from public.konsoliss_sourcing_requests r where r.id=request_id));
create policy sourcing_message_read on public.konsoliss_sourcing_messages for select to authenticated using(exists(select 1 from public.konsoliss_sourcing_requests r where r.id=request_id));
create policy sourcing_event_read on public.konsoliss_sourcing_events for select to authenticated using(exists(select 1 from public.konsoliss_sourcing_requests r where r.id=request_id));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('konsoliss-sourcing-references','konsoliss-sourcing-references',false,3145728,array['image/jpeg']);
create policy sourcing_reference_insert on storage.objects for insert to authenticated with check(
 bucket_id='konsoliss-sourcing-references' and (storage.foldername(name))[1]=(select auth.uid())::text
 and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
);
create policy sourcing_reference_read on storage.objects for select to authenticated using(
 bucket_id='konsoliss-sourcing-references' and ((storage.foldername(name))[1]=(select auth.uid())::text or (select konsoliss_sourcing_private.is_staff()))
);

-- Validate canonical request data. User URLs are reference text only, never fetched by this database.
create function konsoliss_sourcing_private.submit(p_key uuid,p_kind text,p_items jsonb,p_destination text,p_notes text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=(select auth.uid()); r public.konsoliss_sourcing_requests%rowtype; item jsonb; n numeric; pic text; normalized jsonb:='[]'::jsonb;
begin
 if uid is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_key is null or p_kind not in ('smart','buy') or jsonb_typeof(p_items) is distinct from 'array'
 or jsonb_array_length(p_items) not between 1 and 20 or length(coalesce(p_destination,''))>160 or length(coalesce(p_notes,''))>2000 then raise exception 'Invalid request' using errcode='22023'; end if;
 for item in select value from jsonb_array_elements(p_items) loop
  if jsonb_typeof(item) is distinct from 'object' or exists(select 1 from jsonb_object_keys(item) k where k not in ('title','source','quantity','specifications','budget','photo_path','platform'))
  or length(trim(coalesce(item->>'title',''))) not between 1 and 160 or length(coalesce(item->>'source',''))>2000
  or length(coalesce(item->>'specifications',''))>2000 or length(coalesce(item->>'budget',''))>160 or length(coalesce(item->>'platform',''))>40
  or coalesce(item->>'quantity','') !~ '^[0-9]{1,5}$' then raise exception 'Invalid item' using errcode='22023'; end if;
  n=(item->>'quantity')::numeric;if n not between 1 and 10000 then raise exception 'Invalid quantity' using errcode='22023';end if;
  pic=nullif(item->>'photo_path','');
  if pic is not null and (pic !~ ('^'||uid::text||'/[0-9a-f-]{36}\.jpg$') or not exists(select 1 from storage.objects where bucket_id='konsoliss-sourcing-references' and name=pic)) then raise exception 'Reference photo unavailable' using errcode='22023';end if;
  normalized=normalized||jsonb_build_array(jsonb_build_object('title',trim(item->>'title'),'source',trim(coalesce(item->>'source','')),'quantity',n::integer,'specifications',trim(coalesce(item->>'specifications','')),'budget',trim(coalesce(item->>'budget','')),'platform',trim(coalesce(item->>'platform','')),'photo_path',pic));
 end loop;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||':sourcing-submit',0));
 select * into r from public.konsoliss_sourcing_requests where customer_id=uid and operation_key=p_key;
 if found then
  if r.kind<>p_kind or r.items<>normalized or r.destination<>trim(coalesce(p_destination,'')) or r.notes<>trim(coalesce(p_notes,'')) then raise exception 'A retry must keep the same request' using errcode='22023';end if;
  return to_jsonb(r);
 end if;
 if (select count(*) from public.konsoliss_sourcing_requests where customer_id=uid and created_at>now()-interval '1 day')>=30 then raise exception 'Daily request limit reached' using errcode='54000';end if;
 insert into public.konsoliss_sourcing_requests(customer_id,operation_key,kind,items,destination,notes)
 values(uid,p_key,p_kind,normalized,trim(coalesce(p_destination,'')),trim(coalesce(p_notes,''))) returning * into r;
 insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,uid,'submitted',r.revision);
 return to_jsonb(r);
end $$;

create function konsoliss_sourcing_private.message(p_request uuid,p_key uuid,p_body text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=(select auth.uid()); r public.konsoliss_sourcing_requests%rowtype; m public.konsoliss_sourcing_messages%rowtype; staff boolean:=konsoliss_sourcing_private.is_staff();
begin
 if uid is null or p_key is null or length(trim(coalesce(p_body,''))) not between 1 and 2000 then raise exception 'Invalid message' using errcode='22023';end if;
 select * into r from public.konsoliss_sourcing_requests where id=p_request and (customer_id=uid or staff) for update;
 if not found then raise exception 'Request unavailable' using errcode='42501';end if;
 select * into m from public.konsoliss_sourcing_messages where sender_id=uid and operation_key=p_key;
 if found then if m.request_id<>r.id or m.body<>trim(p_body) then raise exception 'Retry mismatch' using errcode='22023';end if;return to_jsonb(m);end if;
 if r.status in ('declined','cancelled') then raise exception 'Request closed' using errcode='55000';end if;
 if (select count(*) from public.konsoliss_sourcing_messages where sender_id=uid and created_at>now()-interval '1 minute')>=20 then raise exception 'Message limit reached' using errcode='54000';end if;
 insert into public.konsoliss_sourcing_messages(request_id,sender_id,sender_kind,operation_key,body)
 values(r.id,uid,case when r.customer_id=uid then 'customer' else 'staff' end,p_key,trim(p_body)) returning * into m;
 update public.konsoliss_sourcing_requests set updated_at=now() where id=r.id;
 return to_jsonb(m);
end $$;

-- An option is a complete, staff-verified quotation for every requested line, not a product catalogue or payment.
create function konsoliss_sourcing_private.offer(p_request uuid,p_revision integer,p_title text,p_lines jsonb,p_domestic integer,p_fee integer,p_fx text,p_verification text,p_expiry timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=(select auth.uid()); r public.konsoliss_sourcing_requests%rowtype; o public.konsoliss_sourcing_offers%rowtype;
 line jsonb; idx integer; qty integer; cents integer; total bigint:=0; seen integer[]:='{}'; normalized jsonb:='[]';
begin
 if not konsoliss_sourcing_private.is_staff() then raise exception 'Active Super Admin required' using errcode='42501';end if;
 select * into r from public.konsoliss_sourcing_requests where id=p_request for update;
 if not found then raise exception 'Request unavailable' using errcode='P0002';end if;
 if r.revision is distinct from p_revision or r.status not in ('submitted','in_review','needs_information','quoted') then raise exception 'Refresh current request' using errcode='40001';end if;
 if length(trim(coalesce(p_title,''))) not between 1 and 160 or jsonb_typeof(p_lines) is distinct from 'array'
 or jsonb_array_length(p_lines)<>jsonb_array_length(r.items)
 or p_domestic is null or p_domestic not between 0 and 100000000 or p_fee is null or p_fee not between 0 and 100000000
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
  if idx<0 or idx>=jsonb_array_length(r.items) or idx=any(seen) or qty<>(r.items->idx->>'quantity')::integer or cents<=0 then raise exception 'Quote must cover each requested quantity exactly once' using errcode='22023';end if;
  seen=array_append(seen,idx);total=total+cents;
  normalized=normalized||jsonb_build_array(jsonb_build_object('index',idx,'title',trim(line->>'title'),'supplier_url',trim(line->>'supplier_url'),'sku',trim(line->>'sku'),'quantity',qty,'source_price',trim(line->>'source_price'),'usd_cents',cents));
 end loop;
 if total not between 1 and 1000000000 then raise exception 'Invalid quotation total' using errcode='22023';end if;
 insert into public.konsoliss_sourcing_offers(request_id,staff_id,title,lines,items_usd_cents,domestic_usd_cents,service_usd_cents,fx_note,verification_note,expires_at)
 values(r.id,uid,trim(p_title),normalized,total::integer,p_domestic,p_fee,trim(p_fx),trim(p_verification),p_expiry) returning * into o;
 update public.konsoliss_sourcing_requests set status='quoted',revision=revision+1,updated_at=now() where id=r.id returning * into r;
 insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,uid,'offer_created',r.revision);
 return to_jsonb(o);
end $$;

create function konsoliss_sourcing_private.transition(p_request uuid,p_revision integer,p_action text,p_offer uuid,p_note text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=(select auth.uid()); r public.konsoliss_sourcing_requests%rowtype; staff boolean:=konsoliss_sourcing_private.is_staff(); next_status text;
begin
 select * into r from public.konsoliss_sourcing_requests where id=p_request and (customer_id=uid or staff) for update;
 if not found then raise exception 'Request unavailable' using errcode='42501';end if;
 if r.revision is distinct from p_revision then raise exception 'Refresh current request' using errcode='40001';end if;
 if p_action='select_offer' and r.customer_id=uid and r.status='quoted' and exists(select 1 from public.konsoliss_sourcing_offers where id=p_offer and request_id=r.id and expires_at>now()) then next_status='quote_selected';
 elsif p_action='cancel' and r.customer_id=uid and r.status in ('submitted','in_review','needs_information','quoted','quote_selected') then next_status='cancelled';
 elsif staff and r.status in ('submitted','in_review','needs_information','quoted') and p_action in ('review','need_info','decline') and length(trim(coalesce(p_note,''))) between 10 and 2000 then
  next_status=case p_action when 'review' then 'in_review' when 'need_info' then 'needs_information' else 'declined' end;
  insert into public.konsoliss_sourcing_messages(request_id,sender_id,sender_kind,operation_key,body) values(r.id,uid,'staff',gen_random_uuid(),trim(p_note));
 else raise exception 'Action not available' using errcode='55000';end if;
 update public.konsoliss_sourcing_requests set status=next_status,revision=revision+1,updated_at=now(),selected_offer_id=case when next_status='quote_selected' then p_offer else selected_offer_id end where id=r.id returning * into r;
 insert into public.konsoliss_sourcing_events(request_id,actor_id,action,revision) values(r.id,uid,p_action,r.revision);
 return to_jsonb(r);
end $$;

revoke all on function konsoliss_sourcing_private.submit(uuid,text,jsonb,text,text),konsoliss_sourcing_private.message(uuid,uuid,text),konsoliss_sourcing_private.offer(uuid,integer,text,jsonb,integer,integer,text,text,timestamptz),konsoliss_sourcing_private.transition(uuid,integer,text,uuid,text) from public,anon;
grant execute on function konsoliss_sourcing_private.submit(uuid,text,jsonb,text,text),konsoliss_sourcing_private.message(uuid,uuid,text),konsoliss_sourcing_private.offer(uuid,integer,text,jsonb,integer,integer,text,text,timestamptz),konsoliss_sourcing_private.transition(uuid,integer,text,uuid,text) to authenticated;

create function public.konsoliss_sourcing_submit(p_key uuid,p_kind text,p_items jsonb,p_destination text,p_notes text) returns jsonb language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.submit(p_key,p_kind,p_items,p_destination,p_notes)$$;
create function public.konsoliss_sourcing_message(p_request uuid,p_key uuid,p_body text) returns jsonb language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.message(p_request,p_key,p_body)$$;
create function public.konsoliss_sourcing_offer(p_request uuid,p_revision integer,p_title text,p_lines jsonb,p_domestic integer,p_fee integer,p_fx text,p_verification text,p_expiry timestamptz) returns jsonb language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.offer(p_request,p_revision,p_title,p_lines,p_domestic,p_fee,p_fx,p_verification,p_expiry)$$;
create function public.konsoliss_sourcing_transition(p_request uuid,p_revision integer,p_action text,p_offer uuid,p_note text) returns jsonb language sql security invoker set search_path='' as $$select konsoliss_sourcing_private.transition(p_request,p_revision,p_action,p_offer,p_note)$$;
revoke all on function public.konsoliss_sourcing_submit(uuid,text,jsonb,text,text),public.konsoliss_sourcing_message(uuid,uuid,text),public.konsoliss_sourcing_offer(uuid,integer,text,jsonb,integer,integer,text,text,timestamptz),public.konsoliss_sourcing_transition(uuid,integer,text,uuid,text) from public,anon;
grant execute on function public.konsoliss_sourcing_submit(uuid,text,jsonb,text,text),public.konsoliss_sourcing_message(uuid,uuid,text),public.konsoliss_sourcing_offer(uuid,integer,text,jsonb,integer,integer,text,text,timestamptz),public.konsoliss_sourcing_transition(uuid,integer,text,uuid,text) to authenticated;

-- Existing storage policies must never inadvertently open this new private bucket.
create policy sourcing_reference_anon_guard on storage.objects as restrictive for all to anon using(bucket_id<>'konsoliss-sourcing-references') with check(bucket_id<>'konsoliss-sourcing-references');
create policy sourcing_reference_read_guard on storage.objects as restrictive for select to authenticated using(bucket_id<>'konsoliss-sourcing-references' or ((storage.foldername(name))[1]=(select auth.uid())::text or (select konsoliss_sourcing_private.is_staff())));
create policy sourcing_reference_insert_guard on storage.objects as restrictive for insert to authenticated with check(bucket_id<>'konsoliss-sourcing-references' or ((storage.foldername(name))[1]=(select auth.uid())::text and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'));
create policy sourcing_reference_update_guard on storage.objects as restrictive for update to authenticated using(bucket_id<>'konsoliss-sourcing-references') with check(bucket_id<>'konsoliss-sourcing-references');
create policy sourcing_reference_delete_guard on storage.objects as restrictive for delete to authenticated using(bucket_id<>'konsoliss-sourcing-references');
-- Add all Sourcing+ subpage CMS labels, preserving the existing CMS schema and artwork slots.
CREATE OR REPLACE FUNCTION public.konsoliss_validate_homepage_content()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare required_labels jsonb := '{"home.brand":"Konsoliss","home.load.heading":"My current load","home.available":"available","home.otherCargo":"Other cargo","home.yourSpace":"Your space","home.free":"Free","home.book.title":"Book Space","home.book.subtitle":"Reserve container capacity","home.load.title":"Load Items","home.load.subtitle":"Move warehouse goods","home.calc.title":"CBM Calculator","home.calc.subtitle":"Calculate your package volume","home.warehouse.title":"Warehouse","home.packages.title":"My Packages","home.packages.subtitle":"Incoming and received packages","home.shipments.title":"My Shipments","home.shipments.subtitle":"Track bookings and cargo progress","a11y.myPackages":"Open my packages","a11y.myShipments":"Open my shipments","home.consolidated.title":"Consolidated","home.sourcing.title":"Sourcing+","home.sourcing.subtitle":"Find products, compare prices, get them delivered","home.how.heading":"How consolidation works","home.how.1.title":"Book Space","home.how.1.body":"Reserve the CBM you need for your shipment.\nStarting from 0.02 CBM","home.how.2.title":"Inbound to warehouse","home.how.2.body":"Buy on WANTISS, \npaste a product link \nfor us to purchase,\nor ship external items \nto our warehouse.","home.how.3.title":"Items processing","home.how.3.body":"We verify incoming items \nand optimize packaging \nwhen needed","home.how.4.title":"Load items","home.how.4.body":"Allocate items \nto your reserved space","home.how.5.title":"Container departs","home.how.5.body":"Your orders are shipped \nand delivered to you \nor ready for pickup \nat a designated location","book.heading":"Book Space","calc.heading":"CBM calculator","calc.instructions":"Enter size in cm","calc.length":"Length","calc.width":"Width","calc.height":"Height","calc.quantity":"Quantity","nav.home":"Home","nav.warehouse":"Warehouse","nav.consolidated":"Konso","nav.sourcing":"Sourcing+","nav.hub":"Hub","common.back":"Back","common.close":"Close","common.cancel":"Cancel","common.retry":"Retry","common.send":"Send request","common.sending":"Sending…","status.loading":"Loading container…","status.unassigned":"No active load","status.unavailable":"Container unavailable","status.preparing":"Preparing your load","status.filling":"Filling","status.filled":"Filled","status.departed":"Departed","status.arrived":"Arrived","home.noAssignment":"No container assigned","home.filled":"{percent} filled","home.loadedInbound":"Loaded {loaded} · Inbound {inbound} CBM","home.loading":"Loading your container…","home.noAccountContainer":"No container assigned to your account","home.measurementsUnavailable":"Verified container measurements are not available yet","load.loaded":"Loaded","load.inbound":"Inbound","load.notAllocated":"Not allocated","load.breakdown":"My space breakdown","load.reserved":"Space purchased","load.sent":"Goods sent","load.physical":"Physically loaded in container","load.inboundDetail":"Inbound to container (not yet physically loaded)","load.allocated":"Loaded + inbound","load.warehouseTransit":"At warehouse or still in transit","load.notSent":"Purchased space not yet sent","load.notCommitted":"Space not yet loaded or inbound","load.explanation":"Loaded and inbound count toward your purchased space. Goods still at the warehouse or in transit do not count as loaded or inbound to the container.","warehouse.amount":"{volume} CBM sent, not yet allocated","warehouse.empty":"No goods sent yet","warehouse.unavailable":"Warehouse volume not yet recorded","container.detailsUnavailable":"Load details unavailable","container.choose":"Choose container","container.count":"{count} assigned container(s)","book.capacity":"Container capacity: {capacity} CBM. Live free space must be confirmed before booking.","book.unavailable":"Booking is unavailable until a verified quote, capacity reservation and payment service are configured. No reservation or payment has been made.","calc.estimate":"Estimated volume: {volume} CBM","calc.disclaimer":"Volume estimate only. Physical fit also depends on orientation, weight, stacking and handling. Pricing requires a verified quote.","calc.invalid":"Enter positive dimensions and a whole-number quantity.","menu.home":"Home","menu.messages":"Messages","menu.notifications":"Notifications","menu.wallet":"Wallet","menu.saved":"Saved","menu.orders":"My Orders","menu.activity":"Recent Activity","menu.help":"Help Center","menu.feedback":"Feedback","menu.business":"Business Space","menu.dark":"Dark Mode","menu.unreadUnavailable":"Unread counts unavailable · Retry","panel.warehouse":"Warehouse cargo","panel.load":"Cargo handling","panel.sourcing":"Sourcing request","panel.hub":"Konsoliss Hub","panel.orders":"Shipment history","panel.loadInfo":"Cargo handling is verified by warehouse staff. Review your recorded quantities or send the team a handling request.","panel.sourcingInfo":"Send the team your product links and requirements. A support ticket does not place an order or charge your account.","panel.ordersInfo":"Shipment-level history is not available here yet. Your assigned containers and verified cargo quantities are shown on the homepage.","support.heading":"Konsoliss support","support.feedback":"Konsoliss feedback","support.subject":"Subject","support.message":"Message","support.sent":"Request received: {ticket}","support.error":"Your request could not be confirmed. Your message is preserved. Please retry.","support.required":"Enter a subject and message.","support.contact":"Contact the team","support.info":"Include the relevant container number and cargo details. Never send passwords or payment credentials.","theme.error":"Your theme preference could not be saved. Please try again.","canvas.current":"My current loaded space","canvas.free":"{volume} CBM free","canvas.ceiling":"Ceiling {height} m","lifecycle.filling.title":"Container filling","lifecycle.filling.description":"Your container is currently accepting and loading cargo. You can follow its progress while space is available.","lifecycle.filled.title":"Container filled","lifecycle.filled.description":"Loading for this container is complete and no more cargo can be added. It is being prepared for departure.","lifecycle.departed.title":"Container departed","lifecycle.departed.description":"Your container has left its departure location and is on the way to its destination. You can follow its shipment progress here.","lifecycle.arrived.title":"Container arrived","lifecycle.arrived.description":"Your container has reached its destination. Individual packages may still need customs processing, delivery, or pickup.","a11y.back":"Back","a11y.chooseContainer":"Choose container","a11y.openContainers":"Open your assigned containers","a11y.loadDetails":"My current load details","a11y.progress":"Show other progress bar","a11y.progressHint":"Toggle between cargo loading and container allocation","a11y.consolidated":"Choose consolidated container","a11y.quickMenu":"Open Konsoliss quick menu","a11y.closeDetails":"Close current load details","a11y.closeBreakdown":"Close load breakdown","a11y.closeList":"Close container list","a11y.closeSelector":"Close container selector","a11y.selectContainer":"Select container {number}","a11y.explainContainer":"Explain status of {number}","a11y.dismissStatus":"Dismiss container status explanation","a11y.statusExplanation":"Container status explanation","a11y.closeStatus":"Close container status explanation","a11y.closeMenu":"Close Konsoliss menu","lifecycle.hint":"This notice closes automatically. Tap the container status anytime to read it again.","load.nothingSent":"Nothing sent","load.labelCreated":"Label created","load.warehouseInbound":"Inbound to warehouse • {volume} CBM","load.atWarehouse":"{volume} CBM at warehouse","load.inboundWarehousePart":"{volume} CBM inbound to warehouse","load.notSentVolume":"{volume} CBM not sent","load.allocatedNotLoaded":"{volume} CBM allocated • Not loaded","load.loadedVolume":"{volume} CBM loaded","load.inboundVolume":"{volume} CBM inbound","load.unassignedVolume":"{volume} CBM unassigned","load.remainingVolume":"{volume} CBM remaining","load.unusedVolume":"{volume} CBM unused","load.split":"Split into {count} containers","load.preparingShipment":"Preparing shipment","load.incident":"Incident under review","load.expired":"Reservation expired","load.awaitingCustoms":"Arrived • Awaiting customs clearance","load.illustration":"Illustration · not a real container","load.loading":"Loading…","load.unavailable":"Data unavailable","deadline.reminder":"Send goods and upload tracking","deadline.reached":"Deadline reached","deadline.days":"{days}d ","deadline.clock":"{hours}h {minutes}m {seconds}s left","deadline.clockDays":"{days}{hours}h {minutes}m {seconds}s left","container.notAssigned":"Not assigned yet","container.unassignedCaption":"Not assigned to a container yet: {volume} CBM","canvas.reservedHere":"{volume} CBM reserved here · not loaded yet","canvas.preview":"{label} {volume} CBM","a11y.unassigned":"Show unassigned purchased space","calc.front":"Front","calc.side":"Side","calc.top":"Top","calc.replay":"↻ Replay","calc.unpack":"Unpack view","calc.packed":"Packed view","calc.human":"♙ Human scale","calc.itemsShown":"items shown","calc.itemsPlaced":"items placed","calc.itemsFit":"items fit","calc.occupied":"occupied","calc.unoccupied":"unoccupied","calc.select":"Select products","calc.shipment":"In this shipment","calc.clear":"Clear","calc.addProducts":"+ Add products","calc.catalog":"Product catalog","calc.done":"Done","calc.search":"Search all products","calc.ownProduct":"Add your own product","calc.productName":"Product name","calc.upright":"Keep upright","calc.fragile":"Fragile · nothing on top","calc.addShipment":"Add to shipment","calc.customCapacity":"Custom capacity (CBM)","calc.apply":"Apply","calc.advanced":"Advanced packing options","calc.fill":"Fill my space with as many as fit","calc.protect":"Protective packing (estimated clearance)","calc.master":"Consolidate into master cartons when filling large spaces","calc.carton":"CBM calculator · your carton dimensions","calc.estimatedVolume":"Estimated volume","calc.showCartons":"Show these cartons in 3D","calc.containerShare":"Container share","calc.references":"Measurement references","calc.howFit":"How fit is calculated","calc.loading":"Loading 3D catalog…","calc.loadError":"Unable to load calculator.","calc.estimated":"estimated","calc.boxEstimated":"box estimated","calc.reference":"reference","calc.undo":"Undo","calc.max":"Max","calc.removeAll":"Remove all","calc.custom":"Custom","calc.auto":"Auto","calc.compact":"Compact","calc.flat":"Flat","calc.tall":"Tall","calc.percentOccupied":"{percent}% occupied","calc.placedOf":"{placed} of {total}","calc.shipmentOne":"{count} item","calc.shipmentMany":"{count} items","calc.fitLeft":"{fit} fit · {left} left out","calc.fitRequested":"{fit} fit ({requested} requested)","calc.allPlaced":"all {count} placed","calc.catalogOne":"{count} product · estimated unless referenced","calc.catalogMany":"{count} products · estimated unless referenced","calc.added":"{count} added","calc.clearToDemo":"Clear your shipment before viewing mixed products.","calc.findingFit":"Finding a fitting space…","calc.useCapacity":"Use {volume} CBM","calc.noFit":"No fitting space found","calc.cleared":"Shipment cleared.","calc.noMatching":"No matching products. Add your own dimensions below.","calc.adjustFit":"Some requested items are already unplaced. Adjust the shipment first.","calc.quantityLimit":"Quantity limit reached.","calc.invalidCapacity":"Choose a capacity from 0.02 to 68 CBM.","calc.invalidDimensions":"Enter valid external dimensions in cm.","calc.batteryNotice":"Items with lithium batteries need battery declarations and may need separate handling.","calc.restrictedNotice":"Perfume, batteries and other restricted cargo need approval; they may ship separately.","calc.vehicleNotice":"Vehicle and large cargo dimensions exclude freight crates. Special handling is required.","calc.masterNoFit":"Some products do not fit master cartons. Disable master cartons to model them individually.","calc.assetFallback":"Some detailed assets could not be decoded; representative geometric models remain available.","calc.masterFallback":"Master cartons cannot accommodate this shipment; individual packing shown.","calc.fillLimit":"Fill capped at 400 items; more may fit.","calc.padding":"Padding is included in occupied volume.","calc.clearance":"Unoccupied volume includes clearance and gaps.","calc.measurementNote":"Dimensions, weights and stacking limits are representative estimates unless a measurement source is listed. Check the actual external carton dimensions.","calc.fitNote":"Packing uses external envelopes, support and stacking rules. Auto tests different proportions without changing CBM. Gaps may not be usable; compression and nesting are not assumed.","calc.warehouseNote":"Final warehouse measurements, carrier acceptance and booking rules apply.","calc.preset_mini":"Mixed products","calc.preset_clothing":"Clothing","calc.preset_baby":"Baby care","calc.preset_personal":"Personal care","calc.preset_home":"Household","calc.preset_tech":"Tech & electronics","calc.preset_beauty":"Beauty & fashion","calc.preset_toys":"Toys & gifts","calc.preset_tools":"Tools & hardware","calc.preset_school":"School supplies","calc.preset_sport":"Sports","calc.preset_auto":"Vehicle & parts","calc.preset_power":"Solar & power","calc.preset_business":"Business merchandise","calc.preset_style":"Clothing & accessories","calc.preset_sports":"Sports & outdoors","calc.category_All":"All","calc.category_Technology":"Technology","calc.category_Toys":"Toys","calc.category_Beauty":"Beauty","calc.category_Tools":"Tools","calc.category_Fashion":"Fashion","calc.category_Home":"Home","calc.category_Other":"Other","calc.category_Baby":"Baby","calc.category_Personal_care":"Personal care","calc.category_Vehicles":"Vehicles","calc.category_Auto_parts":"Auto parts","calc.category_Power_batteries":"Power & batteries","calc.category_Sports":"Sports","calc.category_School_office":"School & office","calc.category_My_products":"My products","calc.category_My_carton":"My carton","calc.weight":"Est. {weight} kg","calc.shareInline":"{percent}% of 68 CBM","calc.shareDetails":"Selected volume is {percent}% of the 68 CBM operational container capacity.","calc.spaceSummary":"{volume} CBM = {litres} · {shape} shape · {dims}","calc.requested":"requested","calc.leftOut":"left out","calc.chosenShape":"chosen shape","calc.utilization":"utilization","calc.estimatedGoodsWeight":"estimated goods weight","calc.reviewFit":"Review fit","calc.placedStatus":"Placed","calc.capacity":"capacity","calc.masterSummary":"{cartons} master cartons (60 × 40 × 40 cm), {count} products each.","calc.unplacedOne":"{count} requested item not placed","calc.unplacedMany":"{count} requested items not placed","calc.noAdditionalFit":"No additional {product} fits in the tested arrangement.","calc.addedWithoutRemoving":"{count} added without removing your other products.","calc.removed":"{product} removed.","calc.quantityLimitCount":"Quantity limit: {count} requested items.","calc.updateFailed":"Could not update packing. Your selection is preserved.","calc.measurementSource":"Measurement source","calc.assetSource":"3D visual: {name} · {author} · {license} · adapted for scale","calc.humanSource":"Human reference","calc.humanReference":"1.70 m reference","calc.moreOptions":"More options for {product}","calc.fillRemaining":"Fill remaining space with {product}","calc.removeProduct":"Remove {product}","calc.removeOne":"Remove one {product}","calc.addOne":"Add one {product}","calc.quantityOf":"Quantity of {product}","calc.addProduct":"Add {product}","calc.ownProductName":"My product","calc.tipWeight":"{weight} kg est.","calc.noItemsOnTop":"no items on top","calc.batteryHandling":"battery handling","calc.visualCredits":"Photographic material maps: Poly Haven (CC0). Some package artwork is illustrative. Thumbnails use the same product or package visual as the packing scene. Visual source models are scaled to representative freight envelopes; model appearance does not verify freight dimensions.","sourcing.heading":"Sourcing+","sourcing.smart.title":"Smart sourcing","sourcing.smart.description":"We handle the searching so you get the best choice","sourcing.smart.benefit1":"Search top suppliers","sourcing.smart.benefit2":"Compare supplier prices and offers","sourcing.smart.benefit3":"Receive recommendations based on your preferences","sourcing.buy.title":"Buy for me","sourcing.buy.description":"Submit a product link and we’ll take care of the buying","sourcing.buy.benefit1":"Personalized shopping","sourcing.buy.benefit2":"Purchase assistance","sourcing.buy.benefit3":"Transparent quotations","sourcing.buy.benefit4":"Warehouse care","sourcing.flow.assistant":"Shopping assistant","sourcing.flow.search":"Paste product link or keywords","sourcing.flow.searchAction":"Find product","sourcing.flow.platforms":"Marketplaces","sourcing.flow.all":"All","sourcing.flow.guide":"Shopping guide","sourcing.flow.share":"How to share a product","sourcing.flow.copyLink":"Copy the product link from its share menu, then paste it in Shopping assistant.","sourcing.flow.manual":"Manual purchase","sourcing.flow.custom":"Custom sourcing","sourcing.flow.photo":"Reference photo","sourcing.flow.addPhoto":"Add photo","sourcing.flow.removePhoto":"Remove photo","sourcing.flow.photoNotice":"Your photo is sent privately to the sourcing team for review.","sourcing.flow.requestInfo":"The team will verify the supplier, options and costs before sending a quotation.","sourcing.flow.lookupInfo":"Supplier lookup is handled by our team. Send a link or describe the item.","sourcing.flow.platformInfo":"Links from 1688, Taobao, Tmall or other sellers can be submitted for review.","sourcing.flow.cart":"Purchasing cart","sourcing.flow.requests":"My requests","sourcing.flow.title":"Product name","sourcing.flow.source":"Product link or seller details","sourcing.flow.spec":"Options / specifications","sourcing.flow.qty":"Quantity","sourcing.flow.budget":"Budget per unit (optional)","sourcing.flow.destination":"Destination","sourcing.flow.notes":"Additional instructions","sourcing.flow.add":"Add to request","sourcing.flow.addAnother":"Add another item","sourcing.flow.remove":"Remove","sourcing.flow.submit":"Submit request","sourcing.flow.pending":"Pending verification","sourcing.flow.none":"No requests yet","sourcing.flow.emptyCart":"No items in your request","sourcing.flow.results":"Supplier offers","sourcing.flow.compare":"Compare offers","sourcing.flow.product":"Product details","sourcing.flow.quote":"Purchase quotation","sourcing.flow.requestDetails":"Request details","sourcing.flow.messages":"Sourcing agent","sourcing.flow.message":"Your message","sourcing.flow.send":"Send","sourcing.flow.staff":"Agent","sourcing.flow.you":"You","sourcing.flow.noOffers":"Your team has not returned a verified quotation yet.","sourcing.flow.items":"Items","sourcing.flow.domestic":"Domestic delivery","sourcing.flow.service":"Service fee","sourcing.flow.total":"Quotation total","sourcing.flow.sourcePrice":"Supplier price","sourcing.flow.fx":"Exchange rate / basis","sourcing.flow.validUntil":"Valid until","sourcing.flow.select":"Select quotation","sourcing.flow.selected":"Quotation selected","sourcing.flow.selectionNotice":"Selecting a quote records your choice only. It does not pay, reserve stock or place an order.","sourcing.flow.cargo":"Cargo space","sourcing.flow.cargoNotice":"International freight is separate. Use Book Space to arrange your eligible cargo booking. Packed dimensions are confirmed later.","sourcing.flow.book":"Book Space","sourcing.flow.calculator":"CBM calculator","sourcing.flow.checkout":"Checkout","sourcing.flow.paymentUnavailable":"Purchasing payment is not available yet. No charge has been made.","sourcing.flow.policies":"Service fees & policies","sourcing.flow.feesInfo":"Item cost, domestic delivery and the sourcing fee are confirmed in your quotation. International freight and warehouse services follow Konsoliss booking and warehouse terms.","sourcing.flow.status.submitted":"Submitted","sourcing.flow.status.in_review":"Under review","sourcing.flow.status.needs_information":"More information needed","sourcing.flow.status.quoted":"Quotation available","sourcing.flow.status.quote_selected":"Quotation selected","sourcing.flow.status.declined":"Declined","sourcing.flow.status.cancelled":"Cancelled","sourcing.flow.cancel":"Cancel request","sourcing.flow.confirmCancel":"Cancel this request?","sourcing.flow.required":"Enter a product name and a whole quantity from 1 to 10,000.","sourcing.flow.error":"Unable to complete. Check your connection and retry.","sourcing.flow.refresh":"Refresh","sourcing.flow.loading":"Loading…","sourcing.flow.signin":"Sign in to send or view your requests.","sourcing.flow.guide1":"Find an item or send a reference photo.","sourcing.flow.guide2":"Specify the real options and quantities.","sourcing.flow.guide3":"Receive and compare verified supplier quotations.","sourcing.flow.guide4":"Select your quotation and arrange cargo space.","sourcing.flow.guide5":"Follow warehouse and shipment progress through Konsoliss when the goods are purchased.","sourcing.flow.expired":"Expired","sourcing.flow.preview":"Content preview only"}'::jsonb; k text; v text; expected text[]; actual text[];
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
