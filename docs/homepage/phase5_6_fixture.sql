-- Reproduce observed actual ON DELETE CASCADE FKs on disposable 5.4/5.5 fixture.
-- Reset prior concurrency fixture claims, not production data.
alter table public.goodies_products add foreign key(business_id) references public.businesses(id) on delete cascade;
alter table public.goodies_store_schedules add foreign key(business_id) references public.businesses(id) on delete cascade;
alter table public.business_features add foreign key(business_id) references public.businesses(id) on delete cascade;
grant delete on public.businesses to authenticated;
select wantiss_discovery_private.enqueue_goodies_publication('product','10000000-0000-4000-8000-000000000001');
select wantiss_discovery_private.invalidate_goodies_merchant('20000000-0000-4000-8000-000000000001',true);
insert into public.wantiss_shopping_markets values('30000000-0000-4000-8000-000000000001');
