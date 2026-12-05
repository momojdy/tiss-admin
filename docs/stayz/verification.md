# Stayz verification — 29 November 2026

Consumer/vendor [PR #38](https://github.com/momojdy/tiss_tiss_beta/pull/38), code revision `8bf391f79f84b1418e4ac3ff8223eb542cecad5d`.
Admin [PR #6](https://github.com/momojdy/tiss-admin/pull/6), code revision `bd6325e706cc85e1e4952f0f0642ff4e3cd0a9c1`.
Both are draft, conflict-free review branches integrated with current observed main. App changes are not merged or published to installed clients.

## Automated evidence

- [Consumer Stayz CI](https://github.com/momojdy/tiss_tiss_beta/actions/runs/46313189898): passed dependency installation, bundle parity, TypeScript, Stayz lint, 35 Node regressions, CMS regeneration/drift, isolated PostgreSQL booking/authorization/concurrency and review-photo/Storage policy suites.
- [Admin Stayz CI](https://github.com/momojdy/tiss-admin/actions/runs/46313217571): passed dependency installation, TypeScript and five public-configuration tests.
- Both integrated applications exported Android, iOS and web successfully through Metro/Hermes. This proves bundling, not physical-device behavior or store acceptance.
- Dedicated Stayz/vendor lint: zero errors, 36 advisory warnings. Configured consumer lint passes.
- Maintenance Edge function: Deno check passes.
- All 290 consumer repository migration versions are unique; the atomic core bundle matches the seven validated SQL stages (terminal newline normalized).

## Main Supabase evidence

Only main Wantiss (`ycbirmgppwavorwudlrv`) was used for this continuation. Seven release migrations are applied. Both 15-minute Cron jobs are active and recorded successful runs at 21:30 UTC. Server-authenticated maintenance returned HTTP 200. No credential or Vault-token hash was exported.

Public listing HTTP read: 200, zero listings. Anonymous quote-table read, operations-audit read, booking RPC, worker-authorization RPC and unauthenticated worker invocation: 401 as expected. The review bucket is private, JPEG-only, 5 MB per object; completed-stay/ownership/five-photo rules are covered by the SQL suites. Ten foreign-key indexes read back successfully and the follow-up advisor reported no Stayz unindexed foreign keys.

The six owner-confirmed placeholder listings remain unpublished; two unpaid requests were cancelled/tagged without Wallet movement. No active Stayz bookings remain. Genuine merchant property onboarding, actual review-photo HTTP upload/read and a complete authenticated consumer/vendor/admin device journey are still required for full launch sign-off. Payout/new funding and Apple/store submission remain deferred.
