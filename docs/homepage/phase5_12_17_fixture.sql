-- Disposable fixtures: gateway claim helpers reflect actual auth.uid/jwt semantics.
-- Prior 5.11 concurrency test leaves synthetic policy history. Remove pointer only.
delete from wantiss_discovery_private.feature_release_current;
create schema auth;
create function auth.jwt() returns jsonb language sql stable as $$select nullif(current_setting('request.jwt.claims',true),'')::jsonb$$;
create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
create table auth.users(id uuid primary key,deleted_at timestamptz,is_anonymous boolean default false,banned_until timestamptz);
create table auth.sessions(id uuid primary key,user_id uuid not null,not_after timestamptz);
create table public.account_modes(user_id uuid,mode text,primary key(user_id,mode));
create table public.wantiss_shopping_preferences(user_id uuid primary key,market_id uuid not null,updated_at timestamptz default now());
create function private.goodies_customer_can_access() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is null or not exists(select 1 from public.wantiss_admin_account_restrictions r where r.target_user_id=auth.uid() and r.scope in ('all','GoodiesCustomer') and r.status='active' and r.starts_at<=now() and (r.ends_at is null or r.ends_at>now()))
$$;
grant usage on schema private to authenticated;
alter table public.goodies_products add column updated_at timestamptz not null default now();
alter table public.goodies_store_schedules add column updated_at timestamptz not null default now();
insert into auth.users(id) values('80000000-0000-4000-8000-000000000001'),('80000000-0000-4000-8000-000000000002');
insert into auth.sessions(id,user_id) values('81000000-0000-4000-8000-000000000001','80000000-0000-4000-8000-000000000001'),('81000000-0000-4000-8000-000000000002','80000000-0000-4000-8000-000000000002');
insert into public.account_modes values('80000000-0000-4000-8000-000000000001','buyer'),('80000000-0000-4000-8000-000000000002','buyer');
select wantiss_discovery_private.enqueue_goodies_publication('product','10000000-0000-4000-8000-000000000001');
select wantiss_discovery_private.invalidate_goodies_merchant('20000000-0000-4000-8000-000000000001',true);
