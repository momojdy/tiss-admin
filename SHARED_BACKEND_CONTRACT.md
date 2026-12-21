# Wantiss Admin shared-backend contract

## Shared backend

- Supabase project: `https://ycbirmgppwavorwudlrv.supabase.co`
- Customer app: `momojdy/tiss_tiss_beta`
- Staff app: `momojdy/tiss-admin`
- Auth identity is `auth.users.id`. Never authorize staff based only on editable user metadata or email text.
- Admin access requires an active `wantiss_admin_staff` row tied to the authenticated user.
- Per-feature permissions use `view`, `edit`, and `manage`; expiry and revocation must be enforced server-side.
- CMS content is versioned with `draft`, `published`, and `archived` states. Customer reads expose published content only.
- The CMS asset bucket is private. Upload paths are scoped to the authenticated staff UUID and require explicit permission.
- Financial, refund, wallet, business-verification, and account-restriction operations must use narrow server-side RPCs or Edge Functions, not broad client table writes.
- Sensitive mutations must produce trusted server-side audit records.

## Bootstrap lifecycle

The `wantiss-admin-bootstrap` Edge Function is a one-time bootstrap mechanism, not an ongoing admin API. It must only bind the already-authenticated user, never accept a target user ID or email from request input, and fail closed if required server-held configuration is absent.

The function remains deployed at the time of this audit. After verifying that the intended Super Admin can sign in and manage staff:
1. Delete `wantiss-admin-bootstrap` from Supabase Edge Functions.
2. Delete `WANTISS_SUPER_ADMIN_BOOTSTRAP_SECRET` from Supabase function secrets.
3. Confirm the function no longer appears in the deployed function inventory and no production workflow depends on it.

## Release gates

- Verify production environment variables point to the intended Supabase project and use only a publishable client key.
- Test Auth and staff status/permission boundaries against real server operations.
- Test business application review, document access, business verification, Goodies publishing, order lifecycle, wallet and refund reconciliation.
- Reconcile migration history on a disposable branch. Never delete rows from `schema_migrations` or replay old migrations on production.
- Review SECURITY DEFINER execute grants individually; do not blanket-revoke intentional public reads or authenticated functions with validated caller checks.
- Complete the manual Auth security settings and real-business launch checks before calling the apps production-ready.

## Feature Color Palette

The single versioned CMS key is `wantiss.feature-palettes` at locale `en`. Its schema-v1 document contains a base publication version and mode-specific presentation overrides keyed by canonical feature. The consumer uses published rows only and falls back to the most recent validated palette.

Normal CMS grants control access. Draft visibility is author-scoped, and publication requires the author’s publishing permission. Archived publications are visible to staff with Content viewing permission. The Addendum 01 migration validates the exact document shape and preserves the previous published version on a stale or invalid attempt. Restore actions use the same private-draft and publication lifecycle.

## Customer/vendor unread and visual-search integration (2026-12-21)

The customer and Business Space vendor client lives in `momojdy/tiss_tiss_beta`. It uses the same production Supabase project as staff. On production, `wantiss_unread_message_counts(p_expected_owner uuid)` now checks the authenticated viewer and returns only their conversation counts; the private `wantiss:inbox:<user>` Realtime topic broadcasts group read-cursor changes. Merchant read operations use the existing authorized `mark_conversation_read(p_conv uuid)` RPC. Staff notifications are distinct from customer chat unread state. The Goodies editor uses its isolated `previewBackend` and must not mark real production customer or vendor conversations read.

General visual search uses the authenticated `wantiss-general-visual-search` function and the published catalogue's indexed assets. No extra admin bypass, permission changes, or separate visual index is needed. Keep catalogue publication/visibility controls intact. Production readback confirmed the account-overload grant and private cursor trigger; device acceptance of the customer and vendor flow is not yet established.

### Chat service ratings and report review
The customer and Business Space screens use `shop_conversation_ratings` and `wantiss_rate_shop_conversation` for service ratings (not product reviews). The authenticated `wantiss_report_chat_message` RPC stores a support ticket with subject `Wantiss chat message report` and returns its ticket code. Operations → Message reports reads this exact subject under existing operations-view RLS and confirms status changes under operations-edit RLS. Reports are allegations for review, not automatic moderation decisions. The shared backend now restricts vendor forwarding destinations to the source business and buyer/personal destinations to the buyer/personal scope.
