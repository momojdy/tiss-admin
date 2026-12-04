-- Phase 1.5: explicit customer browsing preference, separate from account and fulfillment location.
create table public.wantiss_shopping_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  market_id uuid not null references public.wantiss_shopping_markets(market_id) on delete restrict,
  updated_at timestamptz not null default statement_timestamp()
);
comment on table public.wantiss_shopping_preferences is
  'Explicit confirmed browsing market only. Physical-country defaults are not saved; this does not authorize fulfillment.';
alter table public.wantiss_shopping_preferences enable row level security;
revoke all on public.wantiss_shopping_preferences from public, anon, authenticated, service_role;
grant select on public.wantiss_shopping_preferences to authenticated;
grant insert (user_id, market_id), update (user_id, market_id) on public.wantiss_shopping_preferences to authenticated;

create policy shopping_preference_read_own on public.wantiss_shopping_preferences
  for select to authenticated using ((select auth.uid()) = user_id);
create policy shopping_preference_insert_own_listed on public.wantiss_shopping_preferences
  for insert to authenticated with check (
    (select auth.uid()) = user_id and exists (
      select 1 from public.wantiss_shopping_markets m where m.market_id = wantiss_shopping_preferences.market_id and m.is_listed
    )
  );
create policy shopping_preference_update_own_listed on public.wantiss_shopping_preferences
  for update to authenticated using ((select auth.uid()) = user_id) with check (
    (select auth.uid()) = user_id and exists (
      select 1 from public.wantiss_shopping_markets m where m.market_id = wantiss_shopping_preferences.market_id and m.is_listed
    )
  );

create function private.wantiss_stamp_shopping_preference()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  new.updated_at := statement_timestamp();
  return new;
end;
$$;
revoke all on function private.wantiss_stamp_shopping_preference() from public, anon, authenticated, service_role;
create trigger wantiss_stamp_shopping_preference before update on public.wantiss_shopping_preferences
  for each row execute function private.wantiss_stamp_shopping_preference();
-- Supports the FK when catalogue administration checks/removes a referenced row.
create index wantiss_shopping_preference_market_idx on public.wantiss_shopping_preferences(market_id);
