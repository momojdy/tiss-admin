# Phase 6 — Homepage source admission

Audit date 2026-12-06. Baselines [consumer e2efc3c](https://github.com/momojdy/tiss_tiss_beta/commit/e2efc3ce61537a2f3e4931fe53e05a74c198bb4b) and [Tiss Admin b71df93](https://github.com/momojdy/tiss-admin/commit/b71df93f3d3b7882b1a37a129739dcd930e2ca00). Business Space lives in the consumer repository. See the [Phase 5.2 source audit](PHASE_5_2_LISTING_SOURCE_AUDIT.md) for the original source inventory.

**All 20 work packages have a disposition.** The restricted 6.1 Goodies pilot completed and expired. Packages 6.2–6.20 remain gated and have no integrated Home listing adapter. Public release coverage is 0 of 20. Source systems can qualify independently.

| Package | Buyer and source evidence | Business Space, Tiss Admin and outstanding dependency |
|---|---|---|
| 6.1 Goodies | Closed pilot. PH buyer product and merchant paths used the approved Goodies source and original detail routes. | Dedicated Business Space product controls and Tiss Admin Goodies operations and Phone preview were exercised. The live worker shut down at expiry. The tested last-product withdrawal migration awaits application. See the [pilot closure](PHASE_6_1_COMPLETION_20261205.md). |
| 6.2 Globiz | Founder deferred this package because the feature and catalogue have yet to be built. | Resume once the catalogue owner, destinations, shipping terms and source pricing are established. Other packages can proceed independently. |
| 6.3 Prezo | The standalone entry has no verified connected campaign repository. | Prezo is platform-managed in Business Space. Establish how approved campaigns, inventory, preorder dates and funding state reach buyers and authorized operators. |
| 6.4 Bidz | Original route and fixture-backed homepage exist. No verified auction inventory or authoritative end time. | Require seller publication and staff moderation tied to the source that owns bid state, currency and deadlines. |
| 6.5 Stayz | Buyer reads `stayz_listings_view` and uses the feature availability RPCs. All six source listings are paused and unpublished. | Country verification is implemented in Tiss Admin and visible in Business Space. Founder approved undated browsing in the verified property's own shopping market. Buyer Home and search integration remains open. See [Stayz decision and source verification](#stayz-decision-and-source-verification). |
| 6.6 Habita | Property UI and preview models exist. No verified live property offer source. | Require the real owner/agent publication workflow, staff moderation, and approved location privacy and listing visibility. |
| 6.7 Rideza | Original route and preview rentals and sales exist. No verified fleet or booking offer source. | Require availability, rental/sale pricing and vendor vehicle approval with staff moderation. |
| 6.8 Flyz | The inspected buyer paths use flight and price fixtures. Airport data and social moments have separate purposes. | Verify the flight provider, authoritative itinerary and expiring quotes, and the authorized operator path. |
| 6.9 Glowz | Bundled provider/service data and local state. No verified appointment inventory. | Require provider credential and publication authority, slot availability and staff moderation. |
| 6.10 Services | Preview fixtures exist. No verified live service or job offer source. | Require provider or employer publication and moderation with explicit public/private treatment of offers, applications and requests. |
| 6.11 Gatherz | The normal standalone fallback uses the demo event repository. | Require a verified organizer and staff workflow connected to actual sellable events, ticket capacity and dates. |
| 6.12 Arts & Lits | The inspected commercial catalogue is preview data. | Require publishing rights, seller/staff publication, edition/stock/access authority and canonical `artsLits` identity. |
| 6.13 Konsoliss | Real booking route authority with 16 rows. Zero routes have both service verification and requests enabled. | Dedicated Tiss Admin route operations exist. Business Space treats Konsoliss as platform-managed. Require a verified offer and approved destination, market and quote/checkout scope. Exclude private parcel, quote and tracking data. |
| 6.14 Sourcing+ | Existing channel ID. No verified sourcing offer source or customer handoff. | Confirm the owner of the offers, provider approval and fulfillment workflow. |
| 6.15 Lutz | No verified raffle inventory or rules. | Require applicable lawful market, age and participation approval and an authorized operator workflow. Potssy has a separate identity. |
| 6.16 Dealz | Goodies and Stayz have their own promotion authority. No verified independent Dealz inventory. | Confirm which source-owned promotions may appear on Dealz. Preserve campaign limits, expiry and eligibility at the source. |
| 6.17 Streamz | No verified eligible entertainment catalogue. | Require catalog rights, geographic license scope, entitlement and provider/staff publication. |
| 6.18 Frenzies | Buyer calls `frenzies_get_tournaments`. Six source rows report open. | Platform-managed in Business Space. No verified Tiss Admin tournament admission or market policy for Home. Confirm organizer authority, regional and participation rules for entry fees and prizes, and remaining capacity. |
| 6.19 Woulib | Demo ride service. No verified public ride or delivery offer feed. | Require authorized provider and dispatch coverage, eligibility and availability. Keep live driver location and trip records private. |
| 6.20 Topup | No verified airtime or data product catalogue. | Require provider, supported market and denomination, settlement currency, and current availability. Wallet/ledger records are outside this source. |

## Live and local verification

- The [read-only Phase 6 SQL verifier](phase6_live_verify.sql) checked every public discovery, search and media release decision for all 20 feature IDs and all five currently listed markets (CA, DO, HT, PH, US). All 300 decisions denied access. The market list shows the existing shopping contexts and grants no feature-specific approval.
- Live Supabase has two disabled Goodies adapters, the expired PH internal-preview pointer and two retained private Goodies candidates. The separate [expiry verifier](phase6_1_expiry_verify.sql) confirmed the pilot job was absent and the worker closed. The live migration ledger does not contain the 6.1 empty-merchant correction or the Phase 3 search migrations.
- The verification used schema and aggregate source metadata. Generic Business Space reads from `listings` and `feature_orders` have no matching relations in the inspected schema. A screen, a fixture, a source row count and a denied release decision do not establish a positive vendor-to-buyer listing lifecycle.
- Consumer Home discovery, listing contract, feature entry, Goodies and original feature route tests passed. Consumer Konsoliss and Services fixture suites, configured lint, and TypeScript passed. Tiss Admin Home listing, Goodies ops and preview, native navigation text, feature shortcut, Konsoliss and Goodies suites and TypeScript passed. No new native run or positive transaction was performed for the deferred features.
- Only the paired documentation and read-only SQL check changed. Application code, database schema and source records were preserved. No deployment.

## Stayz decision and source verification

The founder approved two rules for Stayz on Wantiss Home and search. Published, eligible properties may appear before date selection, and each property may appear only in the shopping market matching its verified physical country. A property with no verified country stays hidden. After date selection, the existing Stayz availability check applies for the selected booking mode.

Live Supabase exposes published listings through `stayz_listings_view`. Its bookability predicate requires a verified business, and the existing Stayz API checks selected date ranges. All six live properties were paused and unpublished when this work was verified. Their source rows had no explicit property country. The buyer view's fallback to Haiti and the business's country are outside the verification decision.

### Country verification and operator status

- **Tiss Admin → Ecosystem → Stays → Properties.** The linked page reads real Stayz properties. Staff with the existing Stayz publication permissions can select the physical country from the existing shopping catalogue and can clear stale verification. The action checks the source location and previous review versions to reject stale edits. It does not publish the property.
- **Business Space → Stayz → Listings.** The scoped merchant RPC shows the country and source eligibility for the owning business. It uses the existing Stayz membership check and returns up to the 100 most recently updated properties in the UI. The property edit and publish workflow remains a separate integration.
- **Source eligibility.** The private predicate requires an explicitly verified country, its listed market, a published and bookable property, and the matching market ID. A relocation or ownership transfer clears verification. Listing pause, business restriction and market delisting suppress eligibility. The buyer Home/search feed, exact detail handoff, media and release controls still need integration.
- **Verification.** The paired disposable PostgreSQL suites exercise unauthorized calls, shop-market isolation, merchant ownership, stale reviews, source withdrawal and country reset. Admin tests exercise save, reload, view-only controls and conflicting edits. Business Space tests exercise its real feature page and isolation across accounts and businesses. The migration remains unapplied, and there is no production release.

## Restarting a deferred work package

Use the existing feature's published projection, approved shopping-market mapping, source-owned price and availability, and an exact source detail handoff. Exercise an authorized source publication and withdrawal, buyer discovery and exact-match revalidation, and Admin visibility in the same test scope. Keep review and release separate from implementation. Start with the source dependencies in the register and obtain founder decisions about unresolved rules before implementing them.
