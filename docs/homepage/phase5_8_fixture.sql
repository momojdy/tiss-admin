-- Disposable fixture only: extend prior simplified tables to real region shape.
alter table public.businesses add column country text not null default 'PH';
alter table public.goodies_store_schedules add column country text default 'Philippines';
alter table public.wantiss_shopping_markets add column country_code text,add column display_name text,add column is_listed boolean not null default true;
update public.wantiss_shopping_markets set country_code='PH',display_name='Philippines' where market_id='30000000-0000-4000-8000-000000000001';
alter table public.wantiss_shopping_markets alter column country_code set not null,alter column display_name set not null,add unique(country_code);
insert into public.wantiss_shopping_markets(market_id,country_code,display_name) values
('30000000-0000-4000-8000-000000000002','HT','Haïti'),
('30000000-0000-4000-8000-000000000003','DO','Dominican Republic'),
('30000000-0000-4000-8000-000000000004','US','USA'),
('30000000-0000-4000-8000-000000000005','CA','Canada');
select wantiss_discovery_private.enqueue_goodies_publication('product','10000000-0000-4000-8000-000000000001');
select wantiss_discovery_private.invalidate_goodies_merchant('20000000-0000-4000-8000-000000000001',true);
