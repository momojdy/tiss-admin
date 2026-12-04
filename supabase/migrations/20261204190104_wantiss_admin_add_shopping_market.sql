-- Founder-requested add-only shopping country management.
-- Reference codes come from the existing account country reference; none are listed by this migration.
-- Ordinary authenticated clients retain SELECT only on the catalogue.
create function private.wantiss_add_shopping_market(p_country_code text, p_display_name text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_code text := upper(btrim(p_country_code));
  v_name text := btrim(p_display_name);
  v_market public.wantiss_shopping_markets%rowtype;
  v_order integer;
begin
  -- Existing staff authority verifies email, status, and invitation validity.
  if v_actor is null or not public.wantiss_has_permission('content.publish','manage')
     or not exists (select 1 from public.wantiss_admin_staff s where s.user_id=v_actor and s.role='super_admin' and s.status='active') then
    raise exception 'Super Admin authorization required' using errcode='42501';
  end if;
  if v_code is null or not (v_code = any(array['AD','AE','AF','AG','AI','AL','AM','AO','AQ','AR','AS','AT','AU','AW','AX','AZ','BA','BB','BD','BE','BF','BG','BH','BI','BJ','BL','BM','BN','BO','BQ','BR','BS','BT','BV','BW','BY','BZ','CA','CC','CD','CF','CG','CH','CI','CK','CL','CM','CN','CO','CR','CV','CW','CX','CY','CZ','DE','DJ','DK','DM','DO','DZ','EC','EE','EG','EH','ER','ES','ET','FI','FJ','FK','FM','FO','FR','GA','GB','GD','GE','GF','GG','GH','GI','GL','GM','GN','GP','GQ','GR','GS','GT','GU','GW','GY','HK','HM','HN','HR','HT','HU','ID','IE','IL','IM','IN','IO','IQ','IR','IS','IT','JE','JM','JO','JP','KE','KG','KH','KI','KM','KN','KP','KR','KW','KY','KZ','LA','LB','LC','LI','LK','LR','LS','LT','LU','LV','LY','MA','MC','MD','ME','MF','MG','MH','MK','ML','MM','MN','MO','MP','MQ','MR','MS','MT','MU','MV','MW','MX','MY','MZ','NA','NC','NE','NF','NG','NI','NL','NO','NP','NR','NU','NZ','OM','PA','PE','PF','PG','PH','PK','PL','PM','PN','PR','PS','PT','PW','PY','QA','RE','RO','RS','RU','RW','SA','SB','SC','SD','SE','SG','SH','SI','SJ','SK','SL','SM','SN','SO','SR','SS','ST','SV','SX','SY','SZ','TC','TD','TF','TG','TH','TJ','TK','TL','TM','TN','TO','TR','TT','TV','TW','TZ','UA','UG','UM','US','UY','UZ','VA','VC','VE','VG','VI','VN','VU','WF','WS','YE','YT','ZA','ZM','ZW']::text[])) then
    raise exception 'Choose a valid country reference code' using errcode='22023';
  end if;
  if v_name is null or char_length(v_name) not between 1 and 100 or v_name ~ '[[:cntrl:]]' then
    raise exception 'Enter a country display name (1 to 100 characters)' using errcode='22023';
  end if;
  -- Serialize additions: unique code/order, bounded catalogue, and audit are atomic.
  lock table public.wantiss_shopping_markets in share row exclusive mode;
  if exists(select 1 from public.wantiss_shopping_markets where country_code=v_code) then
    raise exception 'Country already exists; refresh the catalogue' using errcode='23505';
  end if;
  if (select count(*) from public.wantiss_shopping_markets) >= 250 then
    raise exception 'Catalogue limit reached' using errcode='22023';
  end if;
  select coalesce(max(sort_order),0) + 10 into v_order from public.wantiss_shopping_markets;
  insert into public.wantiss_shopping_markets(country_code,display_name,sort_order,is_listed)
    values(v_code,v_name,v_order,true) returning * into v_market;
  insert into public.wantiss_admin_audit_log(actor_user_id,action,resource_type,resource_id,reason,after_state)
    values(v_actor,'shopping_market_added','shopping_market',v_market.market_id::text,'Explicit Super Admin listing confirmation',to_jsonb(v_market));
  return v_market.market_id;
end;
$$;
revoke all on function private.wantiss_add_shopping_market(text,text) from public,anon,authenticated,service_role;
grant execute on function private.wantiss_add_shopping_market(text,text) to authenticated;

-- API entry remains invoker; the non-exposed helper enforces authorization itself.
create function public.wantiss_admin_add_shopping_market(p_country_code text,p_display_name text)
returns uuid language sql security invoker set search_path = ''
as $$ select private.wantiss_add_shopping_market(p_country_code,p_display_name); $$;
revoke all on function public.wantiss_admin_add_shopping_market(text,text) from public,anon,authenticated,service_role;
grant execute on function public.wantiss_admin_add_shopping_market(text,text) to authenticated;
