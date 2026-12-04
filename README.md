# Wantiss Admin

Wantiss Admin is the staff operations app built with Expo, React Native and TypeScript. It uses the shared Wantiss Supabase project for staff authentication, server-managed permissions, staff records, application review and connected operational data.

## Run

```sh
npm install
npx expo start
npm run typecheck
```

## Authentication and access

- Staff sign in with Supabase Auth using an invited, email-confirmed account.
- Staff access is checked against `wantiss_admin_staff`; inactive, revoked, expired or unaccepted invitations are rejected.
- Permission grants are loaded from Supabase and refreshed while the app is active.
- Self-registration is disabled. A Super Admin provisions staff invitations.
- No prototype password, fixed verification code, or local demo credential is supported by the sign-in flow.

## Backend status

The app is connected to Supabase, but not every workspace from the original HTML prototype has been ported. Screens that are not implemented must not be treated as production admin tools. Goodies has dedicated deployed operational contracts and 14 registered modules; full installed cross-role acceptance remains open. Its customer/vendor/courier implementation lives in `tiss_tiss_beta`.

## Goodies operating guide

Use the [current Goodies guide](https://github.com/momojdy/tiss_tiss_beta/blob/main/src/features/Goodies/README.md) for the full business flow and the [22 November audit](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/goodies/operating-guide-audit-20261122/README.md) for evidence. They distinguish the 10% discounted-product commission, 7% delivery commission and configurable customer service fee; Wallet-only Help Pay versus host-paid Group Orders; the 5,000 HTG outstanding cash-sales cap; the 24-hour hold; rolling weekly cash-commission deadline; payout timing; CMS/locales; owner deferrals; and remaining release checks.

Shared Bill Wallet funding, vendor settlement and private delivery-proof uploads are enabled in the live backend. External bank/GCash/MonCash/NatCash payout channels and device push rollout remain disabled. The CMS preview uses isolated fixture/device/backend ports; it must never execute production funding, refund or approval operations. Publishing and translation review are separate, and publishing unfinished content does not certify its translations or installed-app delivery.

## HTML parity restoration status

The HTML-to-React Native restoration is in progress on `main`:

- Overview and Analytics screens are registered and use the shared admin snapshot / HTML-aligned visual primitives.
- The shell now uses one scrolling surface, the Wantiss wordmark, HTML-sized section tabs, and a collapsible global dock for search, quick create, alerts, operations, export, and settings.
- Search opens permission-filtered record results and links to existing detail drawers.
- Content Studio now has Overview, Media, Banners, Promotions, Announcements, Calendar, Approvals, History, Editor, and CMS versions sections.
- Goodies has a dedicated module workspace; service modules use a shared data-driven workspace.
- Quick-create and Content Studio edit actions save private CMS drafts where the existing CMS endpoint supports it. They do not mutate demo seed records or publish automatically.

## Remaining production/parity gaps

- Service-specific workspaces are not yet individually ported pixel-for-pixel; the shared workspace is a first functional pass.
- Goodies merchant, moderation, order, fee and analytics operations have dedicated backend APIs. Nine legacy shared RPCs are still absent and can affect mixed-feature business workspaces; this is separate from Goodies-only contract coverage. Other service workspaces may still have incomplete snapshot/parity behavior.
- The full HTML customer-page drag-and-drop editor and standalone business-detail screen are not fully ported.
- Settings categories beyond personal appearance/notification preferences are stored locally only. They do not change production platform settings until a server-backed settings contract is implemented.
- Generic content approvals, banner/promotion lifecycle and announcement delivery still have workflow gaps. Goodies has a real CMS draft/publish lifecycle, but its coupon wording editor is not an authoritative discount-code creation/activation workflow. CMS drafts must not be treated as live placements.
- No Expo Go screenshot comparison or on-device interaction pass has been completed. A successful TypeScript check is not proof of pixel parity or production readiness.

## Validation

Run `npm run typecheck` and test the actual app before releasing. A successful typecheck alone does not establish production readiness. Review Supabase security advisors, permissions and application logs after backend changes.

Goodies operational promotions now use **Goodies → Promotions**, with Finance view/manage permissions. Percentage/free-delivery terms, eligibility, redemption limits and audit are server-owned. See the [confirmed-gap repair evidence](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/goodies/confirmed-gap-repairs-20261122.md). Historical mixed-workspace/promotion findings in earlier reports are superseded only within that documented scope.

## Konsoliss integration checkpoint — 2026-11-25

The [consumer's master Konsoliss business README](https://github.com/momojdy/tiss_tiss_beta/blob/main/src/screens/Konsoliss/README.md) is authoritative for the latest 0A–0E decisions, including Haiti's verified-receipt-to-pickup Day-80 obligation, three-country architecture, source-of-truth reservation/loading distinction and approved 3D interface.

**Connected and applied in shared Supabase project `ycbirmgppwavorwudlrv`:** `20261125071000_konsoliss_reconciliation_and_custody_foundation.sql` (GitHub Admin commit `ebcb1c62`) and `20261125071700_konsoliss_service_request_manual_triage.sql` (`889e3fde`). These add RLS-protected entitlement-right/movement records, immutable itemized adjustment version snapshots, consignment/piece identity, per-piece customs decisions, service-specific lot commitments, partner cases and customer service-request statuses; the manual request RPC authorizes only active Super Admin staff.

**Admin UI:** `src/features/admin/screens/konsoliss/KonsolissBookingOperations.tsx` commits `b44e9b4a` and `76394b36` add customer refund/return/alternative/claim request review and bind approved quote scopes to route, destination, equipment and cargo. This is a real database connection, not a demo local store. Approval is **not** a refund capture, actual cargo return, or shipping fulfillment.

**CMS:** `src/features/admin/screens/content/KonsolissBookingCopyEditor.tsx` commit `c5b880b7` adds new service-request labels to the existing localized booking-copy draft/publish process. Operational prices, entitlements, live shipping status and profit cannot be authored in copy CMS.

**Preserved:** existing homepage and 3D renderer, consumer/admin homepage preview sync, original CMS editor, feature theme and approved Book Space layout. No customer billing route was enabled; the hard `checkout_enabled=false` protection remains in place.

**Verified now:** Both migrations applied successfully; read-only SQL confirmed eight new public tables have RLS and read policies; live financial, rights, quoted-payment, request and partner tables contained zero data at verification. Separate standalone HTML simulator: 11 targeted engine checks and 5 Chromium journey groups passed, including 320/390/1280 responsive smoke checks. These tests do **not** establish native React Native pixel parity, successful Expo device build, Supabase authenticated cross-role runtime flow or provider settlement.

**Still blocking production:** verified payment provider signatures and atomic order/capacity ledger; backend-owned parcel/warehouse status transitions with actual staff scans; enforceable financial settlement and refund implementation; actual partner rate cards/custody evidence and cross-border guarantees; operational margin/customs underwriting; security/TypeScript/native device integration suite; remove/disable demo selectors for public builds. There is no valid claim that Konsoliss is production ready. Do not turn simulated HTML financial events into live financial records or add fictitious shipments.


**Further Konsoliss verified foundations (2026-11-25):** Both repositories and live Supabase now additionally include `20261125074200_konsoliss_declared_tracking_and_receipt_actions.sql` (corrected migration consumer `fdc74dd8`, Admin `7b6708c9`) and `20261125075400_konsoliss_atomic_entitlement_balance_view.sql` (consumer `97422bcd`, Admin `d06cd7c3`). Admin operations `KonsolissBookingOperations.tsx` commit `f6f6b97e` adds manual carrier first-scan verification and staff warehouse receiving with unique receipt evidence and verified measured CBM/kg; customer Book Space commit `19529bfa` includes authenticated piece declaration and tracking and a secure per-right balance display. CMS booking editor commit `02043ebc` exposes the corresponding copy fields. Haiti LCL's Day80 is tied to verified eligible warehouse receipt; US/DR/FCL **do not** automatically inherit it. No fake carrier/loaded cargo or live customer financial records were inserted; default checkout remains locked. SQL privilege checks confirmed no anon declare/receive and no direct authenticated entitlement minting/tracking acceptance. Local prototype: 11 Node and 5 Chromium check groups pass; V6/V7 starting sheet pixel-identical at 390/1280, **not** independently tested on native iOS/Android. Full paid order-to-Admin-to-consumer cross-role UAT, real payment, partner custody, refunds, claims settlement and legal/commercial activation are BLOCKED.

### Cross-workspace implementation rule — 2026-12-05

Founder instruction: implement Wantiss consumer (`tiss_tiss_beta`), Business Space/vendor dashboard (within the consumer repository) and Tiss Admin (`tiss-admin`) side by side for each work package. Inspect all three surfaces and the shared backend before modifying a cross-role contract; implement all relevant counterpart changes in the same authorized work package and verify their compatibility. Record per-surface changes, test evidence and deliberate no-change dispositions; do not introduce unrelated changes or advance later packages just to touch every surface. Preserve existing UI except where explicitly authorized or necessary. Work on main only; no premature releases, real-payment tests, separate Supabase project or deployments. When an unresolved business rule or product decision is needed, ask the founder before implementing the affected behavior; record the approved decision rather than assuming it. Maintain the main consumer README as the living progress register and link paired admin work. Technical refactors may proceed within approved scope without inventing policy.

See the [main Wantiss homepage progress register](https://github.com/momojdy/tiss_tiss_beta/blob/main/README.md) and [market/context architecture](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/homepage/PHASE_0_6_SHARED_DATA_ARCHITECTURE.md). Phase 1.1 is awaiting the founder's market-selection decision; no admin runtime market policy or CMS control has been added prematurely.

### 2026-12-05 — Main homepage Phase 1.1

Founder approved country-only marketplace selection. [Paired consumer entry](https://github.com/momojdy/tiss_tiss_beta/commit/1da5f5efb3c178e7ea20665b0f278178a7c96c0d) and [admin interactive preview](https://github.com/momojdy/tiss-admin/commit/3d765a48b2e67f00ed530844d6fee9154bb61124) implement the local open/close entry, preserving the pin and preview layout. In edit mode the pin remains non-editable; no actual market list, CMS publication, new permissions or backend writes. Business Space merchant country/address unaffected. Shared notice source identical; paired parity SUCCESS, TypeScript SUCCESS, Goodies tests SUCCESS, Android/iOS export SUCCESS/SUCCESS. [CI evidence](https://github.com/momojdy/tiss-admin/actions/runs/47391191267). [Full paired report](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/homepage/PHASE_1_1_COUNTRY_ENTRY.md). Native acceptance pending; Phase 1.2 selector and later admin market policies not implemented; no deployment.

### 2026-12-05 — Main homepage Phase 1.2

[Paired consumer implementation](https://github.com/momojdy/tiss_tiss_beta/commit/0478c444a724b508279f2d3bd62b9a527288d6c0) and [admin selector](https://github.com/momojdy/tiss-admin/commit/984485baa6ec3ada85fd6d6791fe2bd777cc6270) now share an identical country-only selector component; original pin/dialog/preview host retained. Read-only, controlled country rows and unavailable/loading/empty/error states; no runtime market list or default until 1.3, no confirmation/persistence, no CMS/permission or vendor coverage changes. Paired parity and five component checks SUCCESS, TypeScript SUCCESS, Goodies tests SUCCESS, Android/iOS exports SUCCESS/SUCCESS, Konsoliss integration SUCCESS. [CI evidence](https://github.com/momojdy/tiss-admin/actions/runs/47392066144). [Paired report](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/homepage/PHASE_1_2_COUNTRY_SELECTOR.md). Native visual acceptance pending. No deployment. Stop before 1.3; founder approval of market policy required.

### 2026-12-05 — Main homepage Phase 1.3

Founder approved exactly Haïti, Dominican Republic, Philippines, USA, Canada. [Consumer implementation](https://github.com/momojdy/tiss_tiss_beta/commit/67dc0bc88f11e6f6776dc7a4fd32b35b910d6874) and [admin preview](https://github.com/momojdy/tiss-admin/commit/3fb5363a82ce749b535c24f4b26246432442efc8) read one shared Supabase catalogue, no hard-coded list or default. The identical migration [20261204182451](supabase/migrations/20261204182451_wantiss_shopping_market_catalogue.sql) has been applied once to the shared database; verified exact five countries, RLS, authenticated SELECT only, anon denied, no client mutation privileges. Original selector/pin/edit-mode guard preserved, bounded abortable fetch on opening. No merchant location, account preferences, permissions/feature activation or admin write control changed. Paired parity/catalogue tests SUCCESS, TypeScript SUCCESS, Goodies tests SUCCESS, Android/iOS exports SUCCESS/SUCCESS, Konsoliss integration SUCCESS. [CI](https://github.com/momojdy/tiss-admin/actions/runs/47398014540) · [Paired report](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/homepage/PHASE_1_3_SHOPPING_MARKET_CATALOGUE.md). Native/real authenticated client journey not verified. No app or Edge deployment. Stop before 1.4 selection/confirmation; founder default decision required.

### 2026-12-04 UTC — Read-only homepage foundation re-audit (0.1–0.3)

Read all 595 lines of the supplied master plan and audited consumer, admin, Business Space/vendor source and the existing primary Supabase project. [Canonical audit, source inventory, backend findings and regression evidence](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/homepage/PHASE_0_1_0_3_REAUDIT_20261204.md). **0.1–0.3: AUDITED; stop before implementation.** Only documentation changed in this audit; no UI/application, CMS publication, SQL/migration, market policy, Edge Function or deployment.

Parallel main updates during the audit added Phase 1.3; final consumer/admin baselines are `dc388af`/`e55d1fc`. Re-audited the connected read-only catalogue, recorded five-country approval, live rows/RLS/privileges and matching migration/adapters/wrapper. **1.3 is implemented; next intended boundary is before 1.4**, not a repeated country-catalogue implementation. Country-only granularity/list are recorded decisions; default and select/confirm behavior remain unresolved. Shopping country must not change vendor location, delivery coverage, account region, currency or source-feature authorization.

The real Home editor has draft/image/page publication and public readback code, but the live endpoint still has zero `wantiss.home` content/Home assets. Unread receipt-privacy mismatch, Home validation/native-upload risks, targeted admin helper-naming lint error and migration-version differences remain findings, not repairs. Consumer/admin copy schema, selector and new market adapter/migration parity are verified.

Final parity/selector/catalogue tests: 15 passed; CMS 21 passed/2 skipped; Goodies scripts 72 passed/2 skipped (includes CMS). Both final TypeScript checks pass. Targeted Home lint using consumer config retains an existing error/warnings; no admin lint script. Consumer regressions and read-only backend evidence are in the report. No authenticated Home upload/publication, device visual acceptance, new build or deployment. Await founder decisions/instruction before 1.4 or any separately scoped remediation; preserve prior checkpoints.

### 2026-12-05 — Main homepage Phase 1.4 revised selection and confirmation

Founder revised automatic default: detected country when listed among five approved markets, otherwise listed Haïti. Consumer detects with existing permission only after buyer authentication; no admin GPS. Interactive admin preview shares translucent centered pink rolling selector and confirmation logic; local preview uses Haïti fallback and never writes shopper or vendor data. No changes to catalogue, merchant coverage, staff authority or CMS publication. [Paired report](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/homepage/PHASE_1_4_MARKET_SELECTION_CONFIRMATION.md). Final code [a6a8d70](https://github.com/momojdy/tiss_tiss_beta/commit/a6a8d707652b742ae5b88a4dd29200cb59579335) / [68d20e9](https://github.com/momojdy/tiss-admin/commit/68d20e9a0491a401a48ca0916c62d46d8ccc4f35). Admin validation: paired parity and selector/catalogue/selection/wheel tests SUCCESS; TypeScript SUCCESS; Goodies SUCCESS; Android export SUCCESS; iOS export SUCCESS; Konsoliss preview synchronization SUCCESS, operations SUCCESS, isolated integration SUCCESS. [CI evidence](https://github.com/momojdy/tiss-admin/actions/runs/47402163442). Initial native ref type issue corrected; physical-device visual/GPS acceptance pending. No deployment. Stop before 1.5.

### 2026-12-05 — Home selector compact rolling, screen states and live country management

[Paired report and full-app coverage limitations](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/homepage/PHASE_1_4_WHEEL_CMS_MARKET_MANAGEMENT.md). Content → Main → Home page → Shopping country: edit actual selector copy (eight fields) and preview live/loading/empty/error/unavailable states. Shared 92%-opaque 300dp card, stationary pink band, 3 centered rows, settle-only draft changes and confirm disabled while moving. Home → Shopping markets · live catalogue: verified active Super Admin can choose a reference country, review and explicitly list via guarded audited RPC; readback verifies UUID. Staff read-only; no new market listed by this work, no merchant/feature-release authority or customer preference changes. One additive migration applied once and mirrored. Final validation selector/catalogue/confirmation/admin/parity SUCCESS; TypeScript SUCCESS; Goodies SUCCESS; Android SUCCESS; iOS SUCCESS; Konsoliss synchronization SUCCESS, operations SUCCESS, isolated backend SUCCESS. [CI](https://github.com/momojdy/tiss-admin/actions/runs/47404623077). Generic templates/missing editors elsewhere still require real per-screen integration; native acceptance and actual signed-in UI add/publish pending. No app/Edge deployment; stop before 1.5.

### 2026-12-05 — Shopping-country card height adjustment

Founder requested more height after the compact selector was shortened too far. Normal wheel viewport increases from 144 to 192dp (four 48dp row-heights; symmetric 72dp padding centers the selected row). Short windows retain three rows, very short windows one. Width 300dp, 92% opacity, pink center band, no radio circles, snap interval, scroll/settle handlers, confirmation, CMS bindings and live market administration unchanged. Paired selector tests now assert viewport height and exact center geometry. Native visual acceptance remains pending; no app deployment, market listing or database mutation. Phase 1.5 not started.

### 2026-12-04 UTC — Phase 1.4 independent paired review

Confirmed consumer rule: current physical country, listed Haïti when unsupported/unavailable; admin preview stays independent of staff GPS. Preserved compact translucent centered pink selector and concurrent main content-editor/country-management work. Paired fixes release the initial scroll guard on web wheel input and expose `aria-checked` to web assistive technology. Consumer/admin selector source is identical. Vendor data and coverage unchanged; no review database writes, new markets, publication or deployment.

Both repositories pass full TypeScript. Admin parity/selector/selection/catalogue/mocked-manager tests: **34 passed**; consumer relevant suites: **61 passed**, vendor regression: **22 passed**. Actual consumer selector web export and Chromium confirm/reopen/wheel checks pass at four screen sizes (390×844, 320×568, 844×390, 1280×900). Consumer configured lint passes; targeted market lint retains 0 errors/4 warnings. Supabase read-only check confirms the same five live countries and concurrently added guarded add-only RPC/migration; no live manager mutation tested. [Canonical review evidence](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/homepage/PHASE_1_4_MARKET_SELECTION_CONFIRMATION.md). Native login/GPS/gesture/accessibility acceptance pending. **Stop before 1.5; founder must decide saved manual preference versus new physical-country default precedence before persistence.**

### 2026-12-04 UTC — Main homepage Phase 1.5: saved shopping market

Founder approved a customer's saved manual country taking precedence over current physical country. Consumer now saves only explicit Confirm to the shared database and reloads the account-owned preference at login; automatic physical-country/Haïti defaults are not persisted. Tiss Admin mirrors the actual async-safe selector/state/wrapper and Home copy contract. Home content editor includes Saving, Save failure and Preference load failure/retry text and actual selector specimens using the live catalogue, with no customer preference writer or staff GPS. Existing country manager is preserved; vendor country/coverage and account region/currency/language remain separate. Renamed an existing image helper to remove the Hooks naming lint error, without changing UI behavior.

Mirrored additive migration `20261204192250_wantiss_customer_shopping_preference.sql` is applied once to primary Supabase: own-account RLS, listed-market validation, narrow grants and server timestamps. Twelve rollback-only authorization checks pass; no verification account/preference remains and the same five markets are listed. Both full TypeScript checks pass; admin market/editor/parity 37 passed, Goodies 72 passed/2 existing skips, auth 17 passed; consumer relevant suites 80 passed and vendor 22 passed. Targeted admin lint has 0 errors/5 warnings. Actual consumer persistence and admin-preview browser journeys pass at four screen sizes using intercepted fixture transport. [Canonical scope, decisions, evidence and limits](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/homepage/PHASE_1_5_SAVED_SHOPPING_MARKET.md). Native signed-in/GPS acceptance and broader full-app Content editor coverage remain open. No CMS publication, new listed country or app/Edge deployment. **Stop before remaining Phase 1.6 synchronization work.**


### 2026-12-05 — Phase 1.5 founder decision correction

Saved preference wins; a delisted saved market proposes listed Haïti as draft only, retaining saved intent until explicit successful confirmation. Failed saves retain the previous effective market and permit retry. Paired selection modules and regression expectations updated on main; new regression execution and native acceptance remain pending. No UI styling, market listing, vendor coverage, database records or deployment changed. Phase 1.6 simultaneous-device conflict policy requires founder approval. Authorized packages must be carried through verification and paired documentation, stopping only for genuine blockers or unresolved founder decisions.


### Phase 1.6 — latest successful account save wins

Founder approved option A. Consumer main now reconciles the account-owned preference and listed catalogue every five seconds and on foreground activation; failed reads retain acknowledged state and retry, in-flight saves and stale account responses are guarded. No new database migration or vendor coverage changes. Existing selector copy and error states remain unchanged. Added mocked lifecycle regression coverage and refreshed only authorized source fingerprints. Admin Phase 1.5 correction CI passed; latest consumer CI, real multi-device/native acceptance and full editor coverage remain pending. Polling is an implementation choice, not instantaneous push synchronization. No deployment. Do not claim full acceptance until remaining verification is complete.


### Phase 1.7 — market-scoped Home presentation (implementation checkpoint)

Home editor now configures explicit UUID allowlists for existing teaser/banner/popup groups using the live listed-market catalogue. Draft save/publication guard rejects stale or invalid selections; preview uses the same consumer eligibility contract, includes no-effective-market state and writes no customer preference. Manual editor retains access to all existing slots. Existing CMS permissions and publication flow remain; no new database migration, commercial authority, vendor coverage changes or deployment. Automated and native acceptance are not yet certified.

Phase 1.7 follow-up: built-in sample commercial claims cannot qualify for a targeted placement even if copied into a draft; staff must replace them. Preview pin confirmation updates only local preview context. Consumer initial implementation: CI 47416048681 passed TypeScript/export and 82 Home/market/host checks plus 22 vendor regression checks. Subsequent follow-up CI pending. Unrelated Services preview workflow 47416048798 failed with malformed regex in its own test. No deployment or live CMS publication.


### Phase 1.8 — optional foreground location consent

No automatic permission prompt at login. Explicit Use current country action in the existing shopping selector may request foreground permission only when the OS allows it; denial, unavailable or unsupported results retain manual draft and effective preference. Matching listed country updates draft only, then Confirm uses existing account-bound save. No background request, coordinate storage, new location tracking or vendor change. Admin editor exposes all consent copy and synthetic permission states without requesting staff GPS. Consumer permission purpose text updated; native rebuild required for OS copy. No schema/deploy changes. Exact original master-plan 1.8 wording not retrievable here; conservative explicit opt-in chosen over unsolicited login prompt. Automated/native acceptance pending.

Phase 1.8 follow-up: selector and tests mirror consumer; compact wheel reserves room for consent controls. Interactive phone pin simulates selected preview country; no native location API in admin. Phase 1.7 final consumer TypeScript/build CI 47416497229 and admin CI 47416523757 passed; full Expo workflow remains failed and native acceptance not certified. No publication/deployment.


## Mandatory phase-completion report format (founder instruction, 2026-12-05)

Apply to every Wantiss implementation package and future phase, not only the homepage. Keep both repositories' progress reports synchronized. The founder's approved Phase 1.3 report is the model. Complete the authorized package and its acceptance checks, then report in this order:

1. **Delivered functionality:** exact phase ID and status, approved business rules, implementation results and authoritative data, with a compact table when applicable.
2. **Cross-workspace integration:** status table for Consumer (Tiss Tiss Beta), Tiss Admin, vendor dashboard/Business Space, shared Supabase and both READMEs. Include relevant Content Editor coverage, translations, permissions and draft/publish/readback. Distinguish tested integrations from reviewed/no-change workspaces.
3. **Regression checks:** actual passed/total counts, database authorization/readback, source parity, TypeScript, builds/exports, native and end-to-end tests as applicable. Link exact CI runs; distinguish passed, failed, running, skipped and not run. Never substitute an earlier commit's success for later changes. Fix phase-related failures rather than bypassing checks.
4. **Repository evidence:** implementation and documentation commit hashes/links for both main branches, migration IDs and application status where relevant, and detailed technical report link. State all limitations, outstanding acceptance, unrelated pre-existing issues, deployment and live data changes.
5. **Phase progress:** percentage, implemented/total count and complete numbered parent-phase checklist. Separately identify acceptance-complete, implemented but verification outstanding, pending and blocked; never count incomplete acceptance as certified completion. Homepage Phase 1 has nine packages: 1.1 Connect location icon; 1.2 Country selector interface; 1.3 Backend-supported markets; 1.4 Selection and confirmation; 1.5 Save market preference; 1.6 Cross-session synchronization; 1.7 Market-specific content eligibility; 1.8 Unsupported markets and permissions; 1.9 Administrative market controls. Use the governing plan's actual list for subsequent phases.
6. **Next phase/business decision:** identify exact next package. Only request approval if a genuinely unresolved founder-owned decision prevents implementation; show options, consequences and recommendation. Never re-ask recorded decisions or request redundant permission for already authorized work. If no decision is required, say so. End with actual completion status and stopping boundary.

Standing execution rule: main only; preserve approved UI; coordinate affected workspaces; finish authorized work rather than stopping after partial changes; update both READMEs with verifiable evidence. Do not certify unperformed tests, invent results or hide blockers. No deployment without separate authorization. This instruction supersedes older requirements for redundant approval between already authorized packages, but not genuine founder decisions or technical blockers.


### 2026-12-05 — Phase 1.9 administrative market controls

Implemented and scoped automated acceptance verified. [Detailed technical report](docs/homepage/PHASE_1_9_ADMINISTRATIVE_MARKET_CONTROLS.md). Consumer 84/84 Home and 22/22 vendor checks, admin 43/43 market/editor/parity checks, TypeScript and exports pass. Live migration 20261204202608 applied and mirrored; rollback-only role, update, delist/relist, reorder, stale-edit, audit and saved-preference checks pass, original five countries unchanged. Native authenticated journeys remain outstanding; pre-existing Expo Doctor mismatch remains. Phase 1 implementation 9/9, full acceptance not certified. No deployment. Next: Phase 2 after the authorized boundary; no new business decision needed for 1.9.

### 2026-12-04 UTC — Independent Phase 1.6–1.7 audit and corrections

**Scoped automated/rendered verification passed after corrections.** Consumer reconciliation is foreground-only, bounded and recovers startup/read failures; Home promotional reads cancel stale work and fail closed on deadline. Admin Home publication now has a mirrored database guard against malformed, unknown, duplicate or delisted market targets; publication failure refreshes catalogue for repair. Existing targeting, copy/state/pin previews and concurrent 1.8/1.9 work preserved. The reproduced landscape error-action clipping is covered by a regression using the concurrent adaptive wheel. Founder kept the real listing feed in Phase 7; this verifies 1.7 editorial targeting, not product/offer/fulfillment authority. Vendor coverage and data unchanged.

Code: admin [9540796](https://github.com/momojdy/tiss-admin/commit/95407964416ab2a49bc1fb61d1274625a434f1b7), consumer [5844f85](https://github.com/momojdy/tiss_tiss_beta/commit/5844f85b1d53bc43c2b23043a983ad38df9902aa). Migration `20261204202458_wantiss_home_market_publication_validation.sql` applied once to primary Supabase and identical in both repos; 12 rollback-only validation checks pass, no test account/content remains. Five live countries and existing customer preference preserved. Both TypeScript checks pass; admin market/editor/parity 45 passed, Goodies 72 passed/2 existing skips, auth 17 passed; consumer 92 passed, vendor 22 and consumer CMS 10 passed. Targeted editor lint: 0 errors/1 warning. Actual two-session consumer Home/admin preview fixture-browser checks pass at four sizes, with no admin preference writes. No actual signed-in/native permission or physical multi-device acceptance; no CMS publication or app/Edge deployment.

[Canonical audit, detailed evidence and full 1.1–1.9 checklist](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/homepage/PHASE_1_6_1_7_AUDIT_20261204.md). Main reports 9/9 implementation packages (100%); full native acceptance remains uncertified. Stop after this audit; concurrent Phase 2.1 was preserved and next package 2.2 was not started here, and no new founder decision blocks the completed corrections.


### 2026-12-05 — Phase 2.1 channel selection

[Technical report and exact Phase 2 roadmap](docs/homepage/PHASE_2_1_CHANNEL_SELECTION.md). Seven stable channel IDs now drive the actual consumer screen and paired admin phone preview. For you default, Categories connected, account-scope guard, shared copy and editable pending-content state. No fake feed data, no new database or vendor logic, no deployment. Scoped automated acceptance passed. Consumer 86/86 Home and 22/22 vendor tests; Admin 44/44 market/channel/parity, 74/74 Goodies, 12/12 Konsoliss. TypeScript, consumer web export and admin Android/iOS export passed. Existing unrelated Expo Doctor/Services failures and native acceptance remain outstanding. Phase 2 implementation 1/8 (12.5%); stop before 2.2.


### 2026-12-05 — Phase 2.2 shared channel data contract

[Technical report](docs/homepage/PHASE_2_2_CHANNEL_CONTRACT.md). Versioned shared channel request/page/error/resource/transport interfaces and runtime envelope validation mirrored byte-for-byte. Existing consumer and admin pending presentation uses the contract, with no UI redesign, fake results, new database or vendor authority. Six new contract tests passed; corrected consumer CI 47423454343 passed (98/98 Home/market/channel/auth/host, 63/63 Konsoliss, TypeScript/web export). Broader CI 47423454489 passed Goodies cross-role 47/47, settlement and Edge validation; existing Expo Doctor mismatch persists. Admin final CI 47423258942 passed (52/52 Home/market/channel/parity, 74/74 Goodies, 12/12 Konsoliss, backend tests and Android/iOS exports). Native acceptance remains outstanding. Domain payload validation and retrieval remain explicitly deferred. Phase 2 implementation 2/8 (25%). No deployment. Stop before 2.3.


### 2026-12-05 — Phase 2.3 independent channel content mechanism

[Technical report](docs/homepage/PHASE_2_3_INDEPENDENT_CHANNEL_CONTENT.md). Both applications share isolated source selection, validated initial retrieval, bounded cancellation, stale account/market/channel masking and truthful pending fallback. Seven mirrored tests cover the controller and actual hook. No real commercial source registered before authoritative context/discovery adapters, no cache/scroll/error UI introduced ahead of their packages. Final scoped CI passed: consumer 47424594959 (105/105 Home/market/channel/auth/host, 63/63 Konsoliss, TypeScript/web export); admin 47424602033 (60/60 Home/market/channel/parity, 74/74 Goodies, 12/12 Konsoliss, TypeScript and Android/iOS exports). Native/live authenticated feed acceptance remains outstanding. Broader consumer Edge and settlement jobs passed; overall workflow readback timed out. No UI redesign, database mutation, live CMS publication or deployment. Phase 2 implementation 3/8 (37.5%); stop before 2.4.


## Mandatory UI state completeness and visual continuity (founder instruction, 2026-12-05)

Applies to all Wantiss features and implementation phases, not only Home. Every affected customer/vendor/admin screen or independently loaded component must account for its applicable states: initial/pending or not-yet-connected, loading, populated/ready, true empty, partial, refreshing, pagination/loading more, offline or stale, recoverable error with or without data, permission denied, unavailable/disabled, and submission/success/failure where relevant. Distinguish genuine empty results from an unconnected source or failed request. Do not mark a state as implemented or verified if it is only a type definition, fixture, or future dependency. Explicitly document non-applicable and deferred states with their owning phase.

Visual continuity is required even without live data. Preserve approved geometry, colors, spacing, hierarchy, animations and interaction patterns; do not strip decorative placeholders, skeletons or neutral layout elements merely because actual data is unavailable. Decorative placeholders must be recognizable as non-commercial, non-actionable and inaccessible as listings. Never show invented offers, prices, ratings, merchants, stock, countdowns or fake success. Real offers remain subject to published/source-authorized market eligibility and expiry; unavailable promo slots may use neutral decorative presentation, never a fabricated promotion or clickable redemption. Do not present missing/failed data as a successful empty response. Clear unauthorized or expired private data rather than preserve it for appearance.

For every applicable state: design and implement an intentional presentation (including short/narrow screens and accessibility); provide safe recovery actions where appropriate; keep customer-facing copy and eligible assets editable in Content Editor; include matching isolated state previews with no live customer-data mutation; test transitions, cancellation, invalidation and role/market isolation, plus visual acceptance. Preserve earlier approved business rules and feature-specific workflows. Add a state coverage/acceptance table to each phase report and record exact test and preview evidence. A blank or visually unfinished page is not an acceptable substitute for a designed state.

Home follow-up before further channel work: founder raised restoration of the original colored masonry tiles and promotional layout with an overlaid state message after 2.3. Proposed direction is neutral decorative tiles and non-commercial promo placeholders, with state messaging scoped to the affected content region and normal navigation usable. Founder subsequently approved implementation. The original mosaic, teaser and banner geometry has been restored with neutral decorative art and a state message, using shared Consumer/Admin components. Keep live promo eligibility unchanged. Phase 2.4 has not been started.


### Home visual state restoration — pre-2.4 corrective package

[Technical report and 14-state acceptance matrix](docs/homepage/HOME_VISUAL_STATE_RESTORATION.md). Original colored geometry restored, with non-commercial fallback art and prominent messages. Real CMS/market loading, error, retry and offline connected; 14 state layouts, 30 editable text fields and isolated admin state previews. Populated feed integration remains dependent on authorized discovery providers, not fabricated listings. Admin final CI 47427464361 passed (67/67 Home/market/channel/parity, 74/74 Goodies, 12/12 Konsoliss, TypeScript and native exports); consumer final CI 47427444783 passed (113/113 Home/market/channel/auth/host, 63/63 Konsoliss, TypeScript/web export). Broader CI 47427444753 passed Edge, settlement, Goodies cross-role 47/47 and web export but failed known Expo Doctor mismatch. Native visual testing and live CMS publication not performed. Phase 2 remains 3/8 (37.5%); stop before 2.4. No deployment.

### 2026-12-04 UTC — Full Phase 1.1–1.9 audit

Rechecked all nine packages across consumer, admin, vendor and primary Supabase. **9/9 implementations present; scoped automated/database/browser checks pass after repairs.** Saved manual preference, physical-country/listed-Haïti fallback, explicit confirmation, owner isolation, latest successful save, editorial targeting and optional foreground consent retain their approved rules. Real listing feed stays in Phase 7. Admin now recovers from obsolete readback markers after explicit Reload and fresh authoritative reads, bounds/cancels RPCs and unmount work, refreshes Home targeting on catalogue readback, and wraps long names so Manage remains reachable. Shared catalogue Unicode validation matches server/admin. Existing UI, roles, vendor coverage and later-phase work preserved.

Both TypeScript checks pass; consumer suites 114 passed, admin suites 74 passed, vendor 22 passed, admin Goodies 72 passed/2 existing skips and auth 17 passed. Targeted lint has no errors; manager retains its baseline 27 warnings. Actual consumer/two-session/preview and market manager fixture-browser journeys pass at four sizes, plus eight maximum-length ASCII/Unicode layout cases. Primary Supabase: 44 rollback role/CRUD/ownership cases + 12 publication cases pass; 8/8 deployed Phase 1 function bodies match migration source. No new migration, real customer/catalogue changes, remaining fixtures, CMS publication or app/Edge deployment.

Code: admin [9c4d468](https://github.com/momojdy/tiss-admin/commit/9c4d4683cbcc809445966a62444ecf959081cd7b), consumer [719004d](https://github.com/momojdy/tiss_tiss_beta/commit/719004d304f0d49b69f349d29c3b7518e75f6fd6). [Canonical full checklist, integration/evidence tables and native gate](https://github.com/momojdy/tiss_tiss_beta/blob/main/docs/homepage/PHASE_1_FULL_AUDIT_20261204.md). Phase 1 implementation 100%; full native/release acceptance is not certified. Current-source native binary/device or approved metered test resources are still needed; no paid session/build was started. This audit stops here without advancing another phase.


### 2026-12-05 — Phase 2.4 independent channel scroll positions

[Technical report](docs/homepage/PHASE_2_4_CHANNEL_SCROLL.md). Founder-approved grey-to-yellow masonry correction, existing pink/yellow pattern and all state designs preserved. Shared session-only scroll memory and measured restoration for seven channels, scoped to account/effective market, stale activation cancellation and existing carousel preservation. Consumer and Admin parity verified; ref typing corrected and final scoped CI passed: consumer 47431976868 (123/123 Home/market/channel/host, 63/63 Konsoliss, TypeScript/web export); admin 47431997642 (83/83 Home/market/channel/parity, 74/74 Goodies, 12/12 Konsoliss, TypeScript and Android/iOS exports). Broader final consumer Expo run 47431976947: settlement and Edge jobs passed; overall validation remains running at readback. Native visual and scroll acceptance not certified. Phase 2 implementation 4/8 (50%). No schema, vendor, CMS publication or deployment change. Stop before 2.5.

### 2026-12-04 UTC — Simplified shopping-country selector (founder correction)

**Customer-facing copy rule:** keep interactions concise. Do not add unsolicited explanatory helper paragraphs, redundant detected/success messages or extra actions when the selection itself communicates the result. Keep necessary loading, failure/retry and explicit confirmation controls. The country selector now shows its title, centered country wheel with the existing subtle pink highlight, Cancel and Confirm; no optional-location explanation, Use current country button or Country detected message.

Selection rules remain: saved manual country wins; otherwise highlight the listed physical country using existing foreground consent, falling back to listed Haïti when unsupported/unavailable. No automatic permission prompt, invented country, silent preference save, change to vendor coverage or extra location action. If Haïti is unlisted and no eligible choice exists, do not select another market automatically. Explicit Confirm still saves; Cancel discards draft. This correction supersedes earlier optional-location-action and six-state-preview descriptions.

Consumer and admin selectors/wrappers/copy are mirrored; Content Editor retains all 12 active selector text fields and existing loading/error/empty/unavailable/persistence previews. Removed obsolete optional-location fields, permission-action specimens and unused consent-request wiring; old published keys are ignored. No vendor or Supabase schema/data change required. Preserved concurrent Phase 2.4 work.

Verification: consumer 121 passed; admin 82 passed; both TypeScript checks and configured consumer lint pass. Targeted changed consumer lint: 0 errors / 7 hook-dependency warnings. Fixture-browser automatic-context selection: 20 cases across 390×844, 320×568, 844×390 and 1280×900 verify supported/unsupported/unavailable/manual-override/missing-fallback behavior, centered highlight, reachable confirmation and absence of retired copy even when old keys are supplied. Existing actual Home two-session/save-failure/retry/admin-preview journeys pass at all four sizes with zero page errors. Fixture country contexts do not certify native GPS/OS behavior; native acceptance remains pending. Phase 1 implementation remains 9/9; no new numbered phase started and no deployment.

Code: [consumer c51d56f](https://github.com/momojdy/tiss_tiss_beta/commit/c51d56f8d8a1c12b134fd6ab1ec7796e5c7326b2), [admin f8b5c7f](https://github.com/momojdy/tiss-admin/commit/f8b5c7f0004a1b8d6e3555cd687eacf1af99686f).


### 2026-12-05 — Phase 2.5 channel caching

[Technical report](docs/homepage/PHASE_2_5_CHANNEL_CACHING.md). Shared private session-memory LRU (four complete initial pages, maximum 60s or earlier server validity), scope/source/context invalidation, known offline/background purge, authorization purge, expiry timer and active-only cancellation. Consumer hook lifted above keyed scroll body; Admin matching isolated preview. Preserve all fourteen states, neutral Discover/Explore and pink/yellow palette. No live commercial provider, private disk storage, schema or publication changes; later discovery and 2.6–2.8 remain distinct. Final scoped CI passed: consumer 47433300165 (127/127 Home/market/channel/host, 63/63 Konsoliss, TypeScript and web export); admin 47433320306 (88/88 Home/market/channel/parity, 74/74 Goodies, 12/12 Konsoliss, isolated integration, TypeScript and Android/iOS exports). Broader Expo workflow 47433300136: settlement and Edge jobs passed; overall validation still running at final readback. Native/live feed acceptance outstanding. Phase 2 implementation 5/8 (62.5%); stop before 2.6. No deployment.


### 2026-12-05 — Phase 2.6 channel loading and recovery

[Technical report and state coverage](docs/homepage/PHASE_2_6_CHANNEL_RECOVERY.md). Shared guarded retry/refresh, retry cooldown across channel revisits, valid same-context retained data, expiry and authorization purge. All fourteen existing state designs and 30 editable text fields preserved; Admin isolated previews, matching source, no fabricated data or production provider. Consumer final CI 47435118795 SUCCESS: 128/128 Home/market/channel/auth/host tests, 63/63 Konsoliss tests, TypeScript and web export passed. Admin final CI 47435145107 SUCCESS: 89/89 Home/market/channel/parity, 74/74 Goodies admin, 12/12 Konsoliss, isolated integration, TypeScript and Android/iOS exports passed. Zero failures/skips in these suites. The expanded hook test and disabled-retry accessibility test passed in each. Broader Expo workflow 47435118760 passed lint, TypeScript, web export, Chrome mount, Edge and settlement jobs, but Expo Doctor failed; final overall conclusion was not yet available at readback. No claim of full production readiness. Native device/live feed acceptance remains outstanding. Phase 2.6 scoped automated acceptance passed; 6/8 packages implemented (75%). Stop before 2.7. Actual populated renderer, append and live authenticated/native acceptance remain deferred. Phase 2 implementation 6/8 (75%); stop before 2.7. No deployment.


### 2026-12-05 — Phase 2.7 administrative channel controls

[Technical report](docs/homepage/PHASE_2_7_ADMINISTRATIVE_CHANNEL_CONTROLS.md). Home CMS channel_order supports all seven IDs, enable/disable/reorder, isolated draft preview, deterministic fallback, cache invalidation and exact publication readback. Applied and mirrored migration 20261204221459; rollback-only actual CMS RPC tests passed, no Home version or test account remains. All existing states and visual design preserved. Initial Consumer/Admin builds passed; final regression steps passed, final builds pending at checkpoint. Native/live HTTP publication acceptance and old-client/locale compatibility remain outstanding. Phase 2 implementation 7/8 (87.5%); stop before 2.8. No deployment.
