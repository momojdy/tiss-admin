# Phase 2.1 — Connect channel selection to actual screen state

Date: 2026-12-05 Asia/Manila. The original WANTISS_Main_Homepage_Master_Plan.txt was recovered and directly reviewed. Governing Phase 2 roadmap (verbatim):

> PHASE 2 — HOMEPAGE CHANNEL NAVIGATION
>
> 2.1 Connect channel selection to actual screen state.
> 2.2 Define shared channel data contract.
> 2.3 Implement independent channel content mechanism.
> 2.4 Preserve scroll position per channel.
> 2.5 Implement channel caching.
> 2.6 Implement channel loading and error handling.
> 2.7 Allow admin to enable, disable and reorder channels.
> 2.8 Verify horizontal scrolling and gestures.
>
> Existing channels: Favs, For you, Flash, Locals, New Arrivals, Live, Categories.
> Completion: channels have actual state, independent retrieval, cache, scroll preservation and enabled/disabled behavior. Final channel business logic is implemented in Phase 13 after discovery and promotion dependencies. Do not fake data in the interim.

## Scope and implementation

- Replaced MainTabSelector's private visual-only selection with a controlled channel ID owned by HomeScreen. For you remains the default. All seven choices, including the formerly inert Categories link, now drive the same state supplied to HomeFeed. Stable UI IDs are independent of CMS labels. Repeated selection is idempotent; unknown IDs ignored; a different login scope resolves to the default. Market changes do not themselves change the selected channel when the login scope stays the same.
- Header dimensions, six existing tab widths, text, play and bolt glyphs, horizontal ScrollView, shortcuts, market selector, bottom bar and market-targeted global promo logic retained. Categories gains selected-color and accessibility state; no change to ordering. Tab accessibility roles and selected state added.
- Removed six decorative nonfunctional masonry rectangles from the actual feed and admin preview; show selected channel's existing CMS label and editable channel_content_pending message instead. No invented listings, offers, live broadcasts, fake loading or claims that content is empty. This visible change is deliberate so a channel switch does not misrepresent data retrieval. No actual feed data or commercial eligibility contract introduced (2.2 onward).
- Tiss Admin mirrors UI identity and CMS copy byte-for-byte; phone preview supports all seven channels, manual mode still edits fields without navigating. Pending state is editable in existing Home editor. Existing CMS publication and English copy scope retained; no new translation or live draft publication. No new consumer page.
- No Supabase migration/API required for 2.1: selection is local UI state, does not change persisted market, preferences, account settings, feature release, merchant location or delivery coverage. Vendor unchanged. No dependency added, no deployment.

## Repository evidence and regression

Consumer [57f9e65](https://github.com/momojdy/tiss_tiss_beta/commit/57f9e652b77d51359b8c711ceeee9edc33d08ec6); Admin [52ed89b](https://github.com/momojdy/tiss-admin/commit/52ed89bf6bc27bbc28d3b3bb564a086f85ebf885). Both main branches. Shared selection and copy contract, actual compiled consumer tab/feed tests, seven dispatches from each active channel, exactly one selected tab, invalid IDs, duplicate selection, account scope, editable label key, no fabricated listings, admin parity and edit-mode routing. Authorized source fingerprint changes limited to three changed consumer presentation files; other extraction tests retained.

[Consumer implementation CI](https://github.com/momojdy/tiss_tiss_beta/actions/runs/47421196455): homepage extraction/host regression and Konsoliss steps passed. [Admin implementation CI](https://github.com/momojdy/tiss-admin/actions/runs/47421288430): market/preview parity, TypeScript and Goodies regression steps passed. Final implementation CI: Consumer 47421196455 SUCCESS (86/86 Home/market/host, 22/22 vendor, 15/15, 17/17, 3/3, 6/6 additional suites, TypeScript and web export); Admin 47421288430 SUCCESS (44/44 market/channel/parity, 74/74 Goodies, 12/12 Konsoliss plus isolated integration, TypeScript and Android/iOS exports). Consumer Bidz/Rideza/Habita and Admin Habita workflows SUCCESS. Consumer 47421196386 failed at existing Expo Doctor SDK compatibility; Services workflow 47421196419 failed (unrelated prior issue). No application or database deployment. Native visual/gesture acceptance not performed. Phase 2.1 scoped automated acceptance passed; real channel feeds remain explicitly deferred. [Broader Expo workflow](https://github.com/momojdy/tiss_tiss_beta/actions/runs/47421196386). Native signed-in acceptance and visual/gesture checks not performed; 2.8 explicitly covers horizontal gesture verification. Existing unrelated Expo Doctor mismatch and Services validation issue remain prior known blockers; do not claim full app production readiness.

## Progress

2.1 implemented; scoped automated acceptance passed. Native visual acceptance remains outstanding. 2.2–2.8 pending. Phase 2 implementation 1/8 (12.5%). No new founder business decision needed in 2.1. Stop before 2.2.

## Final scoped CI acceptance — independently read back

- Consumer implementation workflow [47421196455](https://github.com/momojdy/tiss_tiss_beta/actions/runs/47421196455) completed successfully: 86/86 Home, market, auth and host regression tests, including both new Phase 2.1 tests; 63/63 Konsoliss tests across 15+17+22+3+6; full TypeScript and web export passed.
- Admin implementation workflow [47421288430](https://github.com/momojdy/tiss-admin/actions/runs/47421288430) completed successfully: 44/44 market/channel/preview/parity tests; 74/74 Goodies admin tests; 12/12 Konsoliss tests, isolated backend tests and Android/iOS exports passed. Habita admin workflow 47421288474 passed.
- Broader consumer Expo workflow [47421196386](https://github.com/momojdy/tiss_tiss_beta/actions/runs/47421196386): 47/47 Goodies cross-role tests and Edge/settlement jobs passed; overall failure due to unchanged Expo Doctor SDK patch-version mismatch; downstream Goodies local API skipped. Services workflow 47421196419 failed; not a Phase 2.1 source failure. No bypass. The 22-test group in the primary consumer workflow is Konsoliss, not a standalone vendor suite.
- All seven channel callbacks, selected accessibility state, visible CMS label and pending-state rendering tested with compiled component stubs. Consumer/admin registry and CMS parity verified. Header/shortcut design retained; six nonfunctional rectangles intentionally replaced with truthful pending state. Channel state remains HomeScreen-local; no claim of host remount restoration, per-channel scroll, caching, independent retrieval, actual native gestures, translations or live CMS publish acceptance. Those belong to subsequent packages or outstanding acceptance.
- No Supabase or vendor runtime changes required; no application or Edge Function deployed. Scoped Phase 2.1 implementation and automated acceptance complete; real-device signed-in visual/gesture acceptance outstanding. Phase 2 implementation progress 1/8 (12.5%); stop before 2.2 (shared channel data contract).
