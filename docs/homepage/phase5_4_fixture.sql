-- Isolated disposable PostgreSQL fixture, NOT live source DDL or production data.
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
grant usage on schema public to authenticated;
create table public.wantiss_shopping_markets(market_id uuid primary key);
create table public.business_features(business_id uuid not null,feature text not null,status text not null,primary key(business_id,feature));
create table public.goodies_store_schedules(id uuid primary key default gen_random_uuid(),business_id uuid unique not null,is_live boolean not null default false);
create table public.goodies_products(id uuid primary key default gen_random_uuid(),business_id uuid not null,review_status text not null default 'pending',is_available boolean not null default false,name text not null default 'Synthetic',price numeric not null default 1);
-- Simplified fixture guard represents observed BEFORE insertion moderation; actual live functions unchanged.
create function public.fixture_pending_review() returns trigger language plpgsql as $$begin new.review_status:='pending';new.is_available:=false;return new;end$$;
create trigger fixture_pending_review before insert on public.goodies_products for each row execute function public.fixture_pending_review();
grant select,insert,update,delete on public.business_features,public.goodies_store_schedules,public.goodies_products to authenticated;
insert into public.goodies_products(id,business_id,review_status,is_available) values
('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','approved',true),
('10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001','pending',false);
update public.goodies_products set review_status='approved',is_available=true where id='10000000-0000-4000-8000-000000000001';
insert into public.goodies_store_schedules(business_id,is_live) values ('20000000-0000-4000-8000-000000000001',true),('20000000-0000-4000-8000-000000000002',false);
insert into public.business_features values ('20000000-0000-4000-8000-000000000001','goodies','active'),('20000000-0000-4000-8000-000000000002','goodies','setup');
