-- Checkout presentation contract. Read only; never creates a quote, order, hold or payment.
create function public.konsoliss_checkout_preview(
 p_route text,p_cbm numeric,p_weight numeric,p_containers integer,p_category text,
 p_battery text,p_value numeric,p_description text,p_address text,p_packages jsonb,
 p_expected_version integer,p_expected_cents integer
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid:=(select auth.uid()); r public.konsoliss_booking_routes%rowtype; j jsonb; e jsonb; bal numeric; access_state text;
begin
 if a is null then raise exception 'Sign in required' using errcode='28000';end if;
 j:=public.konsoliss_booking_preflight(p_route,p_cbm,p_weight,p_containers,p_category,p_battery,p_value,p_description,p_address,p_packages);
 if j->>'decision' is distinct from 'standard_priced' then raise exception 'Shipment is not eligible for standard checkout' using errcode='22023';end if;
 e:=j->'estimate';
 if (e->>'version')::int is distinct from p_expected_version or (e->>'total_cents')::int is distinct from p_expected_cents then raise exception 'Freight price changed. Review booking again.' using errcode='40001';end if;
 select * into r from public.konsoliss_booking_routes where code=p_route;
 select balance into bal from public.wallets where user_id=a;
 access_state:=private.wallet_account_access(a);
 return jsonb_build_object('mode','preview','route',r.code,'country',r.country,'region',r.region,'delivery',r.delivery,
 'rate_version',r.rate_version,'physical_cbm',j->'physical_cbm','weight_kg',j->'weight_kg','included_kg',round((j->>'physical_cbm')::numeric*r.density_kg_per_cbm,4),
 'chargeable_cbm',e->'chargeable_cbm','base_cents',e->'base_cents','weight_cents',e->'weight_cents','total_cents',e->'total_cents','currency','USD',
 'wallet',jsonb_build_object('exists',bal is not null,'balance_cents',case when bal::text not in ('NaN','Infinity','-Infinity') and bal>=0 then round(bal*100) end,'active',access_state='active'),
 'service_verified',r.service_verified,'checkout_ready',false,'terms_ready',false,'capacity_reserved',false,'payment_taken',false,'booking_created',false);
end $$;
revoke all on function public.konsoliss_checkout_preview(text,numeric,numeric,integer,text,text,numeric,text,text,jsonb,integer,integer) from public,anon;
grant execute on function public.konsoliss_checkout_preview(text,numeric,numeric,integer,text,text,numeric,text,text,jsonb,integer,integer) to authenticated;
