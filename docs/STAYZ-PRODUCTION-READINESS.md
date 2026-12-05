# Stayz production-readiness handover — 29 November 2026

The Stayz backend is deployed on main Wantiss Supabase and matching app code is prepared in both repositories. **Full launch readiness still requires genuine merchant onboarding, matching app publication and authenticated device acceptance.** Payouts and new Wallet funding are explicitly excluded by the user. The platform fee is 9%; future payout policy is recorded in the audit, not implemented here.

Apple membership and App Store submission are deferred by the owner. Expo Go can be used for supported functional checks now; it does not prove release signing, native build configuration or store acceptance. These are separate later release gates.

## 1. Review and validate the coordinated release

- Review both repository changes together with `STAYZ-AUDIT.md`.
- Run the supplied `stayz-validation.yml` checks in both repos. Consumer: TypeScript, Stayz lint, Node regressions, generated CMS drift and both isolated PostgreSQL suites. Admin: TypeScript and public-config tests.
- Build the actual release candidates for Android and iOS using the project's release configuration. A local Metro/Hermes export validates bundling; it is not a signed install or a device test.
- Keep the obsolete Add Card route, demo API/sample data, standalone entry and temporary preview files removed. Do not restore a demo fallback to hide configuration errors.

## 2. Main backend and data — completed deployment

The owner requires main only: `ycbirmgppwavorwudlrv`. Both applications/build profiles reject other environments/backends. Seven release migrations are applied and listed in `STAYZ-AUDIT.md`; the seven intermediate core stages are test fixtures, not pending main migrations. Do not blindly push other historical repository migrations or apply stages a second time.

The six owner-confirmed seed listings are unpublished and two unpaid pending requests cancelled/tagged. Cleanup checked that no payment evidence existed and moved no Wallet funds. Main has zero published Stayz properties and zero active bookings.

- Genuine merchant listings need real photos, coordinates, timezone, room types/physical quantities, rates and policy, then vendor submission/admin approval. Do not substitute stock photos or invented coordinates.
- Reconcile any future legacy booking alerts using actual receipts. Do not manufacture receipts or refund unverified records.
- New bookings snapshot the 9% fee. Never reprice existing paid contracts retroactively.
- Disposable SQL fixtures intentionally simulate users/records and must never run against main. Read-only HTTP/schema checks use main; device acceptance needs legitimate accounts and an authorized controlled booking process.

## 3. Configure and prove the runtime services

- Consumer and admin must use the same intended Supabase project with their publishable/anon client key. Never use a service-role/secret key in `EXPO_PUBLIC_*` or ship server credentials in an app bundle.
- Completed: `stayz-maintenance` deployed with gateway JWT verification and internal service-only token authorization. Runtime credentials and Vault tokens stay server-side.
- Completed: main Supabase Cron runs request expiry and media cleanup every 15 minutes; both jobs read back active. A server-authenticated worker invocation returned HTTP 200. GitHub maintenance is manual recovery only; no GitHub secrets are required for the deployed schedules.
- Verify expired unaccepted requests are cancelled/refunded once, unverified legacy requests produce admin alerts, unused quotes are removed, and only old unattached review photos are deleted. Deliberately fail/retry a Storage deletion to prove claims recover safely.
- Confirm maintenance failures/alerts reach the operating team. Admin Overview/Settings display reconciliation alerts; native push is not part of the delivered notification implementation.
- Validate private review-photo bucket settings and signed HTTP reads. Public property photos must load from the real listing bucket.
- Android works through live OpenStreetMap without a Google Maps key. To use embedded native Google Maps, configure an Android-restricted `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY` and create/test a new native build. Config-plugin changes must not be treated as JavaScript-only updates. iOS uses the native map; test actual tiles, permission denial and external directions.

## 4. Run authenticated three-role acceptance on installed builds

Use legitimate main-project accounts and an authorized controlled booking/refund process. Do not fabricate balances, receipts or customer reviews to claim acceptance. New funding and merchant payouts remain deferred.

| Journey | Required evidence |
|---|---|
| Publish a real property | Vendor saves/submits; admin reviews and approves; consumer sees the same photos, coordinates, capacity, prices and availability |
| Request a stay | Consumer accepts the server quote; one debit/reservation; vendor receives a linked notice with dates, guests and special request; admin sees that reservation |
| Availability/approval | Vendor marks request available/unavailable without guaranteeing it; accepts/declines; customer status and notices update |
| Concurrency/recovery | Concurrent customers cannot exceed room-type quantity; exclusive property inventory admits one overlapping stay. Network loss/repeated submit never adds a second charge |
| Changes/extensions | Accepted server quote, blocked/maximum-length checks, vendor decision, exact additional debit/credit, declined/unfunded/cancelled recovery |
| Cancellation/expiry | Full pending-request refund; policy-based accepted-booking refund; duplicate cancellation and scheduled expiry do not pay twice |
| Conversation | Customer and current merchant staff see/send the same messages; unrelated and removed staff cannot access; unread/read states and retries work |
| Completion/review | Actual check-in/completion enables a review. Test 0, 1 and 5 photos, sixth-photo blocking, removal, permission denial, interrupted upload and uncertain submit. Other-user/booking attachment access must fail |
| Support/dispute | Customer creates an owned request; admin sees it, replies/resolves; customer sees the reply; unauthorized roles cannot perform staff actions |
| CMS | Edit a label on each registered page/shared state; draft stays private; publish reaches the actual app; old versions can be copied into a new draft and republished |
| Host navigation | Open Wallet/registration from Stayz, return to the same flow with dates/guests/request preserved; sign-out/account changes clear personal draft state |
| Operational UI | Loading, empty, error/retry, offline, long text, keyboard, dark mode, screen reader and safe areas on Android/iOS; no dead controls or fabricated map pins |

Test least privilege: two customers, merchant owner/staff, a removed business member, view-only admin, operations editor and content publisher. Isolated SQL permission tests do not substitute for real JWT/Storage HTTP checks.

## 5. Cut over with monitoring

- Coordinate the matching database, admin, consumer and maintenance versions. The new server intentionally rejects legacy client-priced booking/amendment requests; plan an update/availability window for old app versions.
- Verify real project configuration, approvals and media before enabling Stayz for customers.
- Perform a production smoke check with an authorized controlled booking/refund process and verify consumer/vendor/admin references match.
- Monitor rejected quotes, booking/refund failures, reconciliation alerts, chat/notices, Storage failures and maintenance execution. Keep server logs free of credentials and raw payment/card data.
- Prefer disabling new bookings and rolling forward a reviewed fix over deleting financial/audit records or blindly dropping the new schema. Define the operational rollback/update path before release.

**Sign-off:** record the tested app builds, schema version, staff roles, acceptance results and maintenance run. The backend is deployed; until that evidence exists, describe the apps as a tested release candidate with device acceptance pending. Store signing/submission remains a later owner-deferred phase.
