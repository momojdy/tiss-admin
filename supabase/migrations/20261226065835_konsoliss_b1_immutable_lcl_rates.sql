-- B1: immutable LCL rate revisions and authoritative estimate.
-- No route verification or checkout activation.
create table public.konsoliss_lcl_rate_revisions(
 route_code text not null references public.konsoliss_booking_routes(code),
 version integer not null check(version>0),
 rate_points jsonb not null,
 above_one_usd numeric(12,2) not null check(above_one_usd>0),
 density numeric(12,4) not null check(density>0),
 max_purchase_cbm numeric(12,4) not null check(max_purchase_cbm between 0.02 and 68),
 published_at timestamptz not null default clock_timestamp(),
 published_by uuid references auth.users(id),
 primary key(route_code,version)
);
alter table public.konsoliss_lcl_rate_revisions enable row level security;
revoke all on public.konsoliss_lcl_rate_revisions from public,anon,authenticated;
-- Historical estimator used 675 beyond 1 CBM; refuse an unexpected baseline.
do $$ begin
 if exists(select 1 from public.konsoliss_booking_routes where price_published and (code<>'HT-PAP-LCL-PICKUP' or rate_version<>1 or shipping_mode<>'LCL' or rate_points is distinct from '[{"cbm":0.02,"usd":27},{"cbm":0.1,"usd":99},{"cbm":0.3,"usd":249},{"cbm":0.5,"usd":379},{"cbm":1,"usd":675}]'::jsonb)) then
  raise exception 'Unexpected published rate baseline; reconcile before migration';
 end if;
end $$;
insert into public.konsoliss_lcl_rate_revisions(route_code,version,rate_points,above_one_usd,density,max_purchase_cbm,published_at)
 select code,rate_version,rate_points,675,density_kg_per_cbm,max_purchase_cbm,updated_at from public.konsoliss_booking_routes where price_published;
create function public.konsoliss_guard_lcl_rate_revision() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Published rate revisions are immutable' using errcode='55000'; end $$;
create trigger konsoliss_lcl_rate_revision_immutable before update or delete on public.konsoliss_lcl_rate_revisions for each row execute function public.konsoliss_guard_lcl_rate_revision();
revoke all on function public.konsoliss_guard_lcl_rate_revision() from public,anon,authenticated;
create function public.konsoliss_admin_publish_lcl_rate(p_route text,p_expected_version integer,p_points jsonb,p_above_one_usd numeric,p_density numeric,p_max_cbm numeric,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid()); r public.konsoliss_booking_routes%rowtype; point jsonb; vol numeric; usd numeric; prev_v numeric:=0; prev_p numeric:=0; n integer:=0; new_version integer;
begin
 if actor is null or not exists(select 1 from public.wantiss_admin_staff where user_id=actor and status='active' and role='super_admin') then raise exception 'Super Admin required' using errcode='42501';end if;
 if p_points is null or jsonb_typeof(p_points)<>'array' or length(trim(coalesce(p_reason,''))) not between 5 and 1000
 or p_above_one_usd is null or not(p_above_one_usd between 0.01 and 10000) or scale(p_above_one_usd)>2
 or p_density is null or not(p_density between 1 and 100000) or scale(p_density)>4
 or p_max_cbm is null or not(p_max_cbm between 0.02 and 68) or scale(p_max_cbm)>4 then raise exception 'Invalid rate configuration' using errcode='22023';end if;
 if jsonb_array_length(p_points) not between 2 and 20 then raise exception 'Invalid tariff points' using errcode='22023';end if;
 for point in select value from jsonb_array_elements(p_points) loop
  if jsonb_typeof(point->'cbm') is distinct from 'number' or jsonb_typeof(point->'usd') is distinct from 'number' then raise exception 'Numeric tariff points required' using errcode='22023';end if;
  vol:=(point->>'cbm')::numeric;usd:=(point->>'usd')::numeric;n:=n+1;
  if vol<=prev_v or vol>1 or scale(vol)>4 or usd<=prev_p or usd>10000 or scale(usd)>2 or (n=1 and vol<>0.02) then raise exception 'Invalid tariff point order or precision' using errcode='22023';end if;
  prev_v:=vol;prev_p:=usd;
 end loop;
 if prev_v<>1 then raise exception 'Tariff must end at one CBM' using errcode='22023';end if;
 select * into r from public.konsoliss_booking_routes where code=p_route for update;
 if not found or r.shipping_mode<>'LCL' then raise exception 'LCL route required' using errcode='22023';end if;
 if r.rate_version is distinct from p_expected_version then raise exception 'Rate changed; refresh before publishing' using errcode='40001';end if;
 new_version:=r.rate_version+1;
 insert into public.konsoliss_lcl_rate_revisions(route_code,version,rate_points,above_one_usd,density,max_purchase_cbm,published_by) values(r.code,new_version,p_points,p_above_one_usd,p_density,p_max_cbm,actor);
 update public.konsoliss_booking_routes set rate_version=new_version,rate_points=p_points,density_kg_per_cbm=p_density,max_purchase_cbm=p_max_cbm,price_published=true,updated_at=clock_timestamp() where code=r.code;
 insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload) values(actor,'rate.publish','route',r.code,jsonb_build_object('version',new_version,'reason',trim(p_reason)));
 return jsonb_build_object('route',r.code,'version',new_version,'checkout_enabled',r.checkout_enabled);
end $$;
revoke all on function public.konsoliss_admin_publish_lcl_rate(text,integer,jsonb,numeric,numeric,numeric,text) from public,anon;
grant execute on function public.konsoliss_admin_publish_lcl_rate(text,integer,jsonb,numeric,numeric,numeric,text) to authenticated;
create or replace function public.konsoliss_booking_config() returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('code',code,'country',country,'region',region,'mode',shipping_mode,'delivery',delivery,'requests_enabled',requests_enabled,'service_verified',service_verified,'checkout_enabled',checkout_enabled,'price_published',price_published,'density',density_kg_per_cbm,'rate_version',rate_version,'max_cbm',max_purchase_cbm) order by code),'[]'::jsonb)
 from public.konsoliss_booking_routes where requests_enabled;
$$;
create or replace function public.konsoliss_booking_estimate(p_route_code text,p_cbm numeric,p_weight_kg numeric default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r public.konsoliss_booking_routes%rowtype; t public.konsoliss_lcl_rate_revisions%rowtype; v numeric; base numeric; amt numeric; i integer; first_v numeric; first_p numeric; second_v numeric; second_p numeric;
begin
 select * into r from public.konsoliss_booking_routes where code=p_route_code and requests_enabled;
 if not found then return jsonb_build_object('status','unavailable');end if;
 if r.shipping_mode<>'LCL' or not r.price_published then return jsonb_build_object('status','manual');end if;
 select * into t from public.konsoliss_lcl_rate_revisions where route_code=r.code and version=r.rate_version;
 if not found then return jsonb_build_object('status','manual');end if;
 if p_cbm is null or not(p_cbm between 0.02 and t.max_purchase_cbm) or (p_weight_kg is not null and not(p_weight_kg>0 and p_weight_kg<=80000)) then return jsonb_build_object('status','invalid');end if;
 v:=greatest(p_cbm,coalesce(p_weight_kg/t.density,0));
 first_v:=(t.rate_points->0->>'cbm')::numeric;first_p:=(t.rate_points->0->>'usd')::numeric;
 for i in 1..jsonb_array_length(t.rate_points)-1 loop
  second_v:=(t.rate_points->i->>'cbm')::numeric;second_p:=(t.rate_points->i->>'usd')::numeric;
  if base is null and p_cbm<=second_v then base:=first_p+(p_cbm-first_v)*(second_p-first_p)/(second_v-first_v);end if;
  if amt is null and v<=second_v then amt:=first_p+(v-first_v)*(second_p-first_p)/(second_v-first_v);end if;
  first_v:=second_v;first_p:=second_p;
 end loop;
 base:=coalesce(base,first_p+(p_cbm-first_v)*t.above_one_usd);
 amt:=coalesce(amt,first_p+(v-first_v)*t.above_one_usd);
 if round(amt*100)>2147483647 then return jsonb_build_object('status','manual');end if;
 return jsonb_build_object('status','estimate_only','route',r.code,'version',t.version,'cbm',p_cbm,'chargeable_cbm',round(v,6),'base_cents',round(base*100)::integer,'weight_cents',greatest(0,round(amt*100)::integer-round(base*100)::integer),'total_cents',round(amt*100)::integer,'checkout_enabled',false);
end $$;
