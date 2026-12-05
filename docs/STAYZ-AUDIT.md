# Stayz audit — 29 November 2026

**Status: the Stayz backend is deployed on main Wantiss Supabase; matching app changes are prepared in both working repositories.** Full launch sign-off still needs genuine property onboarding and authenticated customer/vendor/admin device acceptance. A successful bundle or isolated database test is not an authenticated device acceptance test.

## Agreed scope

Stayz consumer, vendor Business Space and admin only. Payouts, settlement release and new Wallet funding/provider integrations are explicitly deferred to the later Wantiss-wide finance phase. The Stayz platform fee is **9%**, stored on new booking records; no extra consumer fee or merchant payout was invented. Future finance policy remains seven days after actual completion with no pending dispute, then Wantiss Wallet instant, digital wallets 24 hours and banks 7–14 business days. That payout implementation is not in this release.

Repositories: `momojdy/tiss_tiss_beta` (baseline `5f78d9c8473b64d0a9558fc0f5aa3a5b4247fefe`) and `momojdy/tiss-admin` (baseline `3cd2df9f75ee9af670982d08b5765280b56bdb61`).

The changes were integrated with consumer main `de0998f4` and admin main `f6ca0f6`, preserving their newer shared navigation, permission, Firebase and build configuration.

## Count and cleanup

- **24 customer screens**: five tabs and 19 stack destinations; navigation containers and sheets are excluded.
- **11 admin sections** now use Stayz-specific reads/operations rather than generic placeholder records.
- Vendor: dedicated Stayz dashboard, owned-property wizard, reservation/request actions, notifications and shared chat.
- Removed unused standalone entry, demo API, sample listings, card/demo utilities, Add Card screen/route, duplicate client factory and repository preview harnesses. Test fixtures remain under `tests/`; they are not app pages or production fallback data.
- Stayz has property/result maps and directions. It has **no delivery-tracking feature**. Goodies/Woulib delivery tracking is outside scope.

## Consumer screen/action inventory

| Screen | Resulting behavior in prepared source |
|---|---|
| Home | Destination/date/guest search, category/results links, saved toggles and notices. Unsupported launchers and explanatory blocks removed. |
| Results | List/map, filters, sorting and property navigation share real listing/availability data. Invalid coordinates never become pins. |
| Filters | Supported price/type/amenity/cancellation/sort fields apply to results; reset works. |
| Property | Real photos, availability, modes/times, capacity, prices, reviews, requests, chat and directions. Server remains authoritative at checkout. |
| Photos | Real property images; loading, missing-image and error handling. |
| Reviews | Actual aggregates and private review attachments through signed URLs; refresh on focus. |
| Checkout | Accepted server quote, promotion, Wallet, request and cancellation terms. Host Wallet visit preserves checkout state. |
| PaymentMethods | Supported Wallet only, with balance loading/error/retry and focus refresh. Unsupported card route removed. |
| Processing | Quote identity prevents duplicate booking/debit. Uncertain results recover through My stays instead of blind retries. |
| Confirmation | Server booking reference links to Booking detail/My stays; notices created in same booking transaction. |
| InsufficientBalance | Server-computed shortfall; existing host Wallet entry and return state. New funding integration deferred. |
| MyStays | Upcoming/in-stay/past/cancelled lists, focus/visible refresh and real status records; expiry does not masquerade as completed/reviewable. |
| BookingDetail | Policy, requests, refunds, chat, directions, changes/extensions/review eligibility. Door code timing is enforced by the server. |
| CancelBooking | Keep/cancel/done; verified transactional refund; retry-safe. Cancelling closes outstanding uncharged adjustments. |
| ChangeRequest | Server quote binds original/new dates and price difference. Approval rechecks inventory and updates the Wallet once. |
| ExtendStay | Server quote/rates, total-stay limits, blocked dates and conflict checks. Merchant approval required before extra charge. |
| WriteReview | Actual completed-stay ownership; 0–5 resized JPEG photos, removal, upload retry reuse, rating/text validation and duplicate-review protection. |
| Saved | Shared provider, loading/error/empty distinction and visible toggle failures. |
| Messages | Customer threads, unread state, focus/visible refresh and linked Chat. |
| Chat | Authorized shared participant model, stable send retry key, deduplication and stale-poll protection; polls only while visible. |
| Notifications | Durable booking/request/chat notices, deep links and read-state retry; no native-push claim. |
| Profile | Currency/theme, notices, existing Wallet, help and business registration entry. Host state is account-scoped and cleared on exit/account change. |
| Help | FAQ/search plus genuine support requests and booking disputes; administrator replies visible to the customer. |
| Currency | USD/HTG/DOP display estimates. Invalid cache/provider rates are rejected; booking settlement remains USD. |

## Consumer → vendor → admin connection

| Event | Customer | Authorized vendor | Authorized admin |
|---|---|---|---|
| Property publication | Sees canonical approved listing data | Saves a draft/submits owned property; edits return to review | Reviews real photos/coordinates and approves/rejects; publication rechecks photo objects and business verification |
| Booking | Accepts server quote and pays from Wallet | Receives a booking and durable notice; accepts or declines/refunds | Sees the same reservation, status, mode, dates, amount and request |
| Special request | “Subject to availability. Not guaranteed.” | Notice contains the request; can mark available/unavailable | Sees request and decision status |
| Change/extension | Accepts quoted dates/amount; no extra charge before approval | Approves/declines against current inventory and accepted quote | Sees the same pending/approved/declined adjustment |
| Cancellation/expiry | Policy-based refund, repeat-safe | Notice and corrected reservation; cannot approve cancelled requests | Sees refund and any reconciliation alert |
| Conversation | Reads/sends own property thread | Only current business participants can read/reply | Support is separate; admin does not receive blanket private-chat access |
| Completed stay/review | Review enabled only after actual completion; max five photos | Check-in/completion actions update the reservation | Customer review aggregates reflect actual records |
| Support/dispute | Creates an owned request linked to an optional/required booking | No authority to resolve a customer dispute | Authorized reply/resolve, customer notice and audit record |

New bookings and paid amendments recheck current business verification. Restrictions hide published listings and prevent new charges; existing refunds remain available. Direct customer reservation writes and raw metadata reads cannot bypass payment or timed door-code rules. Server functions check ownership/permissions, not client role labels.

## Admin coverage

- Overview: actual property/booking/pending counts and maintenance alerts.
- Properties/approvals: real records, search/pagination, photos/coordinates and authorized moderation.
- Units and rooms: room types, physical quantities, guest capacity and per-mode rates; overlapping reservations consume room counts. Whole-property listings retain exclusive inventory.
- Availability: real blocked dates; optimistic version check and existing-booking protection.
- Bookings: 50-row pages using full `(created_at,id)` cursors; special requests, refunds and amendments retained.
- Pricing and rules: canonical rates, taxes, cleaning, extensions and stay/time rules with server validation and audit.
- Promotions: scoped, expiring codes; atomic usage limits and server-calculated discount/tax.
- Support: real customer requests/disputes, paginated queues, replies/resolution and notices.
- Analytics: real status counts, gross booking amounts, refunds and completions over the selected period.
- Settings: actual fixed operational rules, 9% fee, operations history and reconciliation alerts. Payout settings excluded.

Property and support pagination no longer hides loaded rows or skips equal timestamps. Merchant bookings and notices also use 50-row pages with tuple cursors; notice links can securely fetch an older booking outside the loaded page, and unread totals cover the complete inbox. Refresh updates the loaded window and the selected booking. Header Refresh reloads the active module. Stale responses, duplicate mutations and business/thread state changes are guarded.

## Media, maps, CMS and state recovery

Approved/in-review property photos cannot be overwritten or deleted through Storage to bypass moderation. Removing a Stayz photo from a wizard only changes the form until the draft is saved. Merchant capacity reductions cannot invalidate active reservations.

Review photos use a private 5 MB/JPEG bucket, completed-stay/path ownership checks, a five-photo database constraint and signed reads. Unattached files are claimed after seven days and removed through Storage HTTP. Claims serialize with review submission; unused direct draft-delete access was removed to close deletion/submission races.

Map pins use actual coordinates. Missing locations show a real empty state. iOS uses the native map; Android can use a restricted client Google Maps key, otherwise a live OpenStreetMap WebView with loading/error/retry states. Web uses OpenStreetMap. No city guesses or demo data fill missing locations. GPS/geocoder requests have bounded waits; current-location controls show loading and failure feedback. Cached GPS fixes are limited by age/accuracy. Native map HTTP failures expose retry.

The content editor registers all 24 pages with **213 bound static labels across 36 groups**. It saves/version/publishes copy and the consumer reads published content. This is not a visual layout builder or an editor for user messages, merchant records or every computed string. Property content is edited through the real merchant/admin property flow. No demo page preview is required at runtime.

Wallet/registration visits preserve the Stayz navigation/search/draft in the authenticated host’s memory, clear it on exit/account change, and refresh server quotes/balances on return. Polling stops on hidden chat screens; stale polls cannot erase confirmed messages.

## Maintenance and release artifacts

Seven release migrations are applied to main Wantiss (`ycbirmgppwavorwudlrv`), with matching local filenames:

1. `20261129015133_stayz_review_photo_security.sql`
2. `20261129015217_stayz_transactional_booking_workflows.sql`
3. `20261129024348_stayz_core_release_room_inventory.sql`
4. `20261129191526_stayz_request_expiry_schedule.sql`
5. `20261129191625_stayz_maintenance_authorization.sql`
6. `20261129212256_stayz_media_maintenance_scheduler.sql`
7. `20261129212834_stayz_foreign_key_indexes.sql`

The atomic core migration contains seven individually validated stages, retained under `tests/fixtures/stayz-release-stages/`. `scripts/check-stayz-release-bundle.cjs` verifies exact bundle parity. Do not apply the fixture stages again on main or blindly push unrelated pending migrations.

`stayz-maintenance` is deployed with gateway JWT verification and an internal, service-only token authorization check. Credentials stay in Supabase Vault/runtime environment; neither tokens nor token hashes are returned to clients. Both main Cron jobs are active every 15 minutes: request expiry and private review-media cleanup. A server-authenticated HTTP smoke returned 200 with zero blocked/expired/removed items. GitHub maintenance is manual recovery only, avoiding duplicate schedules.

Maintenance expires unaccepted requests after check-in with verified full refunds, deletes unused expired quotes and removes claimed orphan review files. Legacy records without payment proof stay held for reconciliation and surface in admin; retry backoff/prioritization prevents them starving newer valid refunds.

The owner-confirmed six placeholder listings are unpublished and two unpaid pending requests are cancelled/tagged. Records remain intact, no Wallet money moved, and main has zero published Stayz properties/active bookings. Empty consumer results are expected until genuine merchants submit real properties and admin approves them. Both clients and all build profiles accept only main Wantiss; test-backend configuration is rejected.

See **STAYZ-PRODUCTION-READINESS.md** for the concrete rollout and acceptance steps.

## Verification scope

The latest local verification passed 35 consumer Node regressions, five admin public-configuration tests, TypeScript in both repositories, the isolated database suites, and Android/iOS Metro/Hermes release exports for both applications. Dedicated Stayz/vendor lint has zero errors and 36 advisory warnings; configured repository lint also passes. SDK dependency compatibility checks pass within the existing consumer exclusions. These are local checks, not a deployment certificate.

The reproducible checks include TypeScript in both repos; consumer configured and dedicated Stayz lint; Node regressions; isolated PostgreSQL 17 workflow/RLS tests; native Metro/Hermes exports; and earlier browser button/photo smoke tests using explicit test data. CI workflows are provided in both repos.

Database coverage includes concurrent inventory/charges, price tampering, idempotent cancellation/amendments, restriction changes between quote and charge, capacity reduction, published-photo mutation, missing-object publication, local-time/DST/fractional-zone booking, extension limits/blocked dates, five-photo authorization/retention, expiry starvation, anonymous privileges and 101 equal-timestamp admin/merchant pagination records, older-booking lookup and recipient-isolated merchant notices.

Earlier browser checks exercised search→results→filters/map→property→photos/reviews→checkout→Wallet selection→confirmation, Saved, Chat send, currency, Help/support form, notifications, booking changes/extensions/cancellation, and selecting five review photos, blocking a sixth, removal and submission. Those fixtures/harnesses were then removed from the application tree. They do not establish real backend/device acceptance.

No complete authenticated customer/merchant/admin device journey, production review-photo upload or native push delivery was performed. Notices implemented here are durable in-app notifications. Current-source/config secret-pattern checks are bounded checks, not a repository-history certification.

Second-pass findings and quick-menu changes: see `STAYZ-REAUDIT.md`.
