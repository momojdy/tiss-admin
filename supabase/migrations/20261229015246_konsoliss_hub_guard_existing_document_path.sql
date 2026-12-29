-- Generated storage_path is evaluated after BEFORE UPDATE; use the immutable existing path.
create or replace function private.konsoliss_hub_document_guard()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.published and not old.published then
 if not exists(select 1 from storage.objects o where o.bucket_id='konsoliss-hub-documents' and o.name=old.storage_path) then raise exception 'Upload a private PDF before publication' using errcode='22023';end if;
 insert into public.notifications(user_id,title,body,read,feature_name,notification_type,destination,metadata)
 values(new.customer_id,'Konsoliss document available',new.title,false,'Konsoliss','konsoliss_hub_document','konsoliss',jsonb_build_object('konsoliss_document_id',new.id));
 end if;
 return new;
end $$;
revoke all on function private.konsoliss_hub_document_guard() from public,anon,authenticated;
