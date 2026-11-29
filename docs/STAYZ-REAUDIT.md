# Stayz second audit — 29 November 2026

Scope: Stayz consumer, merchant Business Space, admin operations and CMS. The reference to Goodies in the request is interpreted as Stayz; this is not a fresh certification of the Goodies feature. Payouts/new funding/provider integrations remain deferred. The later explicit 9% Stayz fee overrides the older pitch's 12% hotel commission.

## New findings and fixes

1. **Missing shared quick menu:** Stayz had no three-dot menu. Added it to Home and shared screen headers. Wantiss Home exits through the host; Messages, Notifications, Saved, My stays and Help/feedback use actual Stayz routes; Wallet and Business Space use the existing host bridge, which preserves the booking draft; Dark mode uses persisted Stayz settings. Cancel, backdrop, swipe and Android dismissal close the existing sheet. Menu labels are registered in CMS under shared components. No placeholder Recent Activity destination was added.
2. **Navigation during uncertain payment:** hidden gestures were insufficient because the shared header exposed Back. Pending Processing now hides Back/menu, consumes Android hardware Back while visible, and ignores responses after unmount. Confirmed server outcomes still replace the screen; failures restore recovery navigation. After 30 seconds without an outcome it exposes unknown-status recovery and ignores a late response. This does not cancel an in-flight server transaction; the quote remains the idempotency key and My stays is the recovery path.

3. **Misleading recovery destination:** Processing’s “Back to stay” returned to checkout. It now replaces the screen with the actual property page.

## Coverage and evidence

The static inventory in `docs/stayz/control-inventory.json` records **305 event bindings across 100 source files**, including control labels/expressions, locations and 69 navigation/RPC call sites. Repeated cards share handlers. This inventory supports source review; it is not proof of 305 physical device clicks.

All **24 consumer pages** remain registered in the content editor. The synchronized consumer/admin catalogs now contain **213 static labels across 36 groups**, including the quick menu. Published CMS copy is read by the consumer provider. CMS edits static copy; it does not edit every computed sentence, layout, personal message or property record. Merchant/admin property editing handles listing content. Admin operations are purpose-specific sections, not replicas of checkout and customer screens.

All 41 named Stayz RPC references checked have matching SQL definitions in the repository migrations; this checks code/schema naming, not live deployment parity.

The isolated PostgreSQL workflow suite and photo suite were rerun successfully, including inventory/charge concurrency, quote authorization, repeat-safe refunds/amendments, merchant ownership and recipient isolation, stable pagination, review eligibility and five-photo storage rules. The 35 consumer Node regressions and five admin configuration tests pass. Both repositories are typechecked; Stayz/vendor lint has no errors and retains advisory warnings. Build exports validate JavaScript/assets, not real authentication or installed-device behavior.

## Pitch comparison and readiness limits

The owner confirmed hotels need room types and quantities. The deployed core release migration adds this model, with room selection/counts, canonical per-room rates, transactional stock checks, merchant/admin management and amendment checks. One reservation contains one room type and up to 20 rooms of that type; different room types require separate reservations. Whole-property listings remain exclusive. See `STAYZ-ROOM-INVENTORY.md`.

Stayz messages/notices are feature-specific, durable in-app records. The quick menu opens those real inboxes; native push delivery and a unified Wantiss inbox for Stayz are not certified here. Stayz has property maps/directions, not a delivery tracker. The older pitch's payment-provider, tax, market and profit assumptions are not treated as implementation requirements or verified financial claims.

**Production verdict: backend deployed; app release candidate; full launch sign-off pending.** Seven release migrations, the maintenance worker and both 15-minute Cron jobs are verified on main Supabase. The maintenance HTTP smoke returned 200. The owner-confirmed placeholders were unpublished/cancelled without moving funds. Both clients use main only. Matching local app changes still require publication through the normal repository/release process and actual authenticated three-role device acceptance. Genuine merchant photos, coordinates, room types and approval are required before customers can book. Store release and payout/funding integrations remain deferred. See `STAYZ-PRODUCTION-READINESS.md` for the remaining acceptance matrix.
