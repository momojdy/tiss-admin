# Stayz release status — 29 November 2026

The Stayz backend is deployed on **main Wantiss Supabase** (`ycbirmgppwavorwudlrv`). Seven release migrations, room quantities, protected booking workflows, private review photos, the maintenance worker and two active 15-minute Cron jobs are verified. The worker HTTP smoke returned 200. Missing foreign-key indexes found in the final advisor review were added and read back.

Both apps and all build profiles use main only. Supabase app permission is configured to Allow all actions for the authorized work. No schema export, test-project setup, server-key sharing or additional Apple account is needed to finish this phase.

The owner-confirmed six placeholder listings are unpublished and two unpaid requests cancelled/tagged. No records were deleted and no Wallet funds moved. Main currently has no published Stayz properties or active bookings.

## Remaining launch gates

1. Genuine merchant onboarding: real property photos/coordinates, hotel room types/quantities/rates, submission and admin approval. Do not invent listings to fill the empty state.
2. Authenticated customer/vendor/admin device acceptance on main with an authorized controlled booking/refund process. Verify actual review-photo upload/signed reads, role isolation, notices/chat, CMS publish/readback and the journeys in `STAYZ-PRODUCTION-READINESS.md`. Automated source/SQL checks do not establish these device results.
3. Publish matching consumer/admin app changes through the normal repository/release process. The work is committed to coordinated review branches; exporting bundles does not update an installed app. Older clients using client-priced booking RPCs are intentionally rejected by the deployed backend and require the updated app.

Apple membership/store submission and payout/new funding/provider integration are explicitly deferred. Expo Go can support current functional acceptance. Platform fee remains 9%.
