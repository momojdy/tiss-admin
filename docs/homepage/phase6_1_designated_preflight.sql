-- Read-only primary-project preflight for founder-designated test identities.
-- psql variables (private operator input only):
-- vendor_email, staff_email, store_name, market_code.
-- Never commit real account identifiers, session identifiers, credentials or
-- output containing personal information. No auth impersonation or enrollment.
with input as (
 select lower(btrim(:'vendor_email')) vendor_email,
 lower(btrim(:'staff_email')) staff_email,
 lower(btrim(:'store_name')) store_name,upper(btrim(:'market_code')) market_code
), targets as (
 select 'vendor' label,vendor_email email from input
 union all select 'staff',staff_email from input
), identities as (
 select t.label,u.id,
 coalesce(u.email_confirmed_at is not null and u.deleted_at is null and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=now()),false) identity_eligible,
 exists(select 1 from public.account_modes a where a.user_id=u.id and a.mode='buyer') buyer_registered,
 exists(select 1 from public.account_modes a where a.user_id=u.id and a.mode<>'buyer') other_mode_registered,
 exists(select 1 from public.wantiss_admin_account_restrictions r where r.target_user_id=u.id and r.scope in ('all','GoodiesCustomer') and r.status='active' and r.starts_at<=now() and (r.ends_at is null or r.ends_at>now())) customer_restricted,
 exists(select 1 from public.wantiss_admin_staff s where s.user_id=u.id and s.status='active' and u.email_confirmed_at is not null and (s.invitation_expires_at is null or s.invitation_expires_at>now()) and (s.invited_at is null or s.invitation_expires_at is null) and (s.role='super_admin' or exists(select 1 from public.wantiss_admin_permission_grants g where g.staff_user_id=s.user_id and g.permission_key='goodies.ops' and g.revoked_at is null and (g.expires_at is null or g.expires_at>now()) and g.access_level in ('view','edit','manage')))) staff_view_eligible
 from targets t left join auth.users u on lower(u.email)=t.email
), merchant as (
 select distinct b.id,r.eligible region_eligible,r.market_id,e.eligible merchant_eligible,
 a.eligible available,
 (select count(*) from public.goodies_products p cross join lateral wantiss_discovery_private.goodies_availability_at('product',p.id,now()) x where p.business_id=b.id and p.restriction='none' and x.eligible and wantiss_discovery_private.goodies_price_eligible('product',p.id)) available_standard_products
 from public.businesses b join public.goodies_store_schedules s on s.business_id=b.id cross join input i
 cross join lateral wantiss_discovery_private.goodies_regional_eligibility(b.id) r
 cross join lateral wantiss_discovery_private.goodies_merchant_eligibility(b.id) e
 cross join lateral wantiss_discovery_private.goodies_availability_at('merchant',b.id,now()) a
 where lower(btrim(s.store_name))=i.store_name
), market_matrix as (
 select m.country_code,
 (select count(*) from public.businesses b cross join lateral wantiss_discovery_private.goodies_regional_eligibility(b.id) r cross join lateral wantiss_discovery_private.goodies_merchant_eligibility(b.id) e where r.eligible and e.eligible and r.market_id=m.market_id) eligible_merchants,
 (select count(*) from (values ('discover'),('search'),('viewMedia')) cap(name) cross join lateral wantiss_discovery_private.discovery_release_decision('goodies',m.market_id,cap.name) d where d.allowed is false and d.reason='RELEASE_NOT_APPROVED') closed_capabilities
 from public.wantiss_shopping_markets m where m.is_listed
), summary as (
 select (select count(*) from identities where label='vendor' and id is not null) vendor_identity_count,
 (select count(*) from identities where label='staff' and id is not null) staff_identity_count,
 (select count(*) from identities where identity_eligible and buyer_registered and not other_mode_registered and not customer_restricted) buyer_only_eligible_designations,
 (select count(*) from identities where label='vendor' and identity_eligible and buyer_registered and other_mode_registered and not customer_restricted) dual_mode_vendor_buyer_designations,
 (select count(*) from merchant) merchant_matches,
 (select count(*) from merchant m join public.wantiss_shopping_markets mk on mk.market_id=m.market_id cross join input i where m.region_eligible and m.merchant_eligible and mk.is_listed and mk.country_code=i.market_code) eligible_designated_merchant_matches,
 (select coalesce(sum(m.available_standard_products),0) from merchant m join public.wantiss_shopping_markets mk on mk.market_id=m.market_id cross join input i where m.region_eligible and m.merchant_eligible and mk.is_listed and mk.country_code=i.market_code) available_standard_products,
 (select count(distinct m.id) from merchant m join public.business_members bm on bm.business_id=m.id join identities i on i.id=bm.user_id where i.label='vendor' and i.identity_eligible and bm.role in ('owner','admin')) vendor_authorized_merchant_matches,
 (select count(*) from identities where label='staff' and identity_eligible and staff_view_eligible) staff_view_eligible_designations,
 (select count(*) from wantiss_discovery_private.source_adapters where enabled) enabled_adapters,
 (select count(*) from wantiss_discovery_private.feature_release_current) release_pointers,
 (select count(*) from wantiss_discovery_private.candidates) candidates,
 (select count(*) from wantiss_discovery_private.goodies_media_dimensions) measurements,
 (select count(*) from market_matrix) listed_markets,
 (select coalesce(sum(closed_capabilities),0) from market_matrix) closed_market_capabilities
)
select jsonb_build_object('summary',to_jsonb(s),
 'market_matrix',(select jsonb_agg(to_jsonb(m) order by country_code) from market_matrix m),
 'readiness',case
 when s.enabled_adapters<>0 or s.release_pointers<>0 or s.candidates<>0 or s.closed_market_capabilities<>s.listed_markets*3 then 'STOP_GATE_NOT_CLOSED'
 when s.vendor_identity_count<>1 or s.staff_identity_count<>1 or s.merchant_matches<>1 then 'STOP_AMBIGUOUS_IDENTITY_OR_MERCHANT'
 when s.eligible_designated_merchant_matches<>1 or s.vendor_authorized_merchant_matches<>1 or s.staff_view_eligible_designations<>1 then 'STOP_ROLE_OR_MARKET_ELIGIBILITY'
 when s.available_standard_products=0 then 'STOP_NO_AVAILABLE_STANDARD_PRODUCT'
 when s.buyer_only_eligible_designations=0 and s.dual_mode_vendor_buyer_designations=0 then 'STOP_ELIGIBLE_BUYER_IDENTITY_REQUIRED'
 when s.buyer_only_eligible_designations=0 then 'PRECHECK_DUAL_MODE_SESSION_ENROLLMENT_REQUIRED'
 else 'PRECHECK_ONLY_SESSION_INSTALLATION_AND_ACTIVATION_STILL_REQUIRED' end) as preflight
from summary s;
