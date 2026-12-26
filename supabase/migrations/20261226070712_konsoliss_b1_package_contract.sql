-- B1 package contract: decimal normalization, explicit units and replay integrity.
-- Quotation only: no payment, capacity or route activation.
alter table public.konsoliss_booking_quotes add column battery_subtype text check(battery_subtype in ('installed','loose'));
alter table public.konsoliss_booking_quotes add column request_payload jsonb;
-- Internal request primitive retains existing audit and tariff snapshot behavior.
alter function public.konsoliss_booking_request(uuid,text,numeric,numeric,integer,text,text,numeric,text,jsonb) rename to konsoliss_booking_request_internal_b1;
revoke all on function public.konsoliss_booking_request_internal_b1(uuid,text,numeric,numeric,integer,text,text,numeric,text,jsonb) from public,anon,authenticated,service_role;

create function public.konsoliss_normalize_booking_packages(p_packages jsonb,p_weight_known boolean)
returns jsonb language plpgsql immutable set search_path='' as $$
declare x jsonb; k text; f numeric; wf numeric; q numeric; v numeric; w numeric; l numeric; b numeric; h numeric;
 total_v numeric:=0; total_w numeric:=0; outp jsonb:='[]'::jsonb;
begin
 if p_packages is null or jsonb_typeof(p_packages)<>'array' or p_weight_known is null then raise exception 'Invalid package list' using errcode='22023';end if;
 if jsonb_array_length(p_packages)>100 then raise exception 'Too many package lines' using errcode='22023';end if;
 for x in select value from jsonb_array_elements(p_packages) loop
  if jsonb_typeof(x)<>'object' or jsonb_typeof(x->'q') is distinct from 'number' then raise exception 'Invalid package quantity' using errcode='22023';end if;
  q:=(x->>'q')::numeric;k:=x->>'kind';
  if not(q between 1 and 100000) or q<>trunc(q) then raise exception 'Invalid package quantity' using errcode='22023';end if;
  if k='dims' then
   f:=case x->>'dimension_unit' when 'cm' then .01 when 'mm' then .001 when 'm' then 1 when 'in' then .0254 when 'ft' then .3048 end;
   if f is null or jsonb_typeof(x->'l') is distinct from 'number' or jsonb_typeof(x->'w') is distinct from 'number' or jsonb_typeof(x->'h') is distinct from 'number' then raise exception 'Explicit dimensions and units required' using errcode='22023';end if;
   l:=(x->>'l')::numeric;b:=(x->>'w')::numeric;h:=(x->>'h')::numeric;
   if not(l>0 and b>0 and h>0 and l*f<=100 and b*f<=100 and h*f<=100) then raise exception 'Each dimension must be positive and within technical bounds' using errcode='22023';end if;
   v:=l*b*h*f*f*f;
  elsif k='cbm' then
   if jsonb_typeof(x->'v') is distinct from 'number' then raise exception 'CBM per box required' using errcode='22023';end if;
   v:=(x->>'v')::numeric;
  else raise exception 'Invalid package measurement method' using errcode='22023';end if;
  if not(v>0 and v*q<=68) then raise exception 'Invalid package volume' using errcode='22023';end if;
  w:=null;
  if p_weight_known then
   wf:=case x->>'weight_unit' when 'kg' then 1 when 'lb' then .45359237 end;
   if wf is null or jsonb_typeof(x->'weight') is distinct from 'number' then raise exception 'Explicit weight and unit required' using errcode='22023';end if;
   w:=(x->>'weight')::numeric*wf;
   if not(w>0 and w*q<=80000) then raise exception 'Invalid package weight' using errcode='22023';end if;
  end if;
  total_v:=total_v+v*q;total_w:=total_w+coalesce(w*q,0);
  outp:=outp||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('kind',k,'q',q,'dimension_unit',case when k='dims' then x->>'dimension_unit' end,'l',case when k='dims' then l end,'w',case when k='dims' then b end,'h',case when k='dims' then h end,'v',case when k='cbm' then v end,'weight',case when p_weight_known then x->'weight' end,'weight_unit',case when p_weight_known then x->>'weight_unit' end,'normalized_cbm',v*q,'normalized_kg',w*q)));
 end loop;
 if total_v>68 or total_w>80000 then raise exception 'Package totals outside technical bounds' using errcode='22023';end if;
 return jsonb_build_object('packages',outp,'cbm',round(total_v,6),'kg',case when p_weight_known then round(total_w,4) end);
end $$;
revoke all on function public.konsoliss_normalize_booking_packages(jsonb,boolean) from public,anon,authenticated;
create function public.konsoliss_booking_request_v2(p_key uuid,p_route text,p_cbm numeric,p_weight numeric,p_containers integer,p_category text,p_description text,p_value numeric,p_address text,p_packages jsonb,p_battery text)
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
 result:=public.konsoliss_booking_request_internal_b1(p_key,p_route,v,w,p_containers,p_category,p_description,value_cents,canonical->>'address',n->'packages');
 update public.konsoliss_booking_quotes set battery_subtype=p_battery,request_payload=canonical where id=(result->>'id')::uuid and customer_id=actor;
 return result;
end $$;
revoke all on function public.konsoliss_booking_request_v2(uuid,text,numeric,numeric,integer,text,text,numeric,text,jsonb,text) from public,anon;
grant execute on function public.konsoliss_booking_request_v2(uuid,text,numeric,numeric,integer,text,text,numeric,text,jsonb,text) to authenticated;
-- Legacy clients must not bypass validation; explicit package units or battery subtype require v2.
create function public.konsoliss_booking_request(p_key uuid,p_route text,p_cbm numeric,p_weight numeric,p_containers integer,p_category text,p_description text,p_value numeric,p_address text,p_packages jsonb default '[]'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$
 select public.konsoliss_booking_request_v2(p_key,p_route,p_cbm,p_weight,p_containers,p_category,p_description,p_value,p_address,p_packages,null);
$$;
revoke all on function public.konsoliss_booking_request(uuid,text,numeric,numeric,integer,text,text,numeric,text,jsonb) from public,anon;
grant execute on function public.konsoliss_booking_request(uuid,text,numeric,numeric,integer,text,text,numeric,text,jsonb) to authenticated;
