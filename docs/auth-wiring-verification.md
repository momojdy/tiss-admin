# Auth wiring verification — 2026-12-04

The customer and staff apps use the same Wantiss Supabase project (`ycbirmgppwavorwudlrv`). Existing layouts and the customer app's explicit sign-in on launch are preserved.

## Access contract

- Buyer and B&P 2P routing uses `get_my_account_modes`; Business mode remains distinct from business verification and feature approval. Vendor-to-Buyer/Wallet switches check Buyer membership too.
- Courier routing requires an approved `goodies_courier_roster` row. Editable `profiles.role` does not grant courier access.
- Staff requires a server-verified Auth user, confirmed email, an active `wantiss_admin_staff` row, a completed/non-expired invitation, and a successful permission-grant lookup. Invitation completion is `invitation_expires_at IS NULL`, as written by `wantiss_admin_accept_invitation`, not editable user metadata.
- Recovery/invite links must establish a session through PKCE, token-hash verification, or a valid access/refresh token pair. A route name alone is insufficient. Duplicate listeners reuse one redemption; cached links cannot be reused under another identity.
- Sign-out clears staff grants. Access responses from before a sign-out/recovery transition cannot restore a dashboard.

## Request protection

`src/auth/authFetch.ts` bounds Auth requests with a 15-second abort deadline. Device-side limits allow five password login/verification attempts per minute and one registration/reset-email request per minute, prevent overlapping sensitive requests, and honor server 429 `Retry-After` (at least 60 seconds). Refresh and API data requests are not counted against these UI limits.

These in-memory limits are UX protection, not an authoritative abuse barrier: restarting the app resets them. Supabase Auth provides server-side endpoint limits. No production Auth rate-limit, CAPTCHA, SMTP, redirect allowlist, or password-policy setting was changed or its configured numeric value assumed. Check deployed values at https://supabase.com/dashboard/project/ycbirmgppwavorwudlrv/auth/rate-limits before release.

## Validation

- `npm run test:auth`: transport, cooldown, recovery and access-routing regression tests.
- TypeScript checks in both repositories; customer `npm run lint`; targeted admin lint using the customer's installed ESLint config.
- Existing Goodies regression suites in both repositories.
- Read-only live database inspection confirmed account-mode, staff-acceptance and permission RPC contracts. Anonymous mode lookup/registration/staff acceptance are denied. Direct authenticated insertion of account modes and updates to staff/courier approval are denied.
- The customer's existing `App.tsx` has 77 pre-existing `react-hooks/error-boundaries` errors under full-file lint; comparing `HEAD` shows the same count. The configured lint script passes. Targeted admin lint has warnings only.

## Remaining live acceptance

Use controlled test accounts to exercise real email delivery, password recovery, invitation acceptance, denied/suspended staff, and Buyer/B&P 2P/courier sign-in on device. Ensure `wantiss://reset-password`, Expo development URLs where used, and `wantiss-admin://reset-password` are allowed redirects. Test configured CAPTCHA/SMTP/server limit settings without sending bursts to production. The customer app now connects the existing Google button to the live enabled Supabase provider; Apple is disabled. Google routes through the same Buyer/B&P 2P mode checks. Staff login remains invitation-only email/password and is never granted by a customer OAuth provider. No database schema changes or production deployment were made.

## Backend follow-up

Live public Auth settings show Google/email enabled, Apple/phone/anonymous disabled, signup enabled, and email auto-confirm enabled. The security advisor reports leaked-password protection disabled. Private Auth configuration endpoints (numeric rate limits, leaked-password protection, SMTP, redirect allowlists) are not exposed by the current connector; these settings were not changed. No Auth request entries were returned in the available last-24-hour edge-log query, so those logs do not establish successful email or device login.
