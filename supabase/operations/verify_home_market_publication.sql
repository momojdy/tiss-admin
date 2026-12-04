-- Run as the database administrator. Every fixture and catalogue change rolls back.
begin;
insert into auth.users(id,email) values ('5f167001-0000-4000-8000-000000000001','phase167-audit@example.invalid');
select set_config('request.jwt.claims','{"sub":"5f167001-0000-4000-8000-000000000001","role":"authenticated"}',true);
create temporary table home_publication_results(check_name text,passed boolean) on commit drop;
do $$
declare
 v_id uuid;
 v_ht text;
 v_ca text;
 v_bad jsonb;
begin
 select market_id::text into v_ht from public.wantiss_shopping_markets where country_code='HT';
 select market_id::text into v_ca from public.wantiss_shopping_markets where country_code='CA';
 insert into public.wantiss_cms_content(content_key,locale,version,status,payload,created_by,updated_by)
 values('wantiss.home','en',2147483000,'draft','{"teaser_market_ids":"invalid"}','5f167001-0000-4000-8000-000000000001','5f167001-0000-4000-8000-000000000001') returning id into v_id;
 insert into home_publication_results values('invalid targeting can remain in a private draft for repair',true);
 for v_bad in select value from jsonb_array_elements(jsonb_build_array(
  jsonb_build_object('teaser_market_ids','bad'),
  jsonb_build_object('banner_market_ids','5f167001-0000-4000-8000-000000000099'),
  jsonb_build_object('popup_market_ids',v_ht||','||upper(v_ht)),
  jsonb_build_object('teaser_market_ids',jsonb_build_array(v_ht)),
  jsonb_build_object('banner_market_ids',null),
  jsonb_build_object('popup_market_ids',repeat(v_ht||',',250)||v_ca),
  jsonb_build_array('not an object')
 )) loop
  begin
   update public.wantiss_cms_content set payload=v_bad,status='published',published_by=created_by,published_at=statement_timestamp() where id=v_id;
   raise exception 'Invalid targeting unexpectedly published: %',v_bad;
  exception when invalid_parameter_value then
   insert into home_publication_results values('rejected invalid publication: '||left(v_bad::text,90),true);
  end;
 end loop;
 update public.wantiss_cms_content set payload=jsonb_build_object('teaser_market_ids',upper(v_ht)||', '||v_ca,'banner_market_ids',v_ht,'popup_market_ids',''),status='published',published_by=created_by,published_at=statement_timestamp() where id=v_id;
 insert into home_publication_results values('listed multi-market UUID targeting publishes',true);
 update public.wantiss_shopping_markets set is_listed=false where country_code='CA';
 begin
  update public.wantiss_cms_content set payload=jsonb_build_object('banner_market_ids',v_ca) where id=v_id;
  raise exception 'Stale editor targeting unexpectedly published';
 exception when invalid_parameter_value then insert into home_publication_results values('delisted stale-editor target rejected on published-row mutation',true);
 end;
 update public.wantiss_cms_content set payload='{}' where id=v_id;
 insert into home_publication_results values('untargeted Home remains valid and has no implicit market scope',true);
 insert into public.wantiss_cms_content(content_key,locale,version,status,payload,created_by,updated_by,published_by,published_at)
 values('wantiss.audit.phase167','en',1,'published','{"banner_market_ids":"unrelated payload"}','5f167001-0000-4000-8000-000000000001','5f167001-0000-4000-8000-000000000001','5f167001-0000-4000-8000-000000000001',statement_timestamp());
 insert into home_publication_results values('other CMS keys are unaffected',true);
end;
$$;
select jsonb_agg(to_jsonb(r)) as rollback_only_home_publication_checks from home_publication_results r;
rollback;
