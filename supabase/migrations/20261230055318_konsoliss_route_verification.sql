create function public.konsoliss_review_route(p_code text,p_verified boolean,p_expected timestamptz,p_evidence text)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if actor is null or not exists(select from public.wantiss_admin_staff where user_id=actor and status='active' and role='super_admin')
 then raise exception 'STAFF_REQUIRED' using errcode='42501';end if;
 if p_verified is null or length(trim(coalesce(p_evidence,''))) not between 5 and 500
 then raise exception 'EVIDENCE_REQUIRED' using errcode='22023';end if;
 update public.konsoliss_booking_routes set service_verified=p_verified,updated_at=clock_timestamp()
 where code=p_code and updated_at=p_expected and service_verified<>p_verified and not checkout_enabled;
 if not found then raise exception 'RELOAD_ROUTE' using errcode='40001';end if;
 insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload)
 values(actor,'route.verification','route',p_code,jsonb_build_object('verified',p_verified,'evidence',trim(p_evidence)));
 return p_verified;
end $$;
revoke all on function public.konsoliss_review_route(text,boolean,timestamptz,text) from public,anon,service_role;
grant execute on function public.konsoliss_review_route(text,boolean,timestamptz,text) to authenticated;
