-- Disposable fixture only. Source currency convention is USD, not market currency.
alter table public.goodies_store_schedules add column store_id text;
update public.goodies_store_schedules set store_id=business_id::text;
create table public.exchange_rates(id uuid primary key default gen_random_uuid(),from_currency text not null,to_currency text not null,market_rate numeric not null,wantiss_rate numeric not null,created_at timestamptz not null default now(),expires_at timestamptz,is_active boolean not null default true);
create table public.goodies_promotions(id uuid primary key default gen_random_uuid(),code text not null,discount_type text not null,discount_value numeric not null,min_subtotal numeric not null,store_id text,starts_at timestamptz,expires_at timestamptz,max_redemptions integer,redemption_count integer not null default 0,is_active boolean not null default true);
select wantiss_discovery_private.enqueue_goodies_publication('product','10000000-0000-4000-8000-000000000001');
select wantiss_discovery_private.invalidate_goodies_merchant('20000000-0000-4000-8000-000000000001',true);
