# Phase 3 search experience

## Founder decisions

- Store private search history on each device, with a separate history per signed-in account. Send only aggregate measurements to Tiss Admin. The trending panel uses canonical listing titles derived from aggregate search results. It never displays an individual shopper's query.
- Open verified Wantiss listing QR codes and exact barcode matches from eligible feature listings. The registry supports feature, listing kind, and original source identity. Goodies is the current listing adapter. Other features need their authoritative discovery adapter, exact-code registration, and a verified destination before their listings can appear.
- Run visual matching on Wantiss infrastructure across eligible indexed listing photos. Photos are resized on the device and converted to a 64-bit difference signature. Wantiss receives this signature, checks search and media eligibility, and compares it against version-bound signatures for verified listing images. There is no third-party provider, uploaded query image, or per-user image history.

## Work packages

| Package | Implementation |
| --- | --- |
| 3.1 and 3.6 | Shared Home search input and Wantiss → Sell Joy → Buy Happiness animation in Consumer and Tiss Admin, with matching source and preserved typography and border. |
| 3.2 and 3.3 | Gated Goodies backend matches product names, merchant names, and descriptions. While the input is focused, suggestions use short debounced requests against the same eligible search surface. |
| 3.4 | Ten recent explicit submissions per local account, with a clear action. Autocomplete typing is excluded. |
| 3.5 and 3.13 | Seven-day aggregate counts, thresholded canonical listing suggestions, and a permission-checked Search activity panel in the existing Admin Home editor. Result counts are suppressed at low volume. Admin receives no query log or shopper identifier. Cursor pages, filters, and autocomplete do not increment submission totals. |
| 3.7–3.9 | Results open in a separate surface using the existing Goodies cards. Filters apply to the server query and cursor. The original Goodies destination revalidates buyer context, release, and current source revision through a search-specific handoff. |
| 3.10 and 3.11 | Homepage scan and photo actions open the existing Expo SDK camera and gallery APIs. Verified codes use the canonical Wantiss HTTPS listing path, an issued token, or an exact registered barcode. Business Space can register a Goodies code only for a product managed by an authorized owner or admin. |
| 3.12 | Version-bound hosted visual matching uses verified public listing images. The operator backfill script reads those images from Wantiss Storage and verifies object ETags. A replaced photo invalidates its old match. |

The original Home layout, search palette, carousel, and navigation remain. The new result, capture, and optional focus panels are shown only through their respective search interactions. All feature results are still subject to the authoritative market, source and release checks. Phase 3 does not make any unreleased feature public and does not reopen the expired Goodies pilot.

## Verification and release boundary

- The PostgreSQL 17.6 regression verifies search-only filtering and routing, authorization denials, vendor-issued QR codes, exact barcode matching, similar and unrelated signatures, stale image rejection, and aggregate visibility.
- The consumer search-input tests exercise focus, query updates, submit, and capture callbacks. The paired Admin parity suite checks the shared inputs and slogan order. Both TypeScript checks passed. The consumer Home structural regressions and configured lint passed. Consumer web and both Admin native-platform Expo exports passed. A controlled Chromium run mounted the real SearchBar and results components, then verified recents, canonical trends, autocomplete, submit, filtering, original-source handoff and the aggregate submission boundary.
- The code and migrations can be reviewed in both repositories. The image backfill is operator-only and defaults to read-only verification. No backfill, app deployment, live migration, public activation, or commercial fixture was applied to Wantiss.
- A broader roll-out still requires native camera/gallery acceptance, a reviewed image backfill, a release decision, and a verified source adapter for each additional feature. Similarity is a thumbnail comparison, so strongly cropped or rotated images may return no match.
- Two unrelated design-preview assertions, for the immersive quick menu and Showcase separation, also fail at the unchanged consumer baseline.

Migrations `20261206143336_wantiss_search_browse_tools_v1.sql`, `20261206143846_wantiss_search_aggregate_metrics_v1.sql`, and `20261206144017_wantiss_search_verified_media_lookup_v1.sql` are additive to the Phase 3.2 migration. None has been applied to live Supabase.
