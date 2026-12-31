-- One public revision per published locale. No text, asset paths or identities.
set local lock_timeout='2s';
create table public.konsoliss_public_copy_revisions (
 locale text primary key check(locale in ('en','fr','ht','es','zh-Hans')),
 revision bigint not null default 1 check(revision>0)
);
alter table public.konsoliss_public_copy_revisions enable row level security;
revoke all on public.konsoliss_public_copy_revisions from public,anon,authenticated,service_role;
grant select on public.konsoliss_public_copy_revisions to anon,authenticated;
create policy konsoliss_public_copy_read on public.konsoliss_public_copy_revisions
 for select to anon,authenticated using(true);

create function private.konsoliss_copy_changed() returns trigger
language plpgsql security definer set search_path='' as $$
declare lang text;
begin
 if tg_op='DELETE' then lang:=old.locale; else lang:=new.locale;end if;
 insert into public.konsoliss_public_copy_revisions as r(locale) values(lang)
 on conflict(locale) do update set revision=r.revision+1;
 return null;
end $$;
revoke all on function private.konsoliss_copy_changed() from public,anon,authenticated,service_role;
create trigger konsoliss_publication_insert after insert on public.wantiss_cms_content
 for each row when(new.content_key='konsoliss.content' and new.status='published')
 execute function private.konsoliss_copy_changed();
create trigger konsoliss_publication_change after update on public.wantiss_cms_content
 for each row when((old.content_key='konsoliss.content' and old.status='published')
 or (new.content_key='konsoliss.content' and new.status='published'))
 execute function private.konsoliss_copy_changed();
create trigger konsoliss_publication_removed after delete on public.wantiss_cms_content
 for each row when(old.content_key='konsoliss.content' and old.status='published')
 execute function private.konsoliss_copy_changed();
alter publication supabase_realtime add table public.konsoliss_public_copy_revisions;
