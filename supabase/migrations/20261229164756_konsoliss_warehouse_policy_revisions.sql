-- Admin-only revision tokens and compare-and-set writes. Preserve existing RPCs for older clients.
set local lock_timeout='2s';
do $patch$
declare
 body text:=pg_get_functiondef('public.konsoliss_warehouse_list(boolean,integer,integer)'::regprocedure);
 old_storage text:=$a$'free_days',45) into storage_policy$a$;
 old_returns text:=$b$'code_hours',code_hours) else$b$;
begin
 if array_length(string_to_array(body,old_storage),1) is distinct from 2 or
    array_length(string_to_array(body,old_returns),1) is distinct from 2 then
  raise exception 'Warehouse projection changed. Review policy fields before applying.';
 end if;
 body:=replace(body,old_storage,$a$'free_days',45) || case when p_admin then jsonb_build_object('revision',id) else '{}'::jsonb end into storage_policy$a$);
 body:=replace(body,old_returns,$b$'code_hours',code_hours,'revision',updated_at) else$b$);
 execute body;
end $patch$;

-- Repeating the same settings must not close open storage periods or restart a partial day.
do $patch$
declare
 body text:=pg_get_functiondef('public.konsoliss_warehouse_configure_storage(boolean,numeric,integer,text)'::regprocedure);
 anchor text:=$a$perform pg_advisory_xact_lock(hashtextextended('konsoliss-storage-policy',0));$a$;
begin
 if array_length(string_to_array(body,anchor),1) is distinct from 2 or strpos(body,'declare cfg uuid;')=0 then
  raise exception 'Storage policy writer changed. Review locking before applying.';
 end if;
 execute replace(body,anchor,anchor||$b$
 select id into cfg from private.konsoliss_warehouse_storage_policies
  where active and enabled=p_enabled and rate_cents_cbm_day=p_rate_cents and minimum_cents_day=p_minimum_cents;
 if found then return cfg;end if;$b$);
end $patch$;

create function public.konsoliss_warehouse_configure_storage(
 p_enabled boolean,p_rate_cents numeric,p_minimum_cents integer,p_reason text,p_expected_revision uuid
) returns uuid language plpgsql security definer set search_path='' as $$
declare active_id uuid;
begin
 if not private.konsoliss_warehouse_staff() then raise exception 'STAFF_REQUIRED' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('konsoliss-storage-policy',0));
 select id into active_id from private.konsoliss_warehouse_storage_policies where active for update;
 if not found or p_expected_revision is distinct from active_id then
  raise exception 'STORAGE_POLICY_CHANGED' using errcode='40001';
 end if;
 return public.konsoliss_warehouse_configure_storage(p_enabled,p_rate_cents,p_minimum_cents,p_reason);
end $$;

create function public.konsoliss_warehouse_configure_returns(
 p_arranged_enabled boolean,p_pickup_hours text,p_pickup_contact text,p_code_hours integer,p_reason text,p_expected_revision timestamptz
) returns void language plpgsql security definer set search_path='' as $$
declare current_revision timestamptz;
begin
 if not private.konsoliss_warehouse_staff() then raise exception 'STAFF_REQUIRED' using errcode='42501';end if;
 select updated_at into current_revision from private.konsoliss_return_policy where singleton for update;
 if not found or current_revision is null or current_revision is distinct from p_expected_revision then
  raise exception 'RETURN_POLICY_CHANGED' using errcode='40001';
 end if;
 perform public.konsoliss_warehouse_configure_returns(p_arranged_enabled,p_pickup_hours,p_pickup_contact,p_code_hours,p_reason);
end $$;
revoke all on function public.konsoliss_warehouse_configure_storage(boolean,numeric,integer,text,uuid),
 public.konsoliss_warehouse_configure_returns(boolean,text,text,integer,text,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.konsoliss_warehouse_configure_storage(boolean,numeric,integer,text,uuid),
 public.konsoliss_warehouse_configure_returns(boolean,text,text,integer,text,timestamptz) to authenticated;
notify pgrst,'reload schema';
