-- Retain the existing quotation implementation and the original signature for legacy callers.
-- New Admin Buy for Me offers pin the rate revision reviewed by staff.
create function public.konsoliss_sourcing_offer(
 p_request uuid,p_revision integer,p_title text,p_lines jsonb,p_domestic integer,p_fee integer,
 p_fx text,p_verification text,p_expiry timestamptz,p_pricing_revision integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_current integer; v_offer jsonb;
begin
 if not konsoliss_sourcing_private.is_staff() then raise exception 'FORBIDDEN' using errcode='42501';end if;
 -- Match the request lock order of the existing quote writer. set_pricing takes FOR UPDATE.
 perform 1 from public.konsoliss_sourcing_requests where id=p_request and kind='buy' for update;
 if not found then raise exception 'REQUEST_UNAVAILABLE' using errcode='P0002';end if;
 select revision into v_current from public.konsoliss_sourcing_pricing where id=true for share;
 if not found or v_current is distinct from p_pricing_revision then
  raise exception 'PRICING_CHANGED' using errcode='40001';
 end if;
 v_offer:=konsoliss_sourcing_private.offer(p_request,p_revision,p_title,p_lines,p_domestic,p_fee,p_fx,p_verification,p_expiry);
 -- Use the authoritative fee. A mismatch rolls back the entire write including the customer notice.
 if (v_offer->>'pricing_revision')::integer is distinct from v_current
  or (v_offer->>'service_usd_cents')::integer is distinct from p_fee then
  raise exception 'REVIEWED_FEE_CHANGED' using errcode='40001';
 end if;
 return v_offer;
end $$;
revoke all on function public.konsoliss_sourcing_offer(uuid,integer,text,jsonb,integer,integer,text,text,timestamptz,integer)
 from public,anon,authenticated,service_role;
grant execute on function public.konsoliss_sourcing_offer(uuid,integer,text,jsonb,integer,integer,text,text,timestamptz,integer)
 to authenticated;
notify pgrst,'reload schema';
