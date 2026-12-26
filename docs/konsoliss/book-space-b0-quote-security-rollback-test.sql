-- Run after the B0 candidate in one transaction; ROLLBACK after assertions.
do $test$
declare
 v_staff uuid; v_customer uuid; v_fixture public.konsoliss_booking_quotes%rowtype; v_result jsonb; v_scope jsonb; v_version integer;
begin
 select user_id into v_staff from public.wantiss_admin_staff where role='super_admin' and status='active' limit 1;
 select q.customer_id into v_customer from public.konsoliss_booking_quotes q where q.customer_id is distinct from v_staff and q.shipping_mode='LCL' limit 1;
 if v_staff is null or v_customer is null then raise exception 'Rollback fixture principals unavailable'; end if;
 insert into public.konsoliss_booking_quotes(customer_id,request_key,route_code,shipping_mode,country,region,delivery,physical_cbm,goods_category,packages)
 select v_customer,gen_random_uuid(),q.route_code,q.shipping_mode,q.country,q.region,q.delivery,q.physical_cbm,q.goods_category,'[]'::jsonb
 from public.konsoliss_booking_quotes q where q.customer_id=v_customer and q.shipping_mode='LCL' limit 1 returning * into v_fixture;
 v_version:=v_fixture.quote_version;
 v_scope:=jsonb_build_object('expected_version',v_version,'expected_status',v_fixture.status,'services_included',jsonb_build_array('Ocean freight'),'services_excluded',jsonb_build_array('Unlisted services'),'customs_treatment','Fixture customs terms','cargo_review','Fixture cargo scope','delivery_commitment','Fixture delivery terms','commercial_approval','PRIVATE TEST MARGIN','route_code','FORGED');
 perform set_config('request.jwt.claim.sub',v_customer::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',v_customer,'role','authenticated')::text,true);
 begin perform public.konsoliss_admin_quote_action(v_fixture.id,'approve',100,v_scope,'fixture audit');raise exception 'Customer approval unexpectedly allowed';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',v_staff::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',v_staff,'role','authenticated')::text,true);
 begin perform public.konsoliss_admin_quote_action(v_fixture.id,'approve',0,v_scope,'fixture audit');raise exception 'Zero accepted';exception when invalid_parameter_value then null;end;
 begin perform public.konsoliss_admin_quote_action(v_fixture.id,'approve',100,v_scope-'services_included','fixture audit');raise exception 'Incomplete accepted';exception when invalid_parameter_value then null;end;
 v_result:=public.konsoliss_admin_quote_action(v_fixture.id,'approve',100,v_scope,'PRIVATE TEST NOTE');
 if v_result->>'status'<>'approved' or (v_result->>'quote_version')::integer<>v_version+1 then raise exception 'Approval receipt mismatch';end if;
 select * into v_fixture from public.konsoliss_booking_quotes where id=v_fixture.id;
 if v_fixture.review_note is not null or v_fixture.approved_scope ? 'commercial_approval' or v_fixture.approved_scope->>'route_code'<>v_fixture.route_code then raise exception 'Private data or forged route in scope';end if;
 if not exists(select 1 from public.konsoliss_booking_audit where target_id=v_fixture.id::text and payload->>'commercial_approval'='PRIVATE TEST MARGIN') then raise exception 'Missing private audit';end if;
 begin perform public.konsoliss_admin_quote_action(v_fixture.id,'approve',101,v_scope,'fixture retry');raise exception 'Stale approval accepted';exception when serialization_failure then null;end;
 perform set_config('request.jwt.claim.sub',v_customer::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',v_customer,'role','authenticated')::text,true);
 v_result:=public.konsoliss_customer_acknowledge_quote(v_fixture.id,v_fixture.quote_version);
 if v_result->>'status'<>'accepted_awaiting_checkout' or (v_result->>'payment_taken')::boolean or (v_result->>'space_reserved')::boolean then raise exception 'Acknowledgement mismatch';end if;
 v_result:=public.konsoliss_customer_acknowledge_quote(v_fixture.id,v_fixture.quote_version);
 if (v_result->>'reused')::boolean is distinct from true then raise exception 'Acknowledgement replay failed';end if;
 perform set_config('request.jwt.claim.sub',v_staff::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',v_staff,'role','authenticated')::text,true);
 begin perform public.konsoliss_admin_quote_action(v_fixture.id,'expire',null,jsonb_build_object('expected_version',v_fixture.quote_version,'expected_status','accepted_awaiting_checkout'),'fixture close');raise exception 'Acknowledged quote mutable';exception when invalid_parameter_value then null;end;
 if has_table_privilege('authenticated','public.konsoliss_booking_audit','SELECT') or has_function_privilege('anon','public.konsoliss_admin_quote_action(uuid,text,integer,jsonb,text)','EXECUTE') then raise exception 'Unexpected permissions';end if;
end $test$;