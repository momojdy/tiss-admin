-- Disposable source schema and exact Stayz save/review function definitions
-- read from Wantiss Supabase on 2026-12-06. This file is never a migration.
alter table public.stayz_listings
  add column type text not null default 'House',
  add column amenities jsonb not null default '[]',
  add column photos jsonb not null default '[]',
  add column overnight_price numeric not null default 0,
  add column hourly_price numeric not null default 0,
  add column day_price numeric not null default 0,
  add column extended_price numeric not null default 0,
  add column currency text not null default 'USD',
  add column tax_percent numeric not null default 0,
  add column cleaning_fee_percent numeric not null default 0;

create table public.stayz_reservations(listing_id uuid, status text, end_at timestamptz, guests integer);
create table public.stayz_notices(user_id uuid, business_id uuid, title text, body text);

create or replace function public.is_business_member(p_business uuid) returns boolean language sql stable as $$
  select exists (
    select from public.business_members where business_id = p_business and user_id = auth.uid()
  );
$$;

create or replace function public.wantiss_has_permission(p_permission text, p_min_level text)
returns boolean language sql stable as $$
  select auth.uid() = '80000000-0000-4000-8000-000000000003'
    and (p_permission,p_min_level) in (('ecosystem','view'),('ecosystem','edit'),('content.publish','manage'));
$$;

CREATE OR REPLACE FUNCTION public.stayz_save_property_base(p_id uuid, p_business uuid, p_fields jsonb, p_submit boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare lid uuid:=coalesce(p_id,gen_random_uuid()); fields jsonb; paths jsonb:=coalesce(p_fields->'photos','[]'); urls jsonb:='[]'; path text; base text;
begin
 if auth.uid() is null or not exists(select 1 from public.business_members where business_id=p_business and user_id=auth.uid() and role in ('owner','admin')) then raise exception 'Not authorized'; end if;
 if exists(select 1 from public.businesses where id=p_business and verification='restricted') then raise exception 'Business restricted'; end if;
 if p_id is not null and not exists(select 1 from public.stayz_listings where id=p_id and business_id=p_business) then raise exception 'Property unavailable'; end if;
 if p_fields is null or jsonb_typeof(p_fields)<>'object' or length(p_fields::text)>100000 then raise exception 'Invalid property'; end if;
 if length(trim(coalesce(p_fields->>'title',''))) not between 1 and 100 or length(coalesce(p_fields->>'desc',''))>4000 then raise exception 'Invalid property title or description'; end if;
 if jsonb_typeof(paths)<>'array' or jsonb_array_length(paths)>30 then raise exception 'Invalid photos'; end if;
 base:=regexp_replace(coalesce(auth.jwt()->>'iss',''),'/auth/v1/?$','');
 if base !~ '^https://[a-z0-9]+\.supabase\.co$' then raise exception 'Invalid project'; end if;
 for path in select jsonb_array_elements_text(paths) loop
   if path not like p_business::text||'/'||lid::text||'/photos/%' or not exists(select 1 from storage.objects where bucket_id='listing-photos' and name=path) then raise exception 'Invalid property photo'; end if;
   urls:=urls||jsonb_build_array(base||'/storage/v1/object/public/listing-photos/'||path);
 end loop;
 fields:=jsonb_build_object('photoPaths',paths);
 if jsonb_typeof(coalesce(p_fields->'amenities','[]'))<>'array' or jsonb_typeof(coalesce(p_fields->'blocked','[]'))<>'array' then raise exception 'Invalid amenities or calendar'; end if;
 fields:=fields||(select coalesce(jsonb_object_agg(key,value),'{}') from jsonb_each(p_fields) where key=any(array['place','address','city','country','guests','bedrooms','beds','baths','amenities','cleaning','minNights','maxNights','checkin','checkout','rules','blocked','cancel','timezone','hourlyExtensionPrice','nightExtensionPrice']));
 fields:=fields||jsonb_build_object('guests',coalesce(nullif(p_fields->>'guests','')::integer,2),'bedrooms',coalesce(nullif(p_fields->>'bedrooms','')::integer,1),'baths',coalesce(nullif(p_fields->>'baths','')::numeric,1),'minNights',coalesce(nullif(p_fields->>'minNights','')::integer,1),'maxNights',nullif(p_fields->>'maxNights','')::integer,'cleaning',coalesce(nullif(p_fields->>'cleaning','')::numeric,0),'hourlyExtensionPrice',coalesce(nullif(p_fields->>'hourlyExtensionPrice','')::numeric,0),'nightExtensionPrice',coalesce(nullif(p_fields->>'nightExtensionPrice','')::numeric,0),'timezone',coalesce(nullif(p_fields->>'timezone',''),'America/Port-au-Prince'));
 if not exists(select 1 from pg_timezone_names where name=fields->>'timezone') then raise exception 'Invalid time zone'; end if;
 if coalesce(p_fields->>'checkin','15:00') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(p_fields->>'checkout','11:00') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Invalid check-in or check-out'; end if;
 if coalesce((fields->>'hourlyExtensionPrice')::numeric,0)<0 or coalesce((fields->>'nightExtensionPrice')::numeric,0)<0 or length(coalesce(p_fields->>'rules',''))>4000 or jsonb_array_length(coalesce(p_fields->'blocked','[]'))>3660 then raise exception 'Invalid property settings'; end if;
 for path in select jsonb_array_elements_text(coalesce(p_fields->'blocked','[]')) loop
   if path is null or path !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid blocked date'; end if;
   perform path::date;
 end loop;
 -- PostgreSQL numeric accepts non-finite strings; never let them reach quotes or wallets.
 for path in select unnest(array['price','hourlyPrice','dayPrice','extendedPrice','cleaning','hourlyExtensionPrice','nightExtensionPrice']) loop
   if nullif(p_fields->>path,'') is not null and ((p_fields->>path)::numeric::text in ('NaN','Infinity','-Infinity') or (p_fields->>path)::numeric<0) then raise exception 'Invalid finite price'; end if;
 end loop;
 if (fields->>'guests')::integer not between 1 and 50 or (fields->>'bedrooms')::integer not between 0 and 100
   or (fields->>'baths')::numeric not between 0 and 100 then raise exception 'Invalid property capacity'; end if;
 if p_submit then
   if length(coalesce(p_fields->>'desc',''))<50 or jsonb_array_length(paths)<5
     or coalesce(p_fields->>'ptype','') not in ('Apartment','House','Villa','Hotel room','Guesthouse','Hostel','Resort','Cabin','Other')
     or coalesce((p_fields->>'price')::numeric,0)<=0
     or nullif(p_fields->>'lat','') is null or nullif(p_fields->>'lng','') is null
     or (p_fields->>'lat')::double precision not between -90 and 90 or (p_fields->>'lng')::double precision not between -180 and 180
     or length(coalesce(p_fields->>'address',''))<3 or length(coalesce(p_fields->>'city',''))<2 or length(coalesce(p_fields->>'country',''))<2
     or coalesce((p_fields->>'guests')::integer,0) not between 1 and 50 then raise exception 'Complete the property details'; end if;
 end if;
 if coalesce(nullif(p_fields->>'taxPercent','')::numeric,0) not between 0 and 100 or coalesce(nullif(p_fields->>'cleaning','')::numeric,0)<0
   or coalesce(nullif(p_fields->>'minNights','')::integer,1)<1 or coalesce(nullif(p_fields->>'maxNights','')::integer,366)<coalesce(nullif(p_fields->>'minNights','')::integer,1) then raise exception 'Invalid pricing or stay limits'; end if;
 if coalesce((select jsonb_array_length(coalesce(details->'roomTypes','[]'))from public.stayz_listings where id=lid),0)=0 and exists(select 1 from public.stayz_reservations where listing_id=lid and status in ('pending','confirmed','change_requested','extension_requested') and end_at>now() and guests>(fields->>'guests')::integer)then raise exception 'Capacity conflicts with an existing booking';end if;
 insert into public.stayz_listings(id,business_id,name,type,location,description,amenities,photos,overnight_price,hourly_price,day_price,extended_price,currency,tax_percent,cleaning_fee_percent,published,details,latitude,longitude,moderation_status,updated_at)
 values(lid,p_business,trim(p_fields->>'title'),p_fields->>'ptype',concat_ws(', ',nullif(p_fields->>'address',''),nullif(p_fields->>'city',''),nullif(p_fields->>'country','')),p_fields->>'desc',coalesce(p_fields->'amenities','[]'),urls,
 coalesce(nullif(p_fields->>'price','')::numeric,0),coalesce(nullif(p_fields->>'hourlyPrice','')::numeric,0),coalesce(nullif(p_fields->>'dayPrice','')::numeric,0),coalesce(nullif(p_fields->>'extendedPrice','')::numeric,0),'USD',coalesce(nullif(p_fields->>'taxPercent','')::numeric,0),0,false,fields,nullif(p_fields->>'lat','')::double precision,nullif(p_fields->>'lng','')::double precision,case when p_submit then 'in_review' else 'draft' end,now())
 on conflict(id) do update set name=excluded.name,type=excluded.type,location=excluded.location,description=excluded.description,amenities=excluded.amenities,photos=excluded.photos,overnight_price=excluded.overnight_price,hourly_price=excluded.hourly_price,day_price=excluded.day_price,extended_price=excluded.extended_price,tax_percent=excluded.tax_percent,cleaning_fee_percent=0,published=false,details=excluded.details,latitude=excluded.latitude,longitude=excluded.longitude,moderation_status=excluded.moderation_status,updated_at=now();
 return lid;
end $function$;

CREATE OR REPLACE FUNCTION public.stayz_admin_property_decision(p_id uuid, p_publish boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare l public.stayz_listings%rowtype;
begin
 if auth.uid() is null or not public.wantiss_has_permission('ecosystem','edit') or not public.wantiss_has_permission('content.publish','manage') then raise exception 'Not authorized'; end if;
 select * into strict l from public.stayz_listings where id=p_id for update;
 if p_publish and (l.moderation_status<>'in_review' or l.latitude is null or l.longitude is null or jsonb_array_length(l.photos)<5 or l.overnight_price<=0
   or jsonb_array_length(coalesce(l.details->'photoPaths','[]'))<5
   or exists(select 1 from jsonb_array_elements_text(coalesce(l.details->'photoPaths','[]'))path where not exists(select 1 from storage.objects where bucket_id='listing-photos' and name=path))
   or not exists(select 1 from public.businesses where id=l.business_id and verification='verified')) then raise exception 'Property is not ready for publication'; end if;
 update public.stayz_listings set published=p_publish,moderation_status=case when p_publish then 'published' else 'rejected' end,updated_at=now() where id=p_id;
 insert into public.stayz_notices(user_id,business_id,title,body) select user_id,l.business_id,case when p_publish then 'Property approved' else 'Property not approved' end,l.name from public.business_members where business_id=l.business_id;
end $function$;

CREATE OR REPLACE FUNCTION public.stayz_merchant_property(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare l public.stayz_listings%rowtype;
begin
 select * into l from public.stayz_listings where id=p_id;
 if auth.uid() is null or not coalesce(public.is_business_member(l.business_id),false) then raise exception 'Not authorized'; end if;
 return jsonb_build_object('id',l.id,'status',l.moderation_status,'fields',l.details||jsonb_build_object('title',l.name,'desc',l.description,'ptype',l.type,'price',l.overnight_price,'hourlyPrice',l.hourly_price,'dayPrice',l.day_price,'extendedPrice',l.extended_price,'taxPercent',l.tax_percent,'lat',l.latitude,'lng',l.longitude,'photos',coalesce(l.details->'photoPaths','[]')));
end $function$;

CREATE OR REPLACE FUNCTION public.stayz_save_property(p_id uuid, p_business uuid, p_fields jsonb, p_submit boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$declare existing jsonb;lid uuid;begin
 if p_id is not null then select details->'roomTypes'into existing from public.stayz_listings where id=p_id for update;end if;
 if p_fields->>'ptype'='Hotel'then p_fields:=p_fields||'{"ptype":"Hotel room"}'::jsonb;end if;
 lid:=public.stayz_save_property_base(p_id,p_business,p_fields,p_submit);
 if existing is not null then update public.stayz_listings set details=details||jsonb_build_object('roomTypes',existing)where id=lid;end if;return lid;
end $function$;
