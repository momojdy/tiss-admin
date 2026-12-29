-- Only expose the physical quantity already validated on the server.
CREATE OR REPLACE FUNCTION public.konsoliss_pending_checkout(p_action text, p_id uuid DEFAULT NULL::uuid, p_request jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 u uuid:=auth.uid(); d private.konsoliss_pending_reviews%rowtype; j jsonb; result jsonb;
begin
 if u is null then raise exception 'Sign in required'; end if;
 if p_action='list' then
  return jsonb_build_object('now',clock_timestamp(),'rows',coalesce((
   select jsonb_agg(jsonb_build_object('id',id,'created',created_at,'expires',expires_at,
    'route',request->>'p_route','physical_cbm',round((request->>'p_cbm')::numeric,6),'cents',request->'p_expected_cents') order by created_at desc)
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
end $function$;

-- No client UPDATE grant. Maintain one receipt from the opposite side of a thread.
alter table public.konsoliss_hub_support_messages
 add column read_at timestamptz, add column recalled_at timestamptz, add column reply_to_id uuid,
 add unique(ticket_id,id),
 add foreign key(ticket_id,reply_to_id) references public.konsoliss_hub_support_messages(ticket_id,id),
 add check(reply_to_id is distinct from id);
revoke insert on public.konsoliss_hub_support_messages from public,anon,authenticated;
grant insert(id,ticket_id,sender_id,body,reply_to_id) on public.konsoliss_hub_support_messages to authenticated;

alter table public.konsoliss_sourcing_messages
 add column read_at timestamptz, add column recalled_at timestamptz, add column reply_to_id uuid,
 add unique(request_id,id),
 add foreign key(request_id,reply_to_id) references public.konsoliss_sourcing_messages(request_id,id),
 add check(reply_to_id is distinct from id);

-- Retain the sourcing rate limit, ownership checks, terminal states and retry contract.
create function private.konsoliss_quoted_message(p_request uuid,p_key uuid,p_body text,p_reply uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; u uuid:=auth.uid(); existing uuid;
begin
 if u is null or p_reply is null then raise exception 'Unavailable' using errcode='42501'; end if;
 if not exists(select 1 from public.konsoliss_sourcing_requests where id=p_request and customer_id=u)
    and public.wantiss_has_permission('operations','edit') is not true then raise exception 'Unavailable' using errcode='42501';end if;
 perform 1 from public.konsoliss_sourcing_requests where id=p_request for update;
 if exists(select 1 from public.konsoliss_sourcing_messages where sender_id=u and operation_key=p_key and reply_to_id is distinct from p_reply)
 then raise exception 'Retry mismatch' using errcode='22023'; end if;
 result:=konsoliss_sourcing_private.message(p_request,p_key,p_body);
 if result->>'sender_id' is distinct from u::text or result->>'request_id' is distinct from p_request::text
 then raise exception 'Unavailable' using errcode='42501'; end if;
 select reply_to_id into existing from public.konsoliss_sourcing_messages
 where id=(result->>'id')::uuid and sender_id=u and request_id=p_request for update;
 if not found or (existing is not null and existing<>p_reply) then raise exception 'Reply unavailable';end if;
 update public.konsoliss_sourcing_messages set reply_to_id=p_reply where id=(result->>'id')::uuid and reply_to_id is null;
 return result||jsonb_build_object('reply_to_id',p_reply);
end $$;
create function public.konsoliss_quoted_message(p_request uuid,p_key uuid,p_body text,p_reply uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select private.konsoliss_quoted_message(p_request,p_key,p_body,p_reply)
$$;

create function private.konsoliss_chat_action(p_kind text,p_thread uuid,p_action text,p_ids uuid[])
returns integer language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); customer uuid; affected integer;
begin
 if u is null or p_thread is null or coalesce(cardinality(p_ids),0) not between 1 and 300
    or p_action is null or p_action not in ('read','recall') or (p_action='recall' and cardinality(p_ids)<>1)
 then raise exception 'Invalid action' using errcode='22023'; end if;
 if p_kind='support' then
  select user_id into customer from public.settings_support_requests where id=p_thread and subject like '[Konsoliss] %' for share;
 elsif p_kind='sourcing' then
  select customer_id into customer from public.konsoliss_sourcing_requests where id=p_thread for share;
 end if;
 if customer is null or (customer<>u and (konsoliss_sourcing_private.is_staff() is not true or public.wantiss_has_permission('operations','edit') is not true))
 then raise exception 'Conversation unavailable' using errcode='42501'; end if;

 if p_kind='support' then
  if p_action='read' then
   update public.konsoliss_hub_support_messages set read_at=statement_timestamp()
    where ticket_id=p_thread and id=any(p_ids) and (sender_id=customer)<>(u=customer)
     and recalled_at is null and read_at is null;
  else
   update public.konsoliss_hub_support_messages set body='Message recalled',recalled_at=coalesce(recalled_at,statement_timestamp())
    where ticket_id=p_thread and id=any(p_ids) and sender_id=u;
  end if;
 else
  if p_action='read' then
   update public.konsoliss_sourcing_messages set read_at=statement_timestamp()
    where request_id=p_thread and id=any(p_ids) and (sender_id=customer)<>(u=customer)
     and recalled_at is null and read_at is null;
  else
   update public.konsoliss_sourcing_messages set body='Message recalled',recalled_at=coalesce(recalled_at,statement_timestamp())
    where request_id=p_thread and id=any(p_ids) and sender_id=u;
  end if;
 end if;
 get diagnostics affected=row_count;
 if p_action='recall' and affected<>1 then raise exception 'Message unavailable' using errcode='42501';end if;
 return affected;
end $$;
create function public.konsoliss_chat_action(p_kind text,p_thread uuid,p_action text,p_ids uuid[])
returns integer language sql security invoker set search_path='' as $$
 select private.konsoliss_chat_action(p_kind,p_thread,p_action,p_ids)
$$;
revoke all on function public.konsoliss_chat_action(text,uuid,text,uuid[]),private.konsoliss_chat_action(text,uuid,text,uuid[]),
 public.konsoliss_quoted_message(uuid,uuid,text,uuid),private.konsoliss_quoted_message(uuid,uuid,text,uuid) from public,anon,service_role;
grant execute on function public.konsoliss_chat_action(text,uuid,text,uuid[]),private.konsoliss_chat_action(text,uuid,text,uuid[]),
 public.konsoliss_quoted_message(uuid,uuid,text,uuid),private.konsoliss_quoted_message(uuid,uuid,text,uuid) to authenticated;
