-- Phase 2.7: public presentation order, not a commercial or permission grant.
create function private.wantiss_validate_home_channel_publication()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  v_ids text[];
  v_id text;
  v_seen text[] := '{}'::text[];
begin
  if not (new.payload ? 'channel_order') then return new; end if;
  if jsonb_typeof(new.payload -> 'channel_order') is distinct from 'string' then
    raise exception 'Home channel order must be a string' using errcode='22023';
  end if;
  v_ids := string_to_array(new.payload ->> 'channel_order', ',');
  if coalesce(cardinality(v_ids),0) not between 1 and 7 then
    raise exception 'Keep at least one enabled Home channel' using errcode='22023';
  end if;
  foreach v_id in array v_ids loop
    if v_id not in ('favs','forYou','flash','locals','newArrivals','live','categories') or v_id = any(v_seen) then
      raise exception 'Invalid or duplicate Home channel' using errcode='22023';
    end if;
    v_seen := array_append(v_seen,v_id);
  end loop;
  return new;
end;
$$;
revoke all on function private.wantiss_validate_home_channel_publication() from public, anon, authenticated, service_role;
create trigger wantiss_home_channel_publication_guard before insert or update on public.wantiss_cms_content
for each row when (new.content_key='wantiss.home' and new.status='published')
execute function private.wantiss_validate_home_channel_publication();
