-- Disposable roles and source schema for exact migration tests.
do $$
begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end
$$;
create schema auth;
create schema private;
create schema wantiss_discovery_private;
grant usage on schema private, auth to authenticated;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('fixture.user', true), '')::uuid;
$$;
create function public.wantiss_has_permission(permission text, level text)
returns boolean language sql stable as $$
  select coalesce(auth.uid() = '00000000-0000-4000-8000-000000000001'
    or (auth.uid() = '00000000-0000-4000-8000-000000000002'
        and permission = 'ecosystem' and level = 'view'), false);
$$;
create table public.wantiss_shopping_markets (
  market_id uuid primary key, country_code text not null, display_name text not null, is_listed boolean not null
);
create table public.businesses (id uuid primary key, verification text not null);
create table public.stayz_listings (
  id uuid primary key, business_id uuid not null references public.businesses(id),
  name text not null, location text not null, latitude numeric, longitude numeric, details jsonb,
  published boolean not null, moderation_status text not null, updated_at timestamptz not null default now()
);
create function public.stayz_listing_is_bookable(listing uuid) returns boolean language sql stable as $$
  select exists (
    select from public.stayz_listings l join public.businesses b on b.id = l.business_id
    where l.id = listing and l.published and b.verification = 'verified'
  );
$$;
create function public.is_business_member(business uuid) returns boolean language sql stable as $$
  select auth.uid() = '00000000-0000-4000-8000-000000000003'
    and business = '10000000-0000-4000-8000-000000000001';
$$;
insert into public.wantiss_shopping_markets values
  ('30000000-0000-4000-8000-000000000001','HT','Haiti',true),
  ('30000000-0000-4000-8000-000000000002','DO','Dominican Republic',true),
  ('30000000-0000-4000-8000-000000000003','CA','Canada',false);
insert into public.businesses values
  ('10000000-0000-4000-8000-000000000001','verified'),
  ('10000000-0000-4000-8000-000000000002','verified');
insert into public.stayz_listings values
  ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Property One','Fixture address',18,-72,'{}',true,'published'),
  ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','Property Two','Another address',null,null,'{}',false,'paused');
grant update(location) on public.stayz_listings to authenticated;
grant select(id) on public.stayz_listings to authenticated;
