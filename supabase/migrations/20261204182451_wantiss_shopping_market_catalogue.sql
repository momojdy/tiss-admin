-- Phase 1.3: founder-approved shopping country catalogue only.
-- Listing a country does not release any feature, grant merchant access,
-- or establish a default customer market.
create table public.wantiss_shopping_markets (
  market_id uuid primary key default gen_random_uuid(),
  country_code text not null unique check (country_code ~ '^[A-Z]{2}$'),
  display_name text not null check (char_length(display_name) between 1 and 100 and display_name = btrim(display_name)),
  sort_order integer not null unique check (sort_order >= 0),
  is_listed boolean not null default false
);

comment on table public.wantiss_shopping_markets is
  'Approved shopping country catalogue only; independent of account region, delivery, currency, merchant activation and feature release.';

alter table public.wantiss_shopping_markets enable row level security;
revoke all on table public.wantiss_shopping_markets from public, anon, authenticated;
grant select on table public.wantiss_shopping_markets to authenticated;
create policy shopping_markets_read_listed
  on public.wantiss_shopping_markets for select
  to authenticated using (is_listed);

-- Exact countries approved by the founder, in the supplied order.
insert into public.wantiss_shopping_markets (country_code, display_name, sort_order, is_listed)
values
  ('HT', 'Haïti', 10, true),
  ('DO', 'Dominican Republic', 20, true),
  ('PH', 'Philippines', 30, true),
  ('US', 'USA', 40, true),
  ('CA', 'Canada', 50, true);
