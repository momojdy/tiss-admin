# Phase 4.2–4.19 — coordinated shortcut entry batch

Scope: Home shortcut entry only; existing UI, CMS identity and host destinations preserved. Founder requested 4.2–4.19 together. Existing approved visible-unavailable behavior reused; no new release, markets, commerce, merchant activation, CMS publication, deployment or Phase 4.20–4.25 implementation. Main only. Goodies 4.1 preflight and Phase 6.1 separate.

| Phase | Feature | Existing entry boundary | Vendor key | Disposition / open dependency |
| --- | --- | --- | --- | --- |
| 4.2 | Woulib | existing route | woulib | preserve WoulibFlow exit; real dispatch/coverage/quote not certified |
| 4.3 | Services | DEV only | services | preserve host DEV guard; actual provider/jobs/requests contracts open |
| 4.4 | Globiz | no destination | globiz | visible unavailable; overseas offer/landed cost/business scope approval required |
| 4.5 | Konsoliss | existing route | dedicated, not generic key | preserve visit-ID remount and shipping rules; destination tariff/checkout holds intact |
| 4.6 | Stayz | existing Stays alias | stayz | preserve guest route; source listing/booking demo fallback not release-ready |
| 4.7 | Flyz | existing route | flyz | preserve Home/trip/Moments handoff; live fares/provider contract not certified |
| 4.8 | Habita | DEV only | habita | preserve property preview; backend/maps and native acceptance open |
| 4.9 | Rideza | DEV only | rideza | preserve automotive preview; no rental/booking release |
| 4.10 | Frenzies | existing route | none generic | preserve challenge/home host; demo overlay and real gameplay/financial capabilities separate |
| 4.11 | Arts & Lits | existing route | arts (legacy) | preserve artsLits route; preview catalogue not commercial authorization |
| 4.12 | Streamz | no destination | streamz | visible unavailable; rights, entitlements, markets required |
| 4.13 | Gatherz | existing route | gatherz | preserve existing event entry/exit; demo repository and ticket ownership/capacity open |
| 4.14 | Glowz | existing route | glowz | preserve local storage entry/exit; live provider/appointment authority open |
| 4.15 | Prezo | existing route | none generic | preserve standalone entry/exit; preorder/refund/deadline contract open |
| 4.16 | Topup | no destination | none generic | visible unavailable; provider/denominations/market approval required |
| 4.17 | Dealz | no destination | dealz | visible unavailable; real claim/offer authority required |
| 4.18 | Bidz | DEV only | bidz | preserve auction preview; server clock, bidding, settlement and release open |
| 4.19 | Lutz | no destination | lutz (approval metadata) | visible unavailable; raffle legality/age/payment/market and Potssy alias decision required |

Sources: current App.tsx host branches/callbacks, MainDragCarousel fixed identities, homeFeatureSearch canonical brands, Phase 0.5 navigation and 0.7 release architecture; owning Services, Habita, Rideza, Bidz, Konsoliss and ArtsLits READMEs inspected for boundary; BusinessSpaceShared vendor catalogue and Admin useOpenModule module dispatch inspected. Generic vendor activation and Admin workspace are not release authority. No vendor source changes justified solely for buyer shortcut behavior. No claim of exhaustive per-feature source/API audit or production readiness.

Shared typed resolver recognizes exact fixed labels, maps immutable feature ID and CMS slug, preserves original callback identity, fails closed on missing/DEV-in-release/missing callback and synchronous host errors with a compact visible notice. More and unknown labels remain outside this batch; Goodies remains separate. No market or release grants inferred; existing host routes are compatibility entry wiring, not newly approved features. Existing feature-specific permissions and loading/empty/error states remain owned by feature screens; not certified here. Admin mirrors registry/copy/notice, interactive tile simulation only; no live buyer access. Existing icon/label editing retained. Generic shortcut notice copy is editable through Content Editor. No carousel/asset/style changes. No modification of source operation, vendor admission or discovery policy.

Live preflight: one current PH Goodies internal_preview pointer, discovery enabled only by restricted policy, search/media disabled, one audience, expiry 2026-12-06 12:36:38 UTC; business_features aggregate one active Goodies entry. No DB writes. Phase 6.1 protected.

Tests: shared resolver fixtures, actual Home dispatch regression and paired Admin parity registered in CI. Build/native/live acceptance not yet verified at commit creation. 18 packages addressed at shortcut level; missing destinations remain blocked, development-only routes retain guards, existing routes not certified for release. No automatic advancement.

## Regression checkpoint — 2026-12-05

Consumer implementation `ad07cdf9`, Admin implementation `ea6262e3`; consumer test-only correction `2a3c66b0`. Shared registry, notice, CMS copy and test fixture verified byte-identical. Isolated actual-source dispatcher and resolver check: 378 assertions passed. Consumer [homepage/build CI](https://github.com/momojdy/tiss_tiss_beta/actions/runs/47529865575) completed successfully: 193/193 homepage/host tests, 63/63 additional Konsoliss tests, TypeScript and Expo web export. [Admin CI](https://github.com/momojdy/tiss-admin/actions/runs/47529868618) completed successfully: 151/151 homepage parity tests, 86/86 further tests, TypeScript, Android/iOS exports and isolated CMS integration. Habita consumer and Admin validation and Bidz consumer validation passed. Consumer [Expo CI](https://github.com/momojdy/tiss_tiss_beta/actions/runs/47529865505) validation, isolated financial concurrency and Edge Function jobs passed; local API job was still running at observation. Phase 4.1's previous local API integration completed successfully (47527573671).

Rideza source test initially expected obsolete literal dispatch; replaced it with actual canonical dispatcher assertions for development and release builds while retaining original App.tsx guard assertions. Services browser test had a pre-existing malformed opacity regular expression; repaired escaping without changing the assertion's meaning. No feature screen changes. Corrected Rideza source/asset test and Services model/TypeScript checks passed; remaining isolated browser checks were still running at observation ([Rideza](https://github.com/momojdy/tiss_tiss_beta/actions/runs/47530077140), [Services](https://github.com/momojdy/tiss_tiss_beta/actions/runs/47530077160)).

Post-change read-only database verification: Goodies PH internal_preview, allow_discover true under restricted policy, allow_search/media false, one audience, two candidates, expiry unchanged 2026-12-06 12:36:38 UTC. No database writes, new release or deployment. Formal native/authenticated feature and CMS publish/readback acceptance outstanding. Five missing destinations remain blocked on approved owning feature requirements; no claim of 18 production-ready features. Phase 4.20–4.25 untouched.
