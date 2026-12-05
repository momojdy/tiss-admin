-- Run on the primary project as database administrator. Fixtures/publication are invisible outside this rolled-back transaction.
begin;
insert into auth.users(id,email,email_confirmed_at) select ('5f200002-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'phase2-audit-'||n||'@example.invalid',now() from generate_series(1,3)n;
insert into public.wantiss_admin_staff(user_id,display_name,role,status) values
('5f200002-0000-4000-8000-000000000002','Phase2 rollback super','super_admin','active'),
('5f200002-0000-4000-8000-000000000003','Phase2 rollback editor','staff','active');
insert into public.wantiss_admin_permission_grants(staff_user_id,permission_key,access_level,granted_by,reason) values('5f200002-0000-4000-8000-000000000003','content.manage','edit','5f200002-0000-4000-8000-000000000002','Rollback audit');
create temporary table phase2_results(name text,passed boolean) on commit drop;
create temporary table phase2_values(key text primary key,value text) on commit drop;
grant select,insert on phase2_results to anon,authenticated;
grant select,insert,update on phase2_values to anon,authenticated;
create function pg_temp.check_result(ok boolean,label text) returns void language plpgsql as $$begin if ok is distinct from true then raise exception 'Audit failed: %',label;end if;insert into phase2_results values(label,true);end$$;
create function pg_temp.denied(sql text,code text,label text) returns void language plpgsql as $$begin begin execute sql;raise exception 'Unexpectedly allowed: %',label;exception when others then if sqlstate<>code then raise;end if;insert into phase2_results values(label,true);end;end$$;
set local role anon;
do $$begin
 perform pg_temp.denied($q$select public.wantiss_admin_save_cms_draft('wantiss.home','en','{}')$q$,'42501','anonymous save denied');
 perform pg_temp.denied($q$select public.wantiss_admin_publish_cms_version('00000000-0000-4000-8000-000000000000')$q$,'42501','anonymous publication denied');
end$$;
reset role;
set local role authenticated;
set local request.jwt.claims='{"sub":"5f200002-0000-4000-8000-000000000001","role":"authenticated","user_metadata":{"role":"super_admin"}}';
do $$begin
 perform pg_temp.denied($q$select public.wantiss_admin_save_cms_draft('wantiss.home','en','{}')$q$,'42501','buyer metadata cannot grant draft authority');
 perform pg_temp.denied($q$select public.wantiss_admin_publish_cms_version('00000000-0000-4000-8000-000000000000')$q$,'42501','buyer publication denied');
 perform pg_temp.denied($q$insert into public.wantiss_cms_content(content_key,locale,version,status,payload) values('wantiss.home','en',1,'published','{}')$q$,'42501','direct authenticated content insertion denied');
end$$;
set local request.jwt.claims='{"sub":"5f200002-0000-4000-8000-000000000003","role":"authenticated"}';
do $$declare v_id uuid;begin
 v_id:=public.wantiss_admin_save_cms_draft('wantiss.home','en','{"channel_order":"categories,forYou"}');
 insert into phase2_values values('editor-draft',v_id::text);
 perform pg_temp.check_result(v_id is not null,'edit-granted staff can save private channel draft');
 perform pg_temp.denied(format('select public.wantiss_admin_publish_cms_version(%L::uuid)',v_id),'42501','edit-only staff cannot publish channels');
end$$;
reset role;
set local role anon;
do $$begin perform pg_temp.check_result((select count(*)=0 from public.wantiss_cms_content where content_key='wantiss.home'),'draft channel configuration is not public');end$$;
reset role;
set local role authenticated;
set local request.jwt.claims='{"sub":"5f200002-0000-4000-8000-000000000002","role":"authenticated"}';
do $$declare v_id uuid;bad jsonb;old_id uuid;order_value text;all_ids text[]:=array['favs','forYou','flash','locals','newArrivals','live','categories'];mask integer;begin
 select value::uuid into v_id from phase2_values where key='editor-draft';
 perform public.wantiss_admin_publish_cms_version(v_id);
 perform pg_temp.check_result((select status='published' and payload->>'channel_order'='categories,forYou' from public.wantiss_cms_content where wantiss_cms_content.id=v_id),'super publishes reviewed exact order');
 old_id:=v_id;
 for bad in select value from jsonb_array_elements('["",null,[],42,"unknown","favs,favs","favs, forYou","forYou,","favs,forYou,flash,locals,newArrivals,live,categories,favs"]') loop
  v_id:=public.wantiss_admin_save_cms_draft('wantiss.home','en',jsonb_build_object('channel_order',bad));
  perform pg_temp.denied(format('select public.wantiss_admin_publish_cms_version(%L::uuid)',v_id),'22023','invalid channel configuration rejected: '||bad::text);
  perform pg_temp.check_result((select status='published' from public.wantiss_cms_content where wantiss_cms_content.id=old_id),'failed publication preserves previous published row: '||bad::text);
 end loop;
 for mask in 1..127 loop
  select string_agg(all_ids[i],',' order by i desc) into order_value from generate_series(1,7)i where (mask & (1<<(i-1)))<>0;
  v_id:=public.wantiss_admin_save_cms_draft('wantiss.home','en',jsonb_build_object('channel_order',order_value));
  perform public.wantiss_admin_publish_cms_version(v_id);
  perform pg_temp.check_result((select status='published' and payload->>'channel_order'=order_value from public.wantiss_cms_content where wantiss_cms_content.id=v_id),'publish and read back nonempty enabled subset '||mask);
 end loop;
 v_id:=public.wantiss_admin_save_cms_draft('wantiss.home','en','{}');perform public.wantiss_admin_publish_cms_version(v_id);
 perform pg_temp.check_result((select status='published' and not(payload?'channel_order') from public.wantiss_cms_content where wantiss_cms_content.id=v_id),'legacy absent order remains valid');
 perform pg_temp.check_result((select count(*)=1 from public.wantiss_cms_content where content_key='wantiss.home' and status='published'),'only one Home publication remains active');
 perform pg_temp.check_result((select count(*)>0 and bool_and(actor_user_id in ('5f200002-0000-4000-8000-000000000002','5f200002-0000-4000-8000-000000000003')) from public.wantiss_admin_audit_log where resource_type='cms_content' and resource_id in (select id::text from public.wantiss_cms_content where content_key='wantiss.home')),'CMS draft/publication audit actors are bound');
end$$;
reset role;
set local role anon;
do $$begin perform pg_temp.check_result((select count(*)=1 from public.wantiss_cms_content where content_key='wantiss.home'),'anonymous read exposes published channel configuration only');end$$;
reset role;
select jsonb_build_object('passed',count(*) filter(where passed),'failed',count(*) filter(where not passed),'groups',jsonb_build_object('subsets',count(*) filter(where name like 'publish and read back nonempty%'),'other_checks',count(*) filter(where name not like 'publish and read back nonempty%'))) as rollback_phase2_results from phase2_results;
rollback;
