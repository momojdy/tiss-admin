-- Disposable only. Earlier 5.12–17 tests roll back all positive policies.
alter table public.goodies_products add column photo_url text;
alter table public.goodies_store_schedules add column thumbnail_url text,add column cover_url text,add column logo_url text,add column category text;
update public.goodies_store_schedules set store_id='fixture-original-store',store_name='Fixture store',category='restaurants' where business_id='20000000-0000-4000-8000-000000000001';
create schema storage;
create table storage.buckets(id text primary key,public boolean not null);
create table storage.objects(id uuid primary key,bucket_id text not null,name text not null,version text,metadata jsonb,unique(bucket_id,name));
insert into storage.buckets values('listing-photos',true);
insert into storage.objects values('90000000-0000-4000-8000-000000000001','listing-photos','20000000-0000-4000-8000-000000000001/goodies/products/fixture.jpg','fixture-v1','{"mimetype":"image/jpeg","eTag":"fixture-etag"}');
update public.goodies_products set photo_url='https://ycbirmgppwavorwudlrv.supabase.co/storage/v1/object/public/listing-photos/20000000-0000-4000-8000-000000000001/goodies/products/fixture.jpg' where id='10000000-0000-4000-8000-000000000001';
create function private.goodies_has_staff_permission(p_permission text,p_level text) returns boolean language sql stable as $$select auth.uid()='80000000-0000-4000-8000-000000000002'::uuid and p_permission='goodies.ops' and p_level='view'$$;
select wantiss_discovery_private.enqueue_goodies_publication('product','10000000-0000-4000-8000-000000000001');
select wantiss_discovery_private.invalidate_goodies_merchant('20000000-0000-4000-8000-000000000001',true);
