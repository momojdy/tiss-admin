-- Short-lived checkout reviews only. No capacity, order or payment writes.
create table private.konsoliss_pending_reviews(
 id uuid primary key default gen_random_uuid(),
 customer_id uuid not null references auth.users(id) on delete cascade,
 request jsonb not null,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '30 minutes'
);
create index konsoliss_pending_owner on private.konsoliss_pending_reviews(customer_id,expires_at);
alter table private.konsoliss_pending_reviews enable row level security;
revoke all on private.konsoliss_pending_reviews from public,anon,authenticated;
select cron.schedule('purge-konsoliss-pending-reviews','*/5 * * * *',
 'delete from private.konsoliss_pending_reviews where expires_at <= now()');

create function public.konsoliss_pending_checkout(p_action text,p_id uuid default null,p_request jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); d private.konsoliss_pending_reviews%rowtype; j jsonb; result jsonb;
begin
 if u is null then raise exception 'Sign in required'; end if;
 if p_action='list' then
  return jsonb_build_object('now',clock_timestamp(),'rows',coalesce((
   select jsonb_agg(jsonb_build_object('id',id,'created',created_at,'expires',expires_at,
    'route',request->>'p_route','cents',request->'p_expected_cents') order by created_at desc)
   from private.konsoliss_pending_reviews where customer_id=u and expires_at>clock_timestamp()),'[]'::jsonb));
 end if;
 if p_action='withdraw' then
  perform 1 from public.konsoliss_booking_quotes where customer_id=u and id=p_id and status='submitted' for update;
  if not found or exists(select 1 from public.konsoliss_booking_orders where quote_id=p_id) then
   raise exception 'Booking no longer cancellable';
  end if;
  update public.konsoliss_booking_quotes set status='cancelled',updated_at=clock_timestamp() where id=p_id and customer_id=u;
  return '{"cancelled":true}';
 end if;
 if p_action='start' then
  if p_request is null or jsonb_typeof(p_request)<>'object' or length(p_request::text)>65536 then raise exception 'Invalid request'; end if;
  select jsonb_object_agg(key,value) into j from jsonb_each(p_request)
   where key in ('p_route','p_cbm','p_weight','p_containers','p_category','p_battery','p_value','p_description','p_address','p_packages','p_expected_version','p_expected_cents');
  perform pg_advisory_xact_lock(hashtextextended(u::text,42));
  select * into d from private.konsoliss_pending_reviews where customer_id=u and expires_at>clock_timestamp() and request=j for update;
 elsif p_action in ('resume','cancel') then
  select * into d from private.konsoliss_pending_reviews where customer_id=u and id=p_id for update;
  if not found or d.expires_at<=clock_timestamp() then raise exception 'Checkout unavailable';end if;
  if p_action='cancel' then
   delete from private.konsoliss_pending_reviews where id=d.id;
   return '{"cancelled":true}';
  end if;
  j:=d.request;
 else raise exception 'Invalid action';end if;
 result:=public.konsoliss_checkout_preview(j->>'p_route',(j->>'p_cbm')::numeric,(j->>'p_weight')::numeric,
  (j->>'p_containers')::int,j->>'p_category',j->>'p_battery',(j->>'p_value')::numeric,j->>'p_description',
  j->>'p_address',nullif(j->'p_packages','null'::jsonb),(j->>'p_expected_version')::int,(j->>'p_expected_cents')::int);
 if result->>'checkout_ready' is distinct from 'false' then raise exception 'Invalid preview';end if;
 if d.id is null then
  if (select count(*) from private.konsoliss_pending_reviews where customer_id=u and expires_at>now())>=20 then raise exception 'Too many open checkouts';end if;
  insert into private.konsoliss_pending_reviews(customer_id,request) values(u,j) returning * into d;
 end if;
 if d.expires_at<=clock_timestamp() then raise exception 'Checkout expired';end if;
 return jsonb_build_object('snapshot',result,'category',j->>'p_category','id',d.id,'expires',d.expires_at,'now',clock_timestamp());
end $$;
revoke all on function public.konsoliss_pending_checkout(text,uuid,jsonb) from public,anon;
grant execute on function public.konsoliss_pending_checkout(text,uuid,jsonb) to authenticated;
