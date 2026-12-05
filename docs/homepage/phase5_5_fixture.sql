-- Extend disposable 5.4 fixture only. No live data.
create table public.businesses(id uuid primary key,name text not null,verification text not null default 'verified');
insert into public.businesses(id,name) values ('20000000-0000-4000-8000-000000000001','Synthetic A'),('20000000-0000-4000-8000-000000000002','Synthetic B'),('20000000-0000-4000-8000-000000000003','Synthetic C');
grant select,update on public.businesses to authenticated;
alter table public.goodies_products add column stock integer not null default 10,add column description text,add column photo_urls jsonb not null default '[]';
alter table public.goodies_store_schedules add column store_name text,add column hours jsonb not null default '{}';
-- Represent actual vendor edit behavior: ordinary writer returns commercial changes to pending.
create function public.fixture_update_review() returns trigger language plpgsql as $$begin
 if current_user='authenticated' and (new.name is distinct from old.name or new.price is distinct from old.price or new.description is distinct from old.description or new.photo_urls is distinct from old.photo_urls) then new.review_status:='pending';new.is_available:=false;end if;
 return new;
end$$;
create trigger fixture_update_review before update on public.goodies_products for each row execute function public.fixture_update_review();
