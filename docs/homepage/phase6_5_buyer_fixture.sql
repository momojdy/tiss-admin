-- Extends the disposable discovery workflow with the Stayz source shape.
-- Session, release, capability, market and search helpers come from the actual migrations.
create table public.stayz_listings (
  id uuid primary key, business_id uuid not null references public.businesses(id),
  name text not null, description text, location text not null, latitude numeric,
  longitude numeric, details jsonb, published boolean not null,
  moderation_status text not null, updated_at timestamptz not null default now()
);
create function public.stayz_listing_is_bookable(listing uuid) returns boolean language sql stable as $$
  select exists (
    select from public.stayz_listings l join public.businesses b on b.id = l.business_id
    where l.id = listing and l.published and b.verification = 'verified'
  );
$$;
