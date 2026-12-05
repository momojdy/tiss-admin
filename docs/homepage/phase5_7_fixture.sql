-- Isolated source fixture; match inspected admission rule exactly, not production data.
create schema private;
create table public.business_members(id uuid primary key default gen_random_uuid(),business_id uuid not null references public.businesses(id) on delete cascade,user_id uuid not null,role text not null,unique(business_id,user_id));
create table public.wantiss_admin_account_restrictions(id uuid primary key default gen_random_uuid(),target_user_id uuid not null,kind text not null,scope text not null,status text not null default 'active',starts_at timestamptz not null,ends_at timestamptz);
create function private.goodies_store_accepts_orders(p_business uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.businesses b where b.id=p_business and b.verification<>'restricted')
 and not exists(select 1 from public.business_members bm join public.wantiss_admin_account_restrictions r on r.target_user_id=bm.user_id where bm.business_id=p_business and bm.role in ('owner','admin') and r.scope in ('all','GoodiesMerchant') and r.status='active' and r.starts_at<=now() and (r.ends_at is null or r.ends_at>now()))
$$;
grant select,insert,update,delete on public.business_members to authenticated;
alter table public.businesses add column is_live boolean not null default false,add column payout_ready boolean not null default false;
insert into public.business_members(business_id,user_id,role) values
('20000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','owner'),
('20000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002','admin'),
('20000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000003','staff');
select wantiss_discovery_private.enqueue_goodies_publication('product','10000000-0000-4000-8000-000000000001');
select wantiss_discovery_private.invalidate_goodies_merchant('20000000-0000-4000-8000-000000000001',true);
