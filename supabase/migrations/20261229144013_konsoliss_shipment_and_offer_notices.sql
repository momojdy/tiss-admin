-- Exact sourcing offer and container references. No changes to payment state or dispatch configuration.
-- Retain compatibility with existing notices containing only a request_id.
do $patch$
declare src text:=pg_get_functiondef('private.konsoliss_record_notice()'::regprocedure);
before_text text:=$before$details:=jsonb_build_object('request_id',new.request_id);$before$;
after_text text:=$after$details:=jsonb_build_object('request_id',new.request_id);
  if tg_table_name='konsoliss_sourcing_offers' then details:=details||jsonb_build_object('offer_id',new.id);end if;$after$;
begin
 if array_length(string_to_array(src,before_text),1) is distinct from 2 then raise exception 'Unexpected function definition for private.konsoliss_record_notice()';end if;
 execute replace(src,before_text,after_text);
end $patch$;

-- Notification owner updates are intended for read receipts. Do not accept a client rewrite
-- of an existing target or a conversion of another notification into a Konsoliss target.
create function private.konsoliss_guard_notice_target() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if current_user in ('anon','authenticated') and
   (to_jsonb(new)-'read'-'updated_at') is distinct from (to_jsonb(old)-'read'-'updated_at') then
   raise exception 'Notification content is server managed' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function private.konsoliss_guard_notice_target() from public,anon,authenticated,service_role;
create trigger konsoliss_guard_notice_target before update on public.notifications for each row
 when (lower(old.feature_name)='konsoliss' or lower(new.feature_name)='konsoliss'
  or old.destination='konsoliss' or new.destination='konsoliss'
  or left(old.notification_type,10)='konsoliss_' or left(new.notification_type,10)='konsoliss_')
 execute function private.konsoliss_guard_notice_target();

create function private.konsoliss_shipment_text(p_event text,p_locale text) returns jsonb
language sql immutable set search_path='' as $$
 select jsonb_build_array('Konsoliss',coalesce(
  $copy${
  "filled": {
    "en": "Your container has finished loading.",
    "fr": "Le chargement de votre conteneur est terminé.",
    "ht": "Yo fin chaje kontenè w la.",
    "es": "La carga de tu contenedor ha finalizado.",
    "zh-Hans": "您的集装箱已装载完毕。"
  },
  "departed": {
    "en": "Your container has departed.",
    "fr": "Votre conteneur est parti.",
    "ht": "Kontenè w la pati.",
    "es": "Tu contenedor ha salido.",
    "zh-Hans": "您的集装箱已发运。"
  },
  "arrived": {
    "en": "Your container has arrived. Check shipment tracking for the latest status.",
    "fr": "Votre conteneur est arrivé. Consultez le suivi de votre envoi.",
    "ht": "Kontenè w la rive. Gade dènye nouvèl yo nan swivi chajman an.",
    "es": "Tu contenedor ha llegado. Consulta el seguimiento de tu envío.",
    "zh-Hans": "您的集装箱已抵达。请查看最新货运进度。"
  }
}$copy$::jsonb -> p_event ->> p_locale,
  private.konsoliss_notice_text('generic',p_locale)->>1))
$$;
revoke all on function private.konsoliss_shipment_text(text,text) from public,anon,authenticated,service_role;

-- The existing lifecycle guard permits each transition only once and locks sealed assignments.
-- Zero and inactive assignments do not represent cargo aboard the container.
create function private.konsoliss_shipment_notice() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into public.notifications(user_id,title,body,read,feature_name,notification_type,destination,metadata)
 select a.user_id,'Konsoliss',private.konsoliss_shipment_text(new.status,private.konsoliss_notice_locale(a.user_id))->>1,
 false,'Konsoliss','konsoliss_shipment_status','konsoliss',jsonb_build_object('container_id',new.id,'event',new.status)
 from public.konsoliss_container_assignments a
 join public.profiles p on p.id=a.user_id
 where a.container_id=new.id and a.is_current and a.loaded_cbm>0;
 return new;
end $$;
revoke all on function private.konsoliss_shipment_notice() from public,anon,authenticated,service_role;
create trigger konsoliss_shipment_notice after update of status on public.konsoliss_containers for each row
 when(old.status is distinct from new.status and new.status in ('filled','departed','arrived'))
 execute function private.konsoliss_shipment_notice();

do $patch$
declare src text:=pg_get_functiondef('private.konsoliss_push_text(uuid,text,text)'::regprocedure);
before_text text:=$before$if p_kind='konsoliss_warehouse_status' then$before$;
after_text text:=$after$if p_kind='konsoliss_shipment_status' then
   msg:=private.konsoliss_shipment_text(p_event,l);
 elsif p_kind='konsoliss_warehouse_status' then$after$;
begin
 if array_length(string_to_array(src,before_text),1) is distinct from 2 then raise exception 'Unexpected function definition for private.konsoliss_push_text(uuid,text,text)';end if;
 execute replace(src,before_text,after_text);
end $patch$;

-- Keep the shared worker, binding checks and notification preferences unchanged.
do $patch$
declare src text:=pg_get_functiondef('private.goodies_push_allowed(public.notifications)'::regprocedure);
before_text text:=$before$'konsoliss_booking_status','konsoliss_quote_status') then$before$;
after_text text:=$after$'konsoliss_booking_status','konsoliss_quote_status','konsoliss_shipment_status') then$after$;
begin
 if array_length(string_to_array(src,before_text),1) is distinct from 2 then raise exception 'Unexpected function definition for private.goodies_push_allowed(public.notifications)';end if;
 execute replace(src,before_text,after_text);
end $patch$;

do $patch$
declare src text:=pg_get_functiondef('private.goodies_push_allowed(public.notifications)'::regprocedure);
before_text text:=$before$when 'konsoliss_booking_status' then exists$before$;
after_text text:=$after$when 'konsoliss_shipment_status' then n.metadata->>'event' in ('filled','departed','arrived')
      and exists(select 1 from public.konsoliss_container_assignments a
       where a.user_id=n.user_id and a.container_id=(n.metadata->>'container_id')::uuid and a.is_current and a.loaded_cbm>0)
    when 'konsoliss_sourcing_updated' then exists(
      select 1 from public.konsoliss_sourcing_requests r
       where r.id=(n.metadata->>'request_id')::uuid and r.customer_id=n.user_id
        and (not(n.metadata ? 'offer_id') or exists(select 1 from public.konsoliss_sourcing_offers o
          where o.id=(n.metadata->>'offer_id')::uuid and o.request_id=r.id and o.withdrawn_at is null and o.expires_at>now())))
    when 'konsoliss_booking_status' then exists$after$;
begin
 if array_length(string_to_array(src,before_text),1) is distinct from 2 then raise exception 'Unexpected function definition for private.goodies_push_allowed(public.notifications)';end if;
 execute replace(src,before_text,after_text);
end $patch$;
