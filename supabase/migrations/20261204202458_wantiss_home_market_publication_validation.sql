-- Enforce the existing Home editor targeting contract at publication, including stale editors.
-- Drafts can retain old targeting for repair. Other CMS keys and permission checks are untouched.
create function private.wantiss_validate_home_market_publication()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  v_key text;
  v_parts text[];
  v_part text;
  v_ids uuid[];
  v_id uuid;
  v_listed integer;
begin
  if new.content_key <> 'wantiss.home' or new.status <> 'published' then return new; end if;
  if jsonb_typeof(new.payload) <> 'object' then
    raise exception 'Home content must be an object' using errcode='22023';
  end if;
  foreach v_key in array array['teaser_market_ids','banner_market_ids','popup_market_ids'] loop
    if not (new.payload ? v_key) then continue; end if;
    if jsonb_typeof(new.payload -> v_key) <> 'string' then
      raise exception 'Home market targeting must be a comma-separated UUID string' using errcode='22023';
    end if;
    if btrim(new.payload ->> v_key) = '' then continue; end if;
    v_parts := string_to_array(new.payload ->> v_key, ',');
    if cardinality(v_parts) > 250 then raise exception 'Too many targeted markets' using errcode='22023'; end if;
    v_ids := '{}'::uuid[];
    foreach v_part in array v_parts loop
      v_part := btrim(v_part);
      if v_part !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'Invalid Home market UUID' using errcode='22023';
      end if;
      v_id := v_part::uuid;
      if v_id = any(v_ids) then raise exception 'Duplicate Home market UUID' using errcode='22023'; end if;
      v_ids := array_append(v_ids, v_id);
    end loop;
    -- Hold listed rows through commit: a concurrent unlisting cannot race validation.
    perform 1 from public.wantiss_shopping_markets m where m.market_id = any(v_ids) and m.is_listed for share;
    select count(*) into v_listed from public.wantiss_shopping_markets m where m.market_id = any(v_ids) and m.is_listed;
    if v_listed <> cardinality(v_ids) then
      raise exception 'A targeted Home market is no longer listed. Reload countries and repair targeting.' using errcode='22023';
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function private.wantiss_validate_home_market_publication() from public, anon, authenticated, service_role;
create trigger wantiss_home_market_publication_guard before insert or update on public.wantiss_cms_content
  for each row when (new.content_key = 'wantiss.home' and new.status = 'published')
  execute function private.wantiss_validate_home_market_publication();
