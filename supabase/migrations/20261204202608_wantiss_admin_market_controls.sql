-- Phase 1.9: extend existing Super Admin catalogue authority, never grant direct writes.
create function private.wantiss_market_admin_catalogue()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.wantiss_has_permission('content.publish','manage')
     or not exists(select 1 from public.wantiss_admin_staff s where s.user_id=(select auth.uid()) and s.role='super_admin' and s.status='active') then
    raise exception 'Super Admin authorization required' using errcode='42501';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(m) order by m.sort_order,m.country_code) from public.wantiss_shopping_markets m),'[]'::jsonb);
end;
$$;
revoke all on function private.wantiss_market_admin_catalogue() from public,anon,authenticated,service_role;
grant execute on function private.wantiss_market_admin_catalogue() to authenticated;
create function public.wantiss_admin_shopping_markets()
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.wantiss_market_admin_catalogue(); $$;
revoke all on function public.wantiss_admin_shopping_markets() from public,anon,authenticated,service_role;
grant execute on function public.wantiss_admin_shopping_markets() to authenticated;

create function private.wantiss_edit_shopping_market(p_market_id uuid,p_expected jsonb,p_display_name text,p_is_listed boolean,p_swap_with uuid,p_expected_swap jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_before public.wantiss_shopping_markets%rowtype;
  v_after public.wantiss_shopping_markets%rowtype;
  v_other public.wantiss_shopping_markets%rowtype;
  v_other_after public.wantiss_shopping_markets%rowtype;
  v_name text := btrim(p_display_name);
  v_temporary integer;
begin
  if v_actor is null or not public.wantiss_has_permission('content.publish','manage')
     or not exists(select 1 from public.wantiss_admin_staff s where s.user_id=v_actor and s.role='super_admin' and s.status='active') then
    raise exception 'Super Admin authorization required' using errcode='42501';
  end if;
  if p_market_id is null or v_name is null or char_length(v_name) not between 1 and 100 or v_name ~ '[[:cntrl:]]'
     or p_is_listed is null or (p_swap_with is null) <> (p_expected_swap is null) or p_swap_with=p_market_id then
    raise exception 'Invalid market change' using errcode='22023';
  end if;
  lock table public.wantiss_shopping_markets in share row exclusive mode;
  select * into v_before from public.wantiss_shopping_markets where market_id=p_market_id;
  if not found or to_jsonb(v_before) is distinct from p_expected then
    raise exception 'Catalogue changed; reload before retrying' using errcode='40001';
  end if;
  if p_swap_with is not null then
    select * into v_other from public.wantiss_shopping_markets where market_id=p_swap_with;
    if not found or to_jsonb(v_other) is distinct from p_expected_swap then
      raise exception 'Catalogue changed; reload before retrying' using errcode='40001';
    end if;
    -- Serialize with the add operation; temporarily use a free order to preserve the unique constraint.
    select max(sort_order)+1 into v_temporary from public.wantiss_shopping_markets;
    update public.wantiss_shopping_markets set sort_order=v_temporary where market_id=p_market_id;
    update public.wantiss_shopping_markets set sort_order=v_before.sort_order where market_id=p_swap_with returning * into v_other_after;
    update public.wantiss_shopping_markets set sort_order=v_other.sort_order where market_id=p_market_id;
    insert into public.wantiss_admin_audit_log(actor_user_id,action,resource_type,resource_id,reason,before_state,after_state)
      values(v_actor,'shopping_market_reordered','shopping_market',p_swap_with::text,'Explicit Super Admin ordering confirmation',to_jsonb(v_other),to_jsonb(v_other_after));
  end if;
  update public.wantiss_shopping_markets set display_name=v_name,is_listed=p_is_listed where market_id=p_market_id returning * into v_after;
  if to_jsonb(v_before) is distinct from to_jsonb(v_after) then
    insert into public.wantiss_admin_audit_log(actor_user_id,action,resource_type,resource_id,reason,before_state,after_state)
      values(v_actor,'shopping_market_updated','shopping_market',p_market_id::text,'Explicit Super Admin catalogue confirmation',to_jsonb(v_before),to_jsonb(v_after));
  end if;
  return to_jsonb(v_after);
end;
$$;
revoke all on function private.wantiss_edit_shopping_market(uuid,jsonb,text,boolean,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.wantiss_edit_shopping_market(uuid,jsonb,text,boolean,uuid,jsonb) to authenticated;
create function public.wantiss_admin_update_shopping_market(p_market_id uuid,p_expected jsonb,p_display_name text,p_is_listed boolean,p_swap_with uuid default null,p_expected_swap jsonb default null)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.wantiss_edit_shopping_market(p_market_id,p_expected,p_display_name,p_is_listed,p_swap_with,p_expected_swap); $$;
revoke all on function public.wantiss_admin_update_shopping_market(uuid,jsonb,text,boolean,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.wantiss_admin_update_shopping_market(uuid,jsonb,text,boolean,uuid,jsonb) to authenticated;
