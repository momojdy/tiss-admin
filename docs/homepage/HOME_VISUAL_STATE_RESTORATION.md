# Home visual continuity and state restoration — before Phase 2.4

Date: 2026-12-05 Asia/Manila. Founder approved restoring the original visual richness and completing state designs without fake listings/offer placeholders. This is a corrective package between 2.3 and 2.4, not an additional numbered roadmap phase. Scope: Consumer Home and paired Tiss Admin Content Editor. All other feature pages remain outside this change.

## Delivered
- Recovered the original two-column, six-tile geometry from consumer pre-2.1 HomeFeed at 474b3e949ad6d95672056744a95b057505715790 (190/250/200 and 250/190/240 point heights, 12pt gaps and corner radii, cream/pink/neutral palette). These are abstract decorative surfaces with no listing IDs, product names, fake prices, images, click targets or accessibility listing semantics. A prominent readable state message sits over the affected region, not the full screen. The overlay uses normal-flow content rather than a fixed-height text box; artwork is behind it. Existing navigation, search, feature shortcuts, carousel gesture and bottom navigation design preserved.
- Restore original 156pt collapsing two-card teaser silhouette and lavender banner with four slots. Ineligible, pending, missing or offline commercial content uses neutral brand/editorial presentation without voucher values, discounts, countdowns, redemption controls or live commercial asset images. Eligible published promotional rendering keeps the existing market gate. Ineligible floating promo popup remains absent; do not cover navigation with a fabricated floating offer.
- Shared portable `homeStatePresentation.ts` and actual React Native `HomeStateSurface.tsx` are identical between consumer/admin. CMS state defaults are also identical. 30 editable text fields, including the prior pending message, new state titles/messages, recovery labels and neutral presentation copy. No new asset is required, since all fallback art is geometric. Existing CMS publication/permission rules remain; no live publication or locale expansion.
- Actual consumer checks existing NetInfo connectivity, login market context and Home CMS retrieval status. Unknown connectivity does not mean offline. CMS request scope remains account/market-bound, timeout remains 10 seconds; offline masks and clears prior promotion data, cancels requests, reconnect initiates a fresh read. Retry invokes real CMS retry or existing market retry when applicable; market unavailable opens real country selector; true empty non-default channel may select For you when a source exists. No source means pending, never true empty. No artificial loading timer.
- Admin offers all fourteen state choices, isolated from live customer data. The populated-layout specimen uses non-commercial geometric samples only; preview retry simulates loading and market action opens isolated selector. State controls and manual editable copy remain in existing Content Editor.

## State acceptance matrix
| State | Consumer integration | Admin preview |
| --- | --- | --- |
| Pending | Actual no-provider state | Shared surface |
| Idle | Shared design; source activation not yet available | Simulated |
| Initial loading | Actual market/CMS lifecycle; indicator | Simulated |
| Empty | Validated resource mapping; live source not registered | Simulated |
| Error without data | Actual market/CMS failure and real recovery actions | Simulated |
| Offline | Actual NetInfo; safe clear/reconnect | Simulated |
| Unavailable | Actual absent effective listed market; choose market | Simulated |
| Permission denied | Existing real market selector; additional Home surface design | Simulated |
| Ready | Shared content-slot design; domain renderer/provider deferred | Simulated |
| Refreshing | CMS lifecycle tracked; actual feed populated surface needs provider/renderer | Simulated |
| Loading more | Shared footer indicator and skeleton; page append deferred | Simulated |
| Partial | Shared notice/data slot; live provider deferred | Simulated |
| Error with data | Shared recovery notice; safe retained feed/cache deferred | Simulated |
| Stale | Shared expiry guard; future feed/cache integration deferred | Simulated |

No real channel provider or verified commercial entry renderer exists yet; the consumer does not inject fabricated ready data. Actual channel refresh, pagination, cache retention and feed retry require later authorized packages and live discovery adapters. All state layouts tested with compiled component stubs, not physical screenshots or pixel-level native visual acceptance. Existing permissions remain authoritative. No changes to vendor runtime, database schema, live catalogue or CMS publication. No app/Edge Function deployment.

## Repository evidence
- Consumer visual restore [4a0ae59](https://github.com/momojdy/tiss_tiss_beta/commit/4a0ae59740e4f20677352a2550dfd12a4701bd53), actual lifecycle and responsive correction [e135930](https://github.com/momojdy/tiss_tiss_beta/commit/e135930cf34d50af8bcb855c707385a67dcb8d5e), state tests [5576ff3](https://github.com/momojdy/tiss_tiss_beta/commit/5576ff3e19c53d26ca708023344893c3ff49fae4).
- Admin visual restore [ce33118](https://github.com/momojdy/tiss-admin/commit/ce331183998d65a26d2f171d68ad063659594e6d), state correction [4a2e9d9](https://github.com/momojdy/tiss-admin/commit/4a2e9d9548b467aae728c5b7597e0d35e73bfe14), parity tests [425b3c8](https://github.com/momojdy/tiss-admin/commit/425b3c88ce74fb8f2aad161c3018f05caa1472fc).
- Verified matching blobs: surface 53b093f97421118479c03527a475ffe309bb3a36; state model 002accb34f8a6b8f438331d7f8a012bb83072ddd; CMS defaults 9e2c24c4941b8d2f63d629c06a1d465bcb648ab3.
- Six shared state tests, one per-app integration/parity test, one actual CMS lifecycle regression in consumer. All 14 states and 30 editable fields exercised; recovery callbacks, source data suppression, original geometry, stale/offline isolation and neutral promo safety tested.
- Final Admin [CI 47427464361](https://github.com/momojdy/tiss-admin/actions/runs/47427464361) SUCCESS: 67/67 Home/market/channel/parity, 74/74 Goodies admin, 12/12 Konsoliss, isolated backend checks, TypeScript, Android and iOS exports. Consumer [CI 47427444783](https://github.com/momojdy/tiss_tiss_beta/actions/runs/47427444783): Home/host, Konsoliss regression and TypeScript steps passed; final web export still running at report checkpoint. Previous consumer code-only [CI 47427196979](https://github.com/momojdy/tiss_tiss_beta/actions/runs/47427196979) SUCCESS, 106/106 Home/host, 63/63 Konsoliss, TypeScript/web export; not substituted for later test-commit outcome. [Broader consumer CI 47427444753](https://github.com/momojdy/tiss_tiss_beta/actions/runs/47427444753) settlement job passed; final conclusion pending. Prior unrelated Expo Doctor and Services issues not claimed fixed.

## Permanent acceptance rule
Both READMEs require visual continuity and comprehensive state coverage for all phases/features; this correction fulfills the approved direction for Home. Do not label unavailable data as success or remove the visual layout. Report which states are actually wired versus preview-only, source prerequisites, native visual evidence, publication and permission tests. Phase 2 remains 3/8 implemented (37.5%). Stop before 2.4. No further founder decision required for this correction.

## Final acceptance readback

Final consumer CI 47427444783 SUCCESS: 113/113 Home/market/channel/auth/host and 63/63 Konsoliss tests, zero failures/skips, TypeScript and web export passed. Admin final CI 47427464361 SUCCESS: 67/67 Home/market/channel/parity, 74/74 Goodies admin, 12/12 Konsoliss, TypeScript and Android/iOS exports. Broader consumer CI 47427444753: Goodies cross-role 47/47, settlement and Edge jobs and web export passed; existing Expo Doctor SDK mismatch (19/20) failed overall validation and downstream local API job skipped. Services validation failure pre-existing. State designs and scoped automated acceptance complete; native visual acceptance and real feed provider/rendering are not certified. Phase 2 remains 3/8, stop before 2.4.
