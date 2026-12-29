-- Emit only for committed inserts or real transitions. Nothing is backfilled.
create function private.konsoliss_record_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare recipient uuid; kind text; details jsonb; lang text; message text;
begin
 if tg_table_name='konsoliss_sourcing_messages' or tg_table_name='konsoliss_sourcing_offers' then
  select customer_id into strict recipient from public.konsoliss_sourcing_requests where id=new.request_id;
  kind:=case when tg_table_name='konsoliss_sourcing_messages' then 'konsoliss_sourcing_message' else 'konsoliss_sourcing_updated' end;
  details:=jsonb_build_object('request_id',new.request_id);
 elsif tg_table_name='konsoliss_booking_quotes' then
  recipient:=new.customer_id;kind:='konsoliss_quote_status';details:=jsonb_build_object('quote_id',new.id);
 else
  recipient:=new.customer_id;kind:='konsoliss_booking_status';details:=jsonb_build_object('order_id',new.id);
 end if;
 select lower(split_part(language::text,'-',1)) into lang from public.user_settings where user_id=recipient;
 message:=(case kind
  when 'konsoliss_sourcing_message' then '{"en":"You have a new sourcing message.","fr":"Vous avez un nouveau message de sourcing.","ht":"Ou gen yon nouvo mesaj sou rechèch pwodwi a.","es":"Tienes un mensaje nuevo sobre tu solicitud.","zh":"您有一条新的采购消息。"}'
  when 'konsoliss_sourcing_updated' then '{"en":"A new quotation is ready to review.","fr":"Un nouveau devis est disponible.","ht":"Yon nouvo devis pare pou w verifye.","es":"Tienes una nueva cotización para revisar.","zh":"您有一份新报价待查看。"}'
  when 'konsoliss_quote_status' then '{"en":"Your booking quote has changed.","fr":"Votre devis de réservation a changé.","ht":"Devis rezèvasyon ou an chanje.","es":"Tu cotización de reserva ha cambiado.","zh":"您的预订报价已更新。"}'
  else '{"en":"Your booking has been updated.","fr":"Votre réservation a été mise à jour.","ht":"Rezèvasyon ou a mete ajou.","es":"Se actualizó tu reserva.","zh":"您的预订已更新。"}'
 end)::jsonb->>case when lang in ('fr','ht','es','zh') then lang else 'en' end;
 insert into public.notifications(user_id,title,body,read,feature_name,notification_type,destination,metadata)
 values(recipient,'Konsoliss',message,false,'Konsoliss',kind,'konsoliss',details);
 return new;
end $$;
revoke all on function private.konsoliss_record_notice() from public,anon,authenticated;
create trigger konsoliss_offer_notice after insert on public.konsoliss_sourcing_offers for each row execute function private.konsoliss_record_notice();
create trigger konsoliss_message_notice after insert on public.konsoliss_sourcing_messages for each row when (new.sender_kind='staff') execute function private.konsoliss_record_notice();
create trigger konsoliss_quote_notice after update of status,quote_version on public.konsoliss_booking_quotes for each row when (old.status is distinct from new.status or old.quote_version is distinct from new.quote_version) execute function private.konsoliss_record_notice();
create trigger konsoliss_booking_notice after update of status on public.konsoliss_booking_orders for each row when (old.status is distinct from new.status) execute function private.konsoliss_record_notice();
CREATE OR REPLACE FUNCTION private.goodies_push_allowed(n notifications)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare prefs jsonb;bid uuid;
begin
 if n.user_id is null then return false; end if;
 if lower(coalesce(n.feature_name,''))='konsoliss' and n.notification_type in ('konsoliss_hub_support_reply','konsoliss_hub_document','konsoliss_sourcing_updated','konsoliss_sourcing_message','konsoliss_booking_status','konsoliss_quote_status') then
  if n.destination is distinct from 'konsoliss' or not exists(select 1 from private.goodies_push_config where id and konsoliss_enabled) then return false; end if;
  select notification_preferences into prefs from public.user_settings where user_id=n.user_id;
  if coalesce(prefs->'konsoliss_push',prefs->'orders','true'::jsonb)='false'::jsonb then return false;end if;
  begin
   return case n.notification_type
    when 'konsoliss_hub_support_reply' then exists(select 1 from public.settings_support_requests where id=(n.metadata->>'konsoliss_ticket_id')::uuid and user_id=n.user_id and subject like '[Konsoliss] %')
    when 'konsoliss_hub_document' then exists(select 1 from public.konsoliss_hub_documents where id=(n.metadata->>'konsoliss_document_id')::uuid and customer_id=n.user_id and published)
    when 'konsoliss_booking_status' then exists(select 1 from public.konsoliss_booking_orders where id=(n.metadata->>'order_id')::uuid and customer_id=n.user_id)
    when 'konsoliss_quote_status' then exists(select 1 from public.konsoliss_booking_quotes where id=(n.metadata->>'quote_id')::uuid and customer_id=n.user_id)
    else exists(select 1 from public.konsoliss_sourcing_requests where id=(n.metadata->>'request_id')::uuid and customer_id=n.user_id)
   end;
  exception when invalid_text_representation then return false;
  end;
 end if;
 if lower(coalesce(n.feature_name,''))='konsoliss' then
  if not exists(select 1 from private.goodies_push_config where id and konsoliss_enabled) or n.notification_type is distinct from 'konsoliss_warehouse_status' or n.destination is distinct from 'konsoliss' or coalesce(n.metadata->>'event','') not in ('carrier_accepted','carrier_rejected','received','incoming_cancelled','service_quote','service_paid','verified','repacked','service_cancelled','service_refunded','return_quote','return_paid','return_ready','return_released','return_cancelled','staged','loaded','storage_warning','storage_due','storage_paid','storage_waived') or coalesce(n.metadata->>'piece_id','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then return false; end if;
  select notification_preferences into prefs from public.user_settings where user_id=n.user_id;
  return coalesce(prefs->'konsoliss_push',prefs->'orders','true'::jsonb)<>'false'::jsonb and exists(select 1 from public.konsoliss_consignment_pieces p where p.id=(n.metadata->>'piece_id')::uuid and p.customer_id=n.user_id);
 end if;
 if not exists(select 1 from private.goodies_push_config where id and enabled) or lower(coalesce(n.feature_name,''))<>'goodies' or n.notification_type like 'goodies_admin_%' or coalesce(n.destination,'') like 'admin%' then return false;end if;
 select notification_preferences into prefs from public.user_settings where user_id=n.user_id;
 if n.destination='goodies_courier' or n.notification_type like 'goodies_courier_%' then
  return exists(select 1 from public.goodies_courier_roster where courier_id=n.user_id and is_approved);
 end if;
 if coalesce(n.destination,'') like 'business_%' or n.notification_type like 'goodies_vendor_%' or n.notification_type like 'goodies_ingredient_%' or (n.notification_type='store_message' and n.metadata ? 'business_id') then
  if coalesce(prefs->'goodies_vendor_push','true'::jsonb)='false'::jsonb then return false;end if;
  if coalesce(n.metadata->>'business_id','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then return false;end if;
  bid:=(n.metadata->>'business_id')::uuid;
  return exists(select 1 from public.business_members where user_id=n.user_id and business_id=bid);
 end if;
 if n.notification_type in ('goodies_promo','goodies_promotion') then
  return coalesce(prefs->'goodies_promos',prefs->'promotions','true'::jsonb)<>'false'::jsonb;
 end if;
 if n.notification_type in ('goodies_order','goodies_customer_order') then
  return coalesce(prefs->'goodies_orders',prefs->'orders','true'::jsonb)<>'false'::jsonb;
 end if;
 return true;
end $function$;
CREATE OR REPLACE FUNCTION public.goodies_claim_push_deliveries(p_limit integer DEFAULT 25)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if not exists(select 1 from private.goodies_push_config where id and (enabled or konsoliss_enabled) and eas_project_id is not null) then return '[]'::jsonb;end if;
 -- A lost send response has an unknown provider outcome. Never blindly resend.
 update private.goodies_push_deliveries set status='uncertain',error_code='send_outcome_unknown',updated_at=now() where status='sending' and lease_until<now();
 update private.goodies_push_deliveries set status='ticket',lease_token=null,updated_at=now() where status='checking' and lease_until<now();
 update private.goodies_push_deliveries q set status='suppressed',lease_token=null,updated_at=now()
 where q.status in ('pending','ticket') and not exists(
  select 1 from private.wantiss_push_devices d join auth.sessions s on s.id=d.session_id join public.notifications n on n.id=q.notification_id
  join private.goodies_push_config c on c.id and (c.enabled or c.konsoliss_enabled) and c.eas_project_id=d.eas_project_id
  where d.id=q.device_id and d.binding_id=q.binding_id and d.enabled and d.user_id=n.user_id and s.user_id=d.user_id
   and (s.not_after is null or s.not_after>now()) and d.updated_at>now()-interval '90 days' and private.goodies_push_allowed(n));
 update private.goodies_push_deliveries set status='failed',error_code='delivery_expired',updated_at=now() where status in ('pending','ticket') and created_at<now()-interval '1 day';
 with picked as (
  select id from private.goodies_push_deliveries where status in ('pending','ticket') and next_attempt_at<=now()
  order by next_attempt_at,id limit least(greatest(coalesce(p_limit,25),1),100) for update skip locked
 ), claimed as (
  update private.goodies_push_deliveries q set status=case when q.status='ticket' then 'checking' else 'sending' end,
   attempts=q.attempts+case when q.status='pending' then 1 else 0 end,receipt_checks=q.receipt_checks+case when q.status='ticket' then 1 else 0 end,
   lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes',updated_at=now() from picked where q.id=picked.id returning q.*
 ) select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'lease_token',q.lease_token,'operation',case when q.status='checking' then 'receipt' else 'send' end,
    'ticket_id',q.ticket_id,'token',d.token,'project_id',d.eas_project_id,'notification_id',q.notification_id,'user_id',n.user_id,
    'feature',case when lower(n.feature_name)='konsoliss' then 'Konsoliss' else 'Goodies' end,
    'title',case when lower(n.feature_name)='konsoliss' and n.notification_type<>'konsoliss_warehouse_status' then 'Konsoliss' when lower(n.feature_name)='konsoliss' then case n.metadata->>'event' when 'carrier_accepted' then 'Konsoliss package confirmed' when 'received' then 'Package received at warehouse' when 'carrier_rejected' then 'Konsoliss package not confirmed' else 'Konsoliss package update' end else public.goodies_notification_text('lbl.notification.push.title','Goodies update',n.user_id) end,
    'body',case when lower(n.feature_name)='konsoliss' and n.notification_type<>'konsoliss_warehouse_status' then case when n.notification_type in ('konsoliss_sourcing_updated','konsoliss_sourcing_message','konsoliss_booking_status','konsoliss_quote_status') then n.body else 'Konsoliss' end when lower(n.feature_name)='konsoliss' then 'Tap to view your package in Wantiss.' else public.goodies_notification_text('lbl.notification.push.body','Open Wantiss to see your update.',n.user_id) end)), '[]'::jsonb)
 into result from claimed q join private.wantiss_push_devices d on d.id=q.device_id join public.notifications n on n.id=q.notification_id;
 return result;
end $function$;
