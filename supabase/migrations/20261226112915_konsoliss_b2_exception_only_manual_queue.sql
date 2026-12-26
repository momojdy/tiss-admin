-- Automation-first: only FCL or specialist cargo may create manual quotes. Existing exact replays preserved.
create or replace function public.konsoliss_booking_request_v2(p_key uuid,p_route text,p_cbm numeric,p_weight numeric,p_containers integer,p_category text,p_description text,p_value numeric,p_address text,p_packages jsonb,p_battery text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); r public.konsoliss_booking_routes%rowtype; existing public.konsoliss_booking_quotes%rowtype; n jsonb; canonical jsonb; result jsonb; v numeric; w numeric; value_cents numeric;
begin
 if actor is null then raise exception 'Sign in required' using errcode='28000';end if;
 if p_key is null or p_category is null or p_category not in ('unknown','general','electronics','battery','special') then raise exception 'Invalid request' using errcode='22023';end if;
 if (p_category='battery' and (p_battery is null or p_battery not in ('installed','loose'))) or (p_category<>'battery' and p_battery is not null) then raise exception 'Battery subtype required; damaged or recalled batteries are not accepted' using errcode='22023';end if;
 if p_value is not null and not(p_value between 0 and 100000000) then raise exception 'Invalid merchandise value' using errcode='22023';end if;
 value_cents:=round(p_value,2);
 if length(coalesce(p_description,''))>10000 or length(coalesce(p_address,''))>4000 then raise exception 'Request text too long' using errcode='22023';end if;
 select * into r from public.konsoliss_booking_routes where code=p_route for share;
 if not found then raise exception 'Unknown route' using errcode='22023';end if;
 n:=public.konsoliss_normalize_booking_packages(p_packages,p_weight is not null);
 if r.shipping_mode='LCL' then
  if p_containers is not null or p_cbm is null or not(p_cbm between .02 and 68) or (p_weight is not null and not(p_weight>0 and p_weight<=80000)) then raise exception 'Invalid LCL volume or weight' using errcode='22023';end if;
  v:=round(p_cbm,6);w:=round(p_weight,4);
  if w=0 then raise exception 'Weight rounds to zero' using errcode='22023';end if;
  if jsonb_array_length(p_packages)>0 then
   if v is distinct from (n->>'cbm')::numeric or w is distinct from (n->>'kg')::numeric then raise exception 'Package totals do not match independently calculated measurements' using errcode='22023';end if;
   v:=(n->>'cbm')::numeric;w:=(n->>'kg')::numeric;
  end if;
  if v>r.max_purchase_cbm then raise exception 'Route purchase limit exceeded' using errcode='22023';end if;
 else
  if p_containers is null or p_containers not between 1 and 100 or p_cbm is not null or p_weight is not null or jsonb_array_length(p_packages)>0 then raise exception 'FCL cannot include hidden LCL measurements' using errcode='22023';end if;
 end if;
 if r.delivery='door' and length(trim(coalesce(p_address,'')))<8 then raise exception 'Destination address required' using errcode='22023';end if;
 canonical:=jsonb_build_object('route',p_route,'cbm',v,'kg',w,'containers',p_containers,'category',p_category,'battery',p_battery,'description',nullif(trim(p_description),''),'value',value_cents,'address',case when r.delivery='door' then nullif(trim(p_address),'') end,'packages',n->'packages');
 perform pg_advisory_xact_lock(hashtextextended('konsoliss.booking_request:'||actor::text||':'||p_key::text,0));
 select * into existing from public.konsoliss_booking_quotes where customer_id=actor and request_key=p_key;
 if found then
  if existing.request_payload is distinct from canonical then raise exception 'Request identifier already used for different or legacy shipment details' using errcode='22023';end if;
  return jsonb_build_object('id',existing.id,'status',existing.status,'reused',true,'checkout_enabled',false);
 end if;
 if not r.requests_enabled then raise exception 'Route not accepting requests' using errcode='22023';end if;
 if r.shipping_mode='LCL' and p_category not in ('battery','special') then raise exception 'Standard shared-space bookings cannot enter the manual review queue' using errcode='22023';end if;
 result:=public.konsoliss_booking_request_internal_b1(p_key,p_route,v,w,p_containers,p_category,p_description,value_cents,canonical->>'address',n->'packages');
 update public.konsoliss_booking_quotes set battery_subtype=p_battery,request_payload=canonical where id=(result->>'id')::uuid and customer_id=actor;
 return result;
end $$;
-- B2: server-side booking preflight; no payment, reservation or terms acceptance.
-- Existing route checkout lock remains intact.
create or replace function public.konsoliss_booking_preflight(
 p_route text,p_cbm numeric,p_weight numeric,p_containers integer,p_category text,
 p_battery text,p_value numeric,p_description text,p_address text,p_packages jsonb
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 r public.konsoliss_booking_routes%rowtype;
 n jsonb; e jsonb; v numeric; w numeric; decision text; reasons text[]:=array[]::text[];
begin
 if (select auth.uid()) is null then raise exception 'Sign in required' using errcode='28000';end if;
 select * into r from public.konsoliss_booking_routes where code=p_route;
 if not found or not r.requests_enabled then
  return jsonb_build_object('decision','unavailable','reasons',jsonb_build_array('route_unavailable'),'checkout_ready',false);
 end if;
 if p_category is null or p_category not in ('unknown','general','electronics','battery','special')
 or (p_category<>'battery' and p_battery is not null)
 or (p_value is not null and not(p_value between 0 and 100000000))
 or length(coalesce(p_description,''))>10000 or length(coalesce(p_address,''))>4000 then
  return jsonb_build_object('decision','needs_information','reasons',jsonb_build_array('invalid_declaration'),'checkout_ready',false);
 end if;
 if p_category='battery' and p_battery in ('damaged','recalled') then
  return jsonb_build_object('decision','unavailable','reasons',jsonb_build_array('unsupported_battery'),'checkout_ready',false);
 end if;
 if p_category='battery' and (p_battery is null or p_battery not in ('installed','loose')) then
  return jsonb_build_object('decision','needs_information','reasons',jsonb_build_array('battery_subtype_required'),'checkout_ready',false);
 end if;
 if r.delivery='door' and length(trim(coalesce(p_address,'')))<8 then
  return jsonb_build_object('decision','needs_information','reasons',jsonb_build_array('address_required'),'checkout_ready',false);
 end if;
 begin
  n:=public.konsoliss_normalize_booking_packages(p_packages,p_weight is not null);
  if r.shipping_mode='LCL' then
   if p_containers is not null or p_cbm is null or not(p_cbm between .02 and least(r.max_purchase_cbm,68))
    or (p_weight is not null and not(p_weight>0 and p_weight<=80000)) then raise exception 'Invalid LCL measurements' using errcode='22023';end if;
   v:=round(p_cbm,6);w:=round(p_weight,4);
   if w=0 or (jsonb_array_length(p_packages)>0 and (v is distinct from (n->>'cbm')::numeric or w is distinct from (n->>'kg')::numeric)) then
    raise exception 'Invalid normalized measurements' using errcode='22023';
   end if;
  else
   if p_containers is null or p_containers not between 1 and 100 or p_cbm is not null or p_weight is not null or jsonb_array_length(p_packages)>0 then
    raise exception 'Invalid FCL measurements' using errcode='22023';
   end if;
  end if;
 exception when invalid_parameter_value or numeric_value_out_of_range then
  return jsonb_build_object('decision','needs_information','reasons',jsonb_build_array('invalid_measurements'),'checkout_ready',false);
 end;
 e:=public.konsoliss_booking_estimate(r.code,v,w);
 if r.shipping_mode='FCL' then reasons:=array_append(reasons,'carrier_rate_required');end if;
 if p_category in ('battery','special') then reasons:=array_append(reasons,'specialist_cargo_review');end if;
 if r.shipping_mode='LCL' and e->>'status' is distinct from 'estimate_only' then
  if p_category not in ('battery','special') then return jsonb_build_object('decision','unavailable','reasons',jsonb_build_array('published_rate_required'),'checkout_ready',false);end if;
  reasons:=array_append(reasons,'published_rate_required');
 end if;
 if cardinality(reasons)>0 then decision:='specialist_review';
 else
  -- A priced standard shipment is NOT a contract or evidence of fulfillable capacity.
  decision:='standard_priced';
  reasons:=array_append(reasons,'binding_terms_and_capacity_pending');
 end if;
 if not r.service_verified then reasons:=array_append(reasons,'service_verification_pending');end if;
 if not r.checkout_enabled then reasons:=array_append(reasons,'checkout_disabled');end if;
 return jsonb_build_object('decision',decision,'reasons',to_jsonb(reasons),'route',r.code,'rate_version',r.rate_version,
  'estimate',e,'physical_cbm',v,'weight_kg',w,'checkout_ready',false,'space_reserved',false,'payment_taken',false);
end $$;
revoke all on function public.konsoliss_booking_preflight(text,numeric,numeric,integer,text,text,numeric,text,text,jsonb) from public,anon;
grant execute on function public.konsoliss_booking_preflight(text,numeric,numeric,integer,text,text,numeric,text,text,jsonb) to authenticated;
