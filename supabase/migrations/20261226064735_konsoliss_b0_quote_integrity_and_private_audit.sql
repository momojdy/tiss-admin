-- B0 security candidate: fail closed on stale or incomplete approval.
-- Existing authenticated RPC signatures retained; admin client supplies expected_version/status.
-- No checkout activation. No operational rows created.
do $$
begin
 if exists(select 1 from public.konsoliss_booking_quotes where review_note is not null or approved_scope ? 'commercial_approval')
 or exists(select 1 from public.konsoliss_booking_quote_acknowledgements where service_scope ? 'commercial_approval') then
  raise exception 'Legacy private quote data requires an explicit remediation before this migration';
 end if;
end $$;

create or replace function public.konsoliss_admin_quote_action(p_id uuid,p_action text,p_amount_cents integer default null,p_scope jsonb default null,p_note text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=(select auth.uid());
 q public.konsoliss_booking_quotes%rowtype;
 safe_scope jsonb;
 next_status text;
 k text;
 now_at timestamptz;
begin
 if actor is null or not exists(select 1 from public.wantiss_admin_staff where user_id=actor and status='active' and role='super_admin') then
  raise exception 'Super Admin required' using errcode='42501';
 end if;
 if p_action is null or p_action not in ('review','info','reject','approve','expire') or p_scope is null or jsonb_typeof(p_scope)<>'object'
 or length(trim(coalesce(p_note,''))) not between 5 and 1000 then
  raise exception 'Invalid action, revision or internal audit note' using errcode='22023';
 end if;
 select * into q from public.konsoliss_booking_quotes where id=p_id for update;
 if not found then raise exception 'Quotation not found' using errcode='P0002'; end if;
 if p_scope->'expected_version' is distinct from to_jsonb(q.quote_version)
 or p_scope->>'expected_status' is distinct from q.status then
  raise exception 'Quotation changed; refresh before reviewing' using errcode='40001';
 end if;
 if q.status not in ('submitted','in_review','more_info','approved') then
  raise exception 'Cannot modify a closed or acknowledged quote' using errcode='22023';
 end if;
 now_at:=clock_timestamp();
 next_status:=case p_action when 'review' then 'in_review' when 'info' then 'more_info' when 'reject' then 'declined' when 'expire' then 'expired' else 'approved' end;
 if next_status=q.status and p_action<>'approve' then
  raise exception 'Quotation already has this status' using errcode='22023';
 end if;
 if p_action='approve' then
  if p_amount_cents is null or p_amount_cents<=0 then
   raise exception 'Positive approved amount required' using errcode='22023';
  end if;
  foreach k in array array['services_included','services_excluded'] loop
   if jsonb_typeof(p_scope->k) is distinct from 'array' then raise exception 'Itemized scope required' using errcode='22023'; end if;
   if jsonb_array_length(p_scope->k) not between 1 and 100 or exists(select 1 from jsonb_array_elements(p_scope->k) e where jsonb_typeof(e)<>'string' or length(trim(e#>>'{}')) not between 1 and 1000) then
    raise exception 'Invalid service itemization' using errcode='22023';
   end if;
  end loop;
  foreach k in array array['customs_treatment','cargo_review','delivery_commitment','commercial_approval'] loop
   if jsonb_typeof(p_scope->k) is distinct from 'string' or length(trim(p_scope->>k)) not between 8 and 4000 then
    raise exception 'Complete scoped approval and internal commercial evidence required' using errcode='22023';
   end if;
  end loop;
  safe_scope:=jsonb_build_object(
   'services_included',p_scope->'services_included','services_excluded',p_scope->'services_excluded',
   'customs_treatment',trim(p_scope->>'customs_treatment'),'cargo_review',trim(p_scope->>'cargo_review'),
   'delivery_commitment',trim(p_scope->>'delivery_commitment'),'route_code',q.route_code,'country',q.country,'region',q.region,
   'shipping_mode',q.shipping_mode,'equipment',case when q.shipping_mode='FCL' then q.container_count::text||' × 40HQ' else 'Shared LCL' end,
   'delivery_method',q.delivery,'destination_address',case when q.delivery='door' then q.address end,
   'pickup_region',case when q.delivery='pickup' then q.region end,'goods_category',q.goods_category,
   'goods_description',q.goods_description,'declared_value_usd',q.declared_value_usd,'estimated_weight_kg',q.estimated_weight_kg,
   'physical_cbm',q.physical_cbm,'container_count',q.container_count,'quote_version',q.quote_version+1,'validity_days',7,
   'currency','USD','pricing_basis','Admin-reviewed quotation','checkout_ready',false);
 end if;
 update public.konsoliss_booking_quotes set status=next_status,
  approved_total_cents=case when p_action='approve' then p_amount_cents end,
  approved_scope=safe_scope,quote_version=quote_version+1,
  approved_by=case when p_action='approve' then actor end,
  expires_at=case when p_action='approve' then now_at+interval '7 days' end,
  review_note=null,updated_at=now_at where id=p_id returning * into q;
 insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload)
 values(actor,'quote.'||p_action,'quote',p_id::text,jsonb_build_object('version',q.quote_version,'amount_cents',p_amount_cents,
  'reason',trim(p_note),'commercial_approval',case when p_action='approve' then trim(p_scope->>'commercial_approval') end));
 return jsonb_build_object('id',q.id,'status',q.status,'quote_version',q.quote_version,'checkout_enabled',false);
end $$;

create or replace function public.konsoliss_customer_acknowledge_quote(p_quote_id uuid,p_quote_version integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=(select auth.uid());q public.konsoliss_booking_quotes%rowtype;a public.konsoliss_booking_quote_acknowledgements%rowtype;
begin
 if actor is null then raise exception 'Sign in required' using errcode='28000'; end if;
 select * into q from public.konsoliss_booking_quotes where id=p_quote_id and customer_id=actor for update;
 if not found then raise exception 'Quotation not found' using errcode='P0002'; end if;
 if q.status='accepted_awaiting_checkout' and q.quote_version=p_quote_version then
  select * into a from public.konsoliss_booking_quote_acknowledgements where quote_id=q.id and quote_version=q.quote_version and customer_id=actor;
  if found then return jsonb_build_object('id',a.id,'status',q.status,'reused',true,'payment_taken',false,'space_reserved',false); end if;
 end if;
 if q.status<>'approved' or p_quote_version is distinct from q.quote_version or q.expires_at is null or q.expires_at<=clock_timestamp() then
  raise exception 'Quote changed, is not approved or has expired. Refresh before acknowledging.' using errcode='40001';
 end if;
 if q.approved_total_cents is null or q.approved_total_cents<=0 or q.approved_scope is null or jsonb_typeof(q.approved_scope)<>'object'
 or not(q.approved_scope ?& array['services_included','services_excluded','customs_treatment','delivery_commitment','cargo_review'])
 or q.approved_scope ? 'commercial_approval' then
  raise exception 'Approved service scope is incomplete' using errcode='22023';
 end if;
 insert into public.konsoliss_booking_quote_acknowledgements(quote_id,customer_id,quote_version,amount_cents,service_scope)
 values(q.id,actor,q.quote_version,q.approved_total_cents,q.approved_scope) returning * into a;
 update public.konsoliss_booking_quotes set status='accepted_awaiting_checkout',updated_at=clock_timestamp() where id=q.id;
 insert into public.konsoliss_booking_audit(actor_id,operation,target_type,target_id,payload)
 values(actor,'quote.scope_acknowledged','quote',q.id::text,jsonb_build_object('version',q.quote_version,'amount_cents',q.approved_total_cents,'checkout_enabled',false));
 return jsonb_build_object('id',a.id,'status','accepted_awaiting_checkout','amount_cents',a.amount_cents,'payment_taken',false,'space_reserved',false);
end $$;

revoke all on function public.konsoliss_admin_quote_action(uuid,text,integer,jsonb,text) from public,anon;
revoke all on function public.konsoliss_customer_acknowledge_quote(uuid,integer) from public,anon;
grant execute on function public.konsoliss_admin_quote_action(uuid,text,integer,jsonb,text) to authenticated;
grant execute on function public.konsoliss_customer_acknowledge_quote(uuid,integer) to authenticated;
-- Guard against future accidental customer-readable audit fields even from a privileged writer.
alter table public.konsoliss_booking_quotes add constraint konsoliss_quote_public_scope_no_internal_fields check (review_note is null and (approved_scope is null or not (approved_scope ? 'commercial_approval')));
alter table public.konsoliss_booking_quote_acknowledgements add constraint konsoliss_ack_public_scope_no_internal_fields check (not (service_scope ? 'commercial_approval'));
