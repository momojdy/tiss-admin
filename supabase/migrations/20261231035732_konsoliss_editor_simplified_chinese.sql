-- Preserve the shared locale contract for every other Content Editor key.
set local lock_timeout='2s';
alter table public.wantiss_cms_content
 add constraint konsoliss_locale_transition check (
   locale ~ '^[a-z]{2,3}(-[A-Z]{2})?$'
   or (content_key='konsoliss.content' and locale='zh-Hans')
 );
alter table public.wantiss_cms_content drop constraint wantiss_cms_content_locale_check;
alter table public.wantiss_cms_content rename constraint konsoliss_locale_transition to wantiss_cms_content_locale_check;
